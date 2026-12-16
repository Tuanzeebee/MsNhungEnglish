import json
import threading
from datetime import datetime, timedelta, timezone

import httpx
import pytest

from worker import llm


def ok(obj):
    return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": json.dumps(obj)}]}}]})


def quota(delay, quota_id="GenerateRequestsPerMinutePerProjectPerModel"):
    return httpx.Response(429, json={"error": {"code": 429, "details": [
        {"@type": "type.googleapis.com/google.rpc.QuotaFailure", "violations": [{"quotaId": quota_id}]},
        {"@type": "type.googleapis.com/google.rpc.RetryInfo", "retryDelay": delay},
    ]}})


@pytest.fixture(autouse=True)
def env(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setenv("GEMINI_MODEL", "test-model")
    monkeypatch.setenv("GEMINI_MIN_INTERVAL", "0")


def client(handler, **kw):
    waits = []
    c = llm.Client(transport=httpx.MockTransport(handler), sleep=waits.append, **kw)
    return c, waits


def test_request_shape():
    seen = []

    def handler(request):
        seen.append(request)
        return ok({"a": 1})

    c, _ = client(handler)
    assert c.call("map", [{"text": "hi"}], {"type": "object"}) == {"a": 1}
    req = seen[0]
    assert req.headers["x-goog-api-key"] == "test-key"
    assert "/models/test-model:generateContent" in str(req.url)
    config = json.loads(req.content)["generationConfig"]
    assert config["responseMimeType"] == "application/json"
    assert config["thinkingConfig"] == {"thinkingLevel": "low"}
    assert c.calls == 1


def test_short_429_waits_retry_delay():
    replies = [quota("7s"), ok({"a": 1})]
    c, waits = client(lambda r: replies.pop(0))
    assert c.call("key", [{"text": "x"}], {}) == {"a": 1}
    assert waits == [7.0]


def test_daily_quota_raises():
    c, _ = client(lambda r: quota("20s", "GenerateRequestsPerDayPerProjectPerModel-FreeTier"))
    with pytest.raises(llm.QuotaExhausted) as e:
        c.call("key", [{"text": "x"}], {})
    assert e.value.retry_at is not None


def test_long_retry_delay_counts_as_daily():
    c, _ = client(lambda r: quota("3600s"))
    with pytest.raises(llm.QuotaExhausted):
        c.call("key", [{"text": "x"}], {})


def test_timeout_is_retried():
    calls = []

    def handler(request):
        calls.append(1)
        if len(calls) == 1:
            raise httpx.ReadTimeout("slow", request=request)
        return ok({"a": 2})

    c, waits = client(handler)
    assert c.call("questions", [{"text": "x"}], {}) == {"a": 2}
    assert waits == [2]


def test_server_errors_give_up_after_three_waits():
    c, waits = client(lambda r: httpx.Response(500))
    with pytest.raises(httpx.HTTPStatusError):
        c.call("questions", [{"text": "x"}], {})
    assert waits == [2, 8, 30]


def test_bad_json_raises_value_error():
    reply = httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": "{not json"}]}}]})
    c, _ = client(lambda r: reply)
    with pytest.raises(ValueError):
        c.call("questions", [{"text": "x"}], {})


def test_cache_hit_skips_http_and_cap():
    store = {}

    def handler(request):
        raise AssertionError("no HTTP on a cache hit")

    c, _ = client(handler, cache_get=lambda k: {"cached": True}, cache_put=store.__setitem__, max_calls=0)
    assert c.call("map", [{"text": "x"}], {}) == {"cached": True}
    assert c.calls == 0


def test_cache_put_and_key_depends_on_kind_and_version():
    store = {}
    c, _ = client(lambda r: ok({"n": len(store)}), cache_get=store.get, cache_put=store.__setitem__)
    c.call("map", [{"text": "x"}], {})
    c.call("map", [{"text": "x"}], {})
    c.call("key", [{"text": "x"}], {})
    c.call("map", [{"text": "x"}], {}, version=2)
    assert len(store) == 3  # map v1 (once), key v1, map v2
    assert c.calls == 3


def test_cap_counts_across_threads():
    c, _ = client(lambda r: ok({}), max_calls=3)
    results = []

    def one():
        try:
            c.call("questions", [{"text": str(threading.get_ident())}], {})
            results.append("ok")
        except llm.CallCapReached:
            results.append("cap")

    threads = [threading.Thread(target=one) for _ in range(6)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(results) == ["cap"] * 3 + ["ok"] * 3


def test_pacing_spaces_call_starts(monkeypatch):
    monkeypatch.setenv("GEMINI_MIN_INTERVAL", "4")
    now = [100.0]
    c, waits = client(lambda r: ok({}), clock=lambda: now[0])
    c.call("a", [{"text": "1"}], {})
    c.call("a", [{"text": "2"}], {})
    assert waits == [4.0]


def test_image_part():
    assert llm.image_part(b"\xff\xd8") == {"inline_data": {"mime_type": "image/jpeg", "data": "/9g="}}


def test_a_reply_that_fails_its_check_is_not_cached():
    store = {}
    c, _ = client(lambda r: ok({"wrong": "shape"}), cache_get=store.get, cache_put=store.__setitem__)

    def check(reply):
        if "cells" not in reply:
            raise ValueError("no cells")

    with pytest.raises(ValueError):
        c.call("key", [{"text": "x"}], {}, check=check)
    assert store == {}  # the next "Đọc lại" asks Gemini again


def test_a_cached_reply_that_fails_its_check_is_asked_again():
    c, _ = client(lambda r: ok({"cells": ["1 A"]}), cache_get=lambda k: {"old": True}, cache_put=lambda k, v: None)

    def check(reply):
        if "cells" not in reply:
            raise ValueError("no cells")

    assert c.call("key", [{"text": "x"}], {}, check=check) == {"cells": ["1 A"]}
    assert c.calls == 1


NOW = datetime(2026, 12, 16, 10, 0, tzinfo=timezone.utc)  # 02:00 in California


def test_daily_quota_waits_for_pacific_midnight():
    c, _ = client(lambda r: quota("20s", "GenerateRequestsPerDayPerProjectPerModel-FreeTier"), now=lambda: NOW)
    with pytest.raises(llm.QuotaExhausted) as e:
        c.call("key", [{"text": "x"}], {})
    assert e.value.retry_at == datetime(2026, 12, 17, 8, 5, tzinfo=timezone.utc)  # 15:05 in Vietnam
    assert not isinstance(e.value, llm.GeminiBusy)


def test_overloaded_model_defers_instead_of_failing():
    c, waits = client(lambda r: httpx.Response(503), now=lambda: NOW)
    with pytest.raises(llm.GeminiBusy) as e:
        c.call("questions", [{"text": "x"}], {})
    assert waits == [2, 8, 30]
    assert isinstance(e.value, llm.QuotaExhausted) and e.value.retry_at == NOW + timedelta(minutes=15)
