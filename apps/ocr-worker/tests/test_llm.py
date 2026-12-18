import json
import threading
from datetime import datetime, timedelta, timezone

import httpx
import pytest

from worker import llm


def ok(obj):
    return reply([{"type": "reasoning"}, {"type": "message", "content": [{"type": "output_text", "text": json.dumps(obj)}]}])


def reply(output, status="completed", **extra):
    return httpx.Response(200, json={"status": status, "output": output, **extra})


def limited(code="rate_limit_exceeded", **headers):
    return httpx.Response(429, json={"error": {"code": code}}, headers=headers)


@pytest.fixture(autouse=True)
def env(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "test-key")
    monkeypatch.setenv("OPENAI_MODEL", "test-model")
    monkeypatch.setenv("OPENAI_MIN_INTERVAL", "0")
    monkeypatch.delenv("OPENAI_REASONING", raising=False)


NOW = datetime(2026, 12, 18, 10, 0, tzinfo=timezone.utc)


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
    schema = {"type": "object", "properties": {"a": {"type": "integer"}}, "required": ["a"]}
    assert c.call("questions", [{"text": "hi"}, llm.image_part(b"\xff\xd8")], schema) == {"a": 1}
    req = seen[0]
    assert str(req.url) == "https://api.openai.com/v1/responses"
    assert req.headers["authorization"] == "Bearer test-key"
    body = json.loads(req.content)
    assert body["model"] == "test-model" and body["reasoning"] == {"effort": "low"}
    (message,) = body["input"]
    assert message["role"] == "user"
    assert message["content"][0] == {"type": "input_text", "text": "hi"}
    assert message["content"][1]["type"] == "input_image"
    assert body["text"]["format"] == {"type": "json_schema", "name": "questions", "strict": True, "schema": llm.strict(schema)}
    assert body["max_output_tokens"] == llm.MAX_OUTPUT  # bounds what one runaway reply can cost
    assert body["store"] is False  # book pages are not kept in the account's response history
    assert c.calls == 1


def test_strict_schema():
    assert llm.strict({"type": "object", "properties": {"a": {"type": "integer"}, "b": {"type": "string"}}, "required": ["a"]}) == {
        "type": "object", "properties": {"a": {"type": "integer"}, "b": {"type": ["string", "null"]}},
        "required": ["a", "b"], "additionalProperties": False,
    }


def test_strict_schema_reaches_into_arrays_and_enums():
    item = {"type": "object", "properties": {"kind": {"type": "string", "enum": ["x"]}}}
    schema = {"type": "object", "properties": {"rows": {"type": "array", "items": item}}, "required": ["rows"]}
    assert llm.strict(schema)["properties"]["rows"] == {"type": "array", "items": {
        "type": "object", "properties": {"kind": {"type": ["string", "null"], "enum": ["x", None]}},
        "required": ["kind"], "additionalProperties": False,
    }}
    assert item == {"type": "object", "properties": {"kind": {"type": "string", "enum": ["x"]}}}  # input untouched


def test_reads_output_text():
    c, _ = client(lambda r: reply([{"type": "reasoning"}, {"type": "message", "content": [{"type": "output_text", "text": '{"x":1}'}]}]))
    assert c.call("key", [{"text": "x"}], {}) == {"x": 1}


@pytest.mark.parametrize("bad", [
    reply([{"type": "message", "content": [{"type": "refusal", "refusal": "no"}]}]),
    reply([{"type": "message", "content": [{"type": "output_text", "text": '{"x":1}'}]}], status="incomplete"),
    reply([]),
])
def test_refusal_and_incomplete_raise_value_error(bad):
    store = {}
    c, _ = client(lambda r: bad, cache_get=store.get, cache_put=store.__setitem__)
    with pytest.raises(ValueError):
        c.call("key", [{"text": "x"}], {})
    assert store == {}


def test_counts_tokens_of_every_reply():
    c, _ = client(lambda r: reply([{"type": "message", "content": [{"type": "output_text", "text": "{}"}]}],
                                  usage={"input_tokens": 10, "output_tokens": 3}))
    c.call("key", [{"text": "1"}], {})
    c.call("key", [{"text": "2"}], {})
    assert c.tokens == {"input": 20, "output": 6}


def test_rate_limit_waits_retry_after():
    replies = [limited(**{"retry-after": "7"}), ok({"a": 1})]
    c, waits = client(lambda r: replies.pop(0))
    assert c.call("key", [{"text": "x"}], {}) == {"a": 1}
    assert waits == [7.0]


def test_rate_limit_gives_up_after_five_waits():
    c, waits = client(lambda r: limited(), now=lambda: NOW)
    with pytest.raises(llm.QuotaExhausted) as e:
        c.call("key", [{"text": "x"}], {})
    assert waits == [30.0] * 5
    assert e.value.reason == "rate" and e.value.retry_at == NOW + timedelta(minutes=15)


def test_a_long_retry_after_defers_the_job_until_then():
    c, waits = client(lambda r: limited(**{"retry-after": "3600"}), now=lambda: NOW)
    with pytest.raises(llm.QuotaExhausted) as e:
        c.call("key", [{"text": "x"}], {})
    assert waits == [] and e.value.reason == "rate" and e.value.retry_at == NOW + timedelta(hours=1)


def test_insufficient_quota_defers_an_hour():
    c, waits = client(lambda r: limited("insufficient_quota"), now=lambda: NOW)
    with pytest.raises(llm.QuotaExhausted) as e:
        c.call("key", [{"text": "x"}], {})
    assert waits == [] and c.calls == 1
    assert e.value.reason == "billing" and e.value.retry_at == NOW + timedelta(hours=1)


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


def _drop(request):
    raise httpx.ConnectError("no route to host", request=request)


@pytest.mark.parametrize("handler", [lambda r: httpx.Response(500), lambda r: httpx.Response(502), _drop])
def test_a_lasting_outage_defers_instead_of_failing(handler):
    c, waits = client(handler)
    with pytest.raises(llm.Busy):
        c.call("questions", [{"text": "x"}], {})
    assert waits == [2, 8, 30]


def test_a_page_that_always_times_out_fails():
    """Deferring it would pay for the same unanswered request every 15 minutes."""

    def slow(request):
        raise httpx.ReadTimeout("slow", request=request)

    c, waits = client(slow)
    with pytest.raises(httpx.ReadTimeout):
        c.call("questions", [{"text": "x"}], {})
    assert waits == [2, 8, 30]


@pytest.mark.parametrize(("status", "code"), [(401, "invalid_api_key"), (403, None), (404, "model_not_found"), (400, "model_not_found")])
def test_a_wrong_key_or_model_defers_until_it_is_fixed(status, code, caplog):
    c, waits = client(lambda r: httpx.Response(status, json={"error": {"code": code, "message": "Incorrect key sk-se...cret"}}))
    with pytest.raises(llm.QuotaExhausted) as e:
        c.call("questions", [{"text": "x"}], {})
    assert e.value.reason == "config" and waits == [] and c.calls == 1
    assert str(status) in caplog.text and "sk-se" not in caplog.text


def test_a_missing_key_defers_without_a_request(monkeypatch):
    c, _ = client(lambda r: pytest.fail("no request without a key"))
    monkeypatch.setenv("OPENAI_API_KEY", " ")
    with pytest.raises(llm.QuotaExhausted) as e:
        c.call("questions", [{"text": "x"}], {})
    assert e.value.reason == "config" and c.calls == 0


def test_a_rejected_request_logs_why(caplog):
    c, _ = client(lambda r: httpx.Response(400, json={"error": {"code": "invalid_value", "message": "detail not supported"}}))
    with pytest.raises(httpx.HTTPStatusError):
        c.call("questions", [{"text": "x"}], {})
    assert "detail not supported" in caplog.text


def test_stray_whitespace_around_the_key_is_dropped(monkeypatch):
    """A header value ending in CR is refused with an error that quotes it: the key would reach the log."""
    seen = []
    c, _ = client(lambda r: seen.append(r.headers["authorization"]) or reply([{"type": "message", "content": [{"type": "output_text", "text": "{}"}]}]))
    monkeypatch.setenv("OPENAI_API_KEY", "k1\r\n")
    c.call("questions", [{"text": "x"}], {})
    assert seen == ["Bearer k1"]


def test_bad_json_raises_value_error():
    c, _ = client(lambda r: reply([{"type": "message", "content": [{"type": "output_text", "text": "{not json"}]}]))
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
    monkeypatch.setenv("OPENAI_MIN_INTERVAL", "4")
    now = [100.0]
    c, waits = client(lambda r: ok({}), clock=lambda: now[0])
    c.call("a", [{"text": "1"}], {})
    c.call("a", [{"text": "2"}], {})
    assert waits == [4.0]


def test_image_part():
    assert llm.image_part(b"\xff\xd8") == {"type": "input_image", "image_url": "data:image/jpeg;base64,/9g=", "detail": "original"}


def test_a_reply_that_fails_its_check_is_not_cached():
    store = {}
    c, _ = client(lambda r: ok({"wrong": "shape"}), cache_get=store.get, cache_put=store.__setitem__)

    def check(reply):
        if "cells" not in reply:
            raise ValueError("no cells")

    with pytest.raises(ValueError):
        c.call("key", [{"text": "x"}], {}, check=check)
    assert store == {}  # the next "Đọc lại" asks again


def test_a_cached_reply_that_fails_its_check_is_asked_again():
    c, _ = client(lambda r: ok({"cells": ["1 A"]}), cache_get=lambda k: {"old": True}, cache_put=lambda k, v: None)

    def check(reply):
        if "cells" not in reply:
            raise ValueError("no cells")

    assert c.call("key", [{"text": "x"}], {}, check=check) == {"cells": ["1 A"]}
    assert c.calls == 1


def test_overloaded_model_defers_instead_of_failing():
    c, waits = client(lambda r: httpx.Response(503), now=lambda: NOW)
    with pytest.raises(llm.Busy) as e:
        c.call("questions", [{"text": "x"}], {})
    assert waits == [2, 8, 30]
    assert isinstance(e.value, llm.QuotaExhausted) and e.value.retry_at == NOW + timedelta(minutes=15)
    assert e.value.reason == "busy"
