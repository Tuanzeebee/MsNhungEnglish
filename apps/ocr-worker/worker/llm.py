"""The one way out to Gemini (REST generateContent, JSON response schema).

Calls are paced (GEMINI_MIN_INTERVAL seconds between starts), run at most GEMINI_CONCURRENCY at a time, and
retried on per-minute 429s, 5xx and network errors. A daily quota (or a very long retry delay) raises
QuotaExhausted so the job can be put off until then. Results are cached by model + kind + version + request, so a
re-run never pays twice for a page. max_calls caps real HTTP requests (cache hits are free)."""

import base64
import hashlib
import json
import os
import threading
import time
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import httpx

URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
DEFAULT_MODEL = "gemini-3.5-flash"
TIMEOUT = 300  # seconds; a page image takes 25–110 s on the free tier
TRANSIENT_WAITS = (2, 8, 30)  # 5xx, timeouts, connection errors
MINUTE_RETRIES = 5  # per-minute 429s waited out before giving up for now
DAILY_AFTER = 600  # a retry delay longer than this means the day's quota is gone
DAILY_WAIT = 3600  # at least this long before a deferred job is tried again
BUSY_WAIT = timedelta(minutes=15)  # the model stays overloaded (503) after every retry: try again then
QUOTA_DAY = ZoneInfo("America/Los_Angeles")  # free-tier daily quotas reset at midnight Pacific time


class QuotaExhausted(Exception):
    """Gemini's quota is used up until retry_at (UTC)."""

    def __init__(self, retry_at):
        super().__init__(f"Gemini quota exhausted until {retry_at:%Y-%m-%d %H:%M} UTC")
        self.retry_at = retry_at


class GeminiBusy(QuotaExhausted):
    """The model is overloaded (503) for now; deferred like a quota, for a shorter time."""


def next_quota_day(now):
    """Five minutes past the next midnight Pacific time, when the daily quota is back."""
    local = now.astimezone(QUOTA_DAY)
    midnight = datetime(local.year, local.month, local.day, tzinfo=QUOTA_DAY) + timedelta(days=1)
    return midnight.astimezone(timezone.utc) + timedelta(minutes=5)


class CallCapReached(Exception):
    """max_calls real requests were made."""


def image_part(jpeg):
    return {"inline_data": {"mime_type": "image/jpeg", "data": base64.b64encode(jpeg).decode()}}


def _seconds(text):
    try:
        return float(str(text).rstrip("s"))
    except ValueError:
        return 0.0


def _quota(response):
    """(retry delay in seconds, daily quota?) from a 429 body."""
    try:
        details = response.json()["error"].get("details", [])
    except (ValueError, KeyError, TypeError, AttributeError):
        return 0.0, False
    delay, daily = 0.0, False
    for d in details:
        if d.get("@type", "").endswith("RetryInfo"):
            delay = _seconds(d.get("retryDelay", "0s"))
        for v in d.get("violations", []):
            daily = daily or "PerDay" in v.get("quotaId", "")
    return delay, daily


def _text(body):
    try:
        parts = body["candidates"][0]["content"]["parts"]
    except (KeyError, IndexError, TypeError) as e:
        raise ValueError(f"Gemini reply has no content: {str(body)[:200]}") from e
    text = "".join(p.get("text", "") for p in parts if not p.get("thought"))
    try:
        return json.loads(text)
    except ValueError as e:
        raise ValueError(f"Gemini reply is not JSON: {text[:200]}") from e


class Client:
    def __init__(self, transport=None, cache_get=None, cache_put=None, max_calls=None, sleep=time.sleep,
                 clock=time.monotonic, now=lambda: datetime.now(timezone.utc)):
        self.model = os.environ.get("GEMINI_MODEL") or DEFAULT_MODEL
        self.min_interval = float(os.environ.get("GEMINI_MIN_INTERVAL", "4"))
        self.cache_get, self.cache_put, self.max_calls = cache_get, cache_put, max_calls
        self.sleep, self.clock, self.now = sleep, clock, now
        self.calls = 0
        self._slots = threading.Semaphore(int(os.environ.get("GEMINI_CONCURRENCY", "3")))
        self._lock = threading.Lock()
        self._next_start = None
        self._http = httpx.Client(timeout=TIMEOUT, transport=transport)

    def call(self, kind, parts, schema, version=1, check=None):
        """Parsed JSON reply for one request. kind and version name the prompt in the cache key. check(reply)
        raises ValueError for an unusable reply: such a reply is never cached (nor served from the cache)."""
        key = hashlib.sha256(json.dumps([self.model, kind, version, parts, schema], sort_keys=True).encode()).hexdigest()
        if self.cache_get:
            hit = self.cache_get(key)
            if hit is not None:
                try:
                    if check:
                        check(hit)
                    return hit
                except ValueError:
                    pass
        with self._slots:
            out = self._post(parts, schema)
        if check:
            check(out)
        if self.cache_put:
            self.cache_put(key, out)
        return out

    def _reserve(self):
        """Counts one real request against max_calls and waits for its paced start."""
        with self._lock:
            if self.max_calls is not None and self.calls >= self.max_calls:
                raise CallCapReached(f"{self.calls} Gemini calls made (cap {self.max_calls})")
            self.calls += 1
            now = self.clock()
            start = max(now, self._next_start or now)
            self._next_start = start + self.min_interval
        if start > now:
            self.sleep(start - now)

    def _post(self, parts, schema):
        body = {
            "contents": [{"role": "user", "parts": parts}],
            "generationConfig": {
                "responseMimeType": "application/json",
                "responseSchema": schema,
                "thinkingConfig": {"thinkingLevel": "low"},
            },
        }
        url = URL.format(model=self.model)
        headers = {"x-goog-api-key": os.environ["GEMINI_API_KEY"]}
        transient = minute = 0
        while True:
            self._reserve()
            try:
                r = self._http.post(url, headers=headers, json=body)
            except httpx.TransportError:
                if transient == len(TRANSIENT_WAITS):
                    raise
                self.sleep(TRANSIENT_WAITS[transient])
                transient += 1
                continue
            if r.status_code == 429:
                delay, daily = _quota(r)
                if daily:
                    raise QuotaExhausted(max(next_quota_day(self.now()), self.now() + timedelta(seconds=delay)))
                if delay > DAILY_AFTER or minute == MINUTE_RETRIES:
                    raise QuotaExhausted(self.now() + timedelta(seconds=max(delay, DAILY_WAIT)))
                self.sleep(delay or 30.0)
                minute += 1
                continue
            if r.status_code >= 500 and transient < len(TRANSIENT_WAITS):
                self.sleep(TRANSIENT_WAITS[transient])
                transient += 1
                continue
            if r.status_code == 503:
                raise GeminiBusy(self.now() + BUSY_WAIT)
            r.raise_for_status()
            return _text(r.json())


_default = None


def default():
    """The worker's shared client (no cache); main builds its own with the S3 cache."""
    global _default
    if _default is None:
        _default = Client()
    return _default
