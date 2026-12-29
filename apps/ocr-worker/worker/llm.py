"""The one way out to the AI model (OpenAI Responses API, strict JSON schema).

Calls are paced (OPENAI_MIN_INTERVAL seconds between starts), run at most OPENAI_CONCURRENCY at a time, and
retried on rate limits, 5xx and network errors. An empty account, a wrong key, a limit that does not clear or an
outage raises QuotaExhausted so the job can be put off until then. Results are cached by model + kind + version +
request, so a re-run never pays twice for a page. max_calls caps real HTTP requests (cache hits are free)."""

import base64
import hashlib
import json
import logging
import os
import threading
import time
from datetime import datetime, timedelta, timezone

import httpx

log = logging.getLogger("ocr-worker")
URL = "https://api.openai.com/v1/responses"
DEFAULT_MODEL = "gpt-5.6-luna"
TIMEOUT = 300  # seconds
MAX_OUTPUT = 16000  # tokens, reasoning included: a full page needs 1-3k; bounds what a runaway reply costs
TRANSIENT_WAITS = (2, 8, 30)  # 5xx, timeouts, connection errors
RATE_RETRIES = 5  # rate limits waited out before giving up for now
LONG_WAIT = 600  # seconds: a longer retry-after puts the job off instead of holding the worker
BUSY_WAIT = timedelta(minutes=15)  # still limited or overloaded after every retry: try again then
BILLING_WAIT = timedelta(hours=1)  # no credit, or a wrong key or model: somebody has to fix it first
BILLING = ("insufficient_quota", "billing_hard_limit_reached")


class QuotaExhausted(Exception):
    """No answer to expect before retry_at (UTC). reason: rate | billing | config | busy."""

    def __init__(self, retry_at, reason="rate"):
        super().__init__(f"AI model unavailable ({reason}) until {retry_at:%Y-%m-%d %H:%M} UTC")
        self.retry_at, self.reason = retry_at, reason


class Busy(QuotaExhausted):
    """The API is overloaded or cannot be reached for now."""

    def __init__(self, retry_at):
        super().__init__(retry_at, "busy")


class CallCapReached(Exception):
    """max_calls real requests were made."""


def image_part(jpeg):
    """detail "original": the model sees the page unscaled, so the pixel boxes it returns fit the page."""
    return {"type": "input_image", "image_url": "data:image/jpeg;base64," + base64.b64encode(jpeg).decode(), "detail": "original"}


def strict(schema):
    """The schema as strict mode wants it: every property required (the optional ones nullable), no others."""
    if schema.get("type") == "array":
        return {**schema, "items": strict(schema["items"])}
    if schema.get("type") != "object":
        return schema
    props = {}
    for name, prop in schema.get("properties", {}).items():
        prop = strict(prop)
        if name not in schema.get("required", ()):
            prop = {**prop, "type": [prop["type"], "null"], **({"enum": [*prop["enum"], None]} if "enum" in prop else {})}
        props[name] = prop
    return {**schema, "properties": props, "required": list(props), "additionalProperties": False}


def concurrency():
    """Calls in flight at most; the pipeline starts as many page readers."""
    return max(1, int(os.environ.get("OPENAI_CONCURRENCY") or 4))


def _error(response, field="code"):
    try:
        return response.json()["error"][field]
    except (ValueError, KeyError, TypeError):
        return None


def _retry_after(response):
    """Seconds the API asks to wait, 0 if it does not say."""
    try:
        return max(0.0, float(response.headers.get("retry-after", "0")))
    except ValueError:
        return 0.0


def _reply(body):
    """The parsed JSON text of a reply; ValueError when it is cut short, refused, empty or not JSON."""
    if body.get("status") != "completed":
        raise ValueError(f"AI reply is {body.get('status')}: {body.get('incomplete_details')}")
    text = "".join(c.get("text", "") for item in body.get("output") or [] for c in item.get("content") or []
                   if c.get("type") == "output_text")
    try:
        return json.loads(text)
    except ValueError as e:
        raise ValueError(f"AI reply is not JSON: {text[:200]!r}") from e


class Client:
    def __init__(self, transport=None, cache_get=None, cache_put=None, max_calls=None, sleep=time.sleep,
                 clock=time.monotonic, now=lambda: datetime.now(timezone.utc)):
        self.model = os.environ.get("OPENAI_MODEL") or DEFAULT_MODEL
        self.effort = os.environ.get("OPENAI_REASONING") or "low"
        self.min_interval = float(os.environ.get("OPENAI_MIN_INTERVAL") or 0.5)
        self.cache_get, self.cache_put, self.max_calls = cache_get, cache_put, max_calls
        self.sleep, self.clock, self.now = sleep, clock, now
        self.calls = 0
        self.tokens = {"input": 0, "output": 0}  # billed by the real requests of this client
        self._slots = threading.Semaphore(concurrency())
        self._lock = threading.Lock()
        self._next_start = None
        self._http = httpx.Client(timeout=TIMEOUT, transport=transport)

    def call(self, kind, parts, schema, version=1, check=None):
        """Parsed JSON reply for one request. kind and version name the prompt in the cache key. check(reply)
        raises ValueError for an unusable reply: such a reply is never cached (nor served from the cache)."""
        key = hashlib.sha256(json.dumps([self.model, self.effort, kind, version, parts, schema], sort_keys=True).encode()).hexdigest()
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
            out = self._post(kind, parts, schema)
        if check:
            check(out)
        if self.cache_put:
            self.cache_put(key, out)
        return out

    def _reserve(self):
        """Counts one real request against max_calls and waits for its paced start."""
        with self._lock:
            if self.max_calls is not None and self.calls >= self.max_calls:
                raise CallCapReached(f"{self.calls} AI calls made (cap {self.max_calls})")
            self.calls += 1
            now = self.clock()
            start = max(now, self._next_start or now)
            self._next_start = start + self.min_interval
        if start > now:
            self.sleep(start - now)

    def _post(self, kind, parts, schema):
        body = {
            "model": self.model,
            "input": [{"role": "user", "content": [{"type": "input_text", "text": p["text"]} if "type" not in p else p for p in parts]}],
            "text": {"format": {"type": "json_schema", "name": kind, "strict": True, "schema": strict(schema)}},
            "reasoning": {"effort": self.effort},
            "max_output_tokens": MAX_OUTPUT,
            "store": False,
        }
        key = os.environ.get("OPENAI_API_KEY", "").strip()  # httpx quotes a header ending in CR in its error: the log
        if not key:
            raise QuotaExhausted(self.now() + BILLING_WAIT, "config")
        headers = {"Authorization": f"Bearer {key}"}
        transient = limited = 0
        while True:
            self._reserve()
            try:
                r = self._http.post(URL, headers=headers, json=body)
            except httpx.TransportError as e:
                if transient == len(TRANSIENT_WAITS):
                    if isinstance(e, httpx.ReadTimeout):  # this request is too slow, and may be billed each time
                        raise
                    raise Busy(self.now() + BUSY_WAIT) from e
                self.sleep(TRANSIENT_WAITS[transient])
                transient += 1
                continue
            if r.status_code == 429:
                if _error(r) in BILLING:
                    raise QuotaExhausted(self.now() + BILLING_WAIT, "billing")
                delay = _retry_after(r)
                if delay > LONG_WAIT:
                    raise QuotaExhausted(self.now() + timedelta(seconds=delay))
                if limited == RATE_RETRIES:
                    raise QuotaExhausted(self.now() + BUSY_WAIT)
                self.sleep(delay or 30.0)
                limited += 1
                continue
            if r.status_code >= 500:
                if transient == len(TRANSIENT_WAITS):
                    raise Busy(self.now() + BUSY_WAIT)
                self.sleep(TRANSIENT_WAITS[transient])
                transient += 1
                continue
            if r.status_code in (401, 403, 404) or _error(r) == "model_not_found":
                log.error("AI request refused: HTTP %s %s; check OPENAI_API_KEY and OPENAI_MODEL", r.status_code, _error(r))
                raise QuotaExhausted(self.now() + BILLING_WAIT, "config")  # no message logged: it quotes part of the key
            if r.status_code >= 400:
                log.error("AI request rejected: HTTP %s %s: %s", r.status_code, _error(r), _error(r, "message"))
            r.raise_for_status()
            reply = r.json()
            usage = reply.get("usage") or {}
            with self._lock:
                for k in self.tokens:
                    self.tokens[k] += usage.get(f"{k}_tokens", 0)
            return _reply(reply)


_default = None


def default():
    """The worker's shared client (no cache); main builds its own with the S3 cache."""
    global _default
    if _default is None:
        _default = Client()
    return _default
