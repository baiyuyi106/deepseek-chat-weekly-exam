import asyncio
import json
from collections.abc import AsyncIterator
from typing import Any

import pytest

from app.services import deepseek as deepseek_module
from app.services import search as search_module
from app.config import Settings
from app.services.deepseek import DeepSeekGateway, StreamChunk
from app.services.search import Context7SearchClient, Context7SearchError


def test_default_model_ids_match_real_upstream_catalog() -> None:
    isolated_settings = Settings(_env_file=None)

    assert isolated_settings.model_id_for("flash") == "deepseek-flash"
    assert isolated_settings.model_id_for("pro") == "deepseek-v4-pro"


class FakeSearchResponse:
    def __init__(self, status_code: int, payload: dict[str, Any]) -> None:
        self.status_code = status_code
        self._payload = payload

    @property
    def is_error(self) -> bool:
        return self.status_code >= 400

    def json(self) -> dict[str, Any]:
        return self._payload


class FakeSearchClient:
    response: FakeSearchResponse
    last_params: dict[str, object] | None = None
    last_headers: dict[str, str] | None = None

    def __init__(self, *, timeout: object) -> None:
        del timeout

    async def __aenter__(self) -> "FakeSearchClient":
        return self

    async def __aexit__(self, *_args: object) -> None:
        return None

    async def get(
        self,
        _url: str,
        *,
        params: dict[str, object],
        headers: dict[str, str],
    ) -> FakeSearchResponse:
        type(self).last_params = params
        type(self).last_headers = headers
        return type(self).response


def test_context7_search_parses_sorts_and_deduplicates(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    FakeSearchClient.response = FakeSearchResponse(
        200,
        {
            "infoSnippets": [
                {
                    "rank": 2,
                    "pageId": "/docs/streaming",
                    "breadcrumb": "Streaming",
                    "content": "Use StreamingResponse.",
                    "libraryId": "/fastapi/fastapi",
                },
                {
                    "rank": 1,
                    "pageId": "https://example.com/a",
                    "breadcrumb": "First result",
                    "content": "Highest ranked snippet.",
                    "libraryId": "/example/library",
                },
            ],
            "codeSnippets": [
                {
                    "rank": 2,
                    "pageTitle": "Streaming",
                    "codeTitle": "Use StreamingResponse.",
                    "codeDescription": "Use StreamingResponse.",
                    "codeId": "/docs/streaming",
                    "libraryId": "/fastapi/fastapi",
                    "codeList": [],
                }
            ],
        },
    )
    monkeypatch.setattr(
        search_module.httpx,
        "AsyncClient",
        lambda *, timeout: FakeSearchClient(timeout=timeout),
    )

    sources = asyncio.run(Context7SearchClient().search("FastAPI streaming"))

    assert [source.title for source in sources] == ["First result", "Streaming"]
    assert sources[0].url == "https://example.com/a"
    assert sources[1].url == "https://context7.com/docs/streaming"
    assert FakeSearchClient.last_params == {
        "query": "FastAPI streaming",
        "type": "json",
    }


def test_context7_rejects_invalid_key(monkeypatch: pytest.MonkeyPatch) -> None:
    FakeSearchClient.response = FakeSearchResponse(401, {})
    monkeypatch.setattr(
        search_module.httpx,
        "AsyncClient",
        lambda *, timeout: FakeSearchClient(timeout=timeout),
    )

    with pytest.raises(Context7SearchError, match="无效"):
        asyncio.run(Context7SearchClient().search("anything"))


class FakeDeepSeekStream:
    status_code = 200
    is_error = False

    async def __aenter__(self) -> "FakeDeepSeekStream":
        return self

    async def __aexit__(self, *_args: object) -> None:
        return None

    async def aread(self) -> bytes:
        return b""

    async def aiter_lines(self) -> AsyncIterator[str]:
        yield 'data: {"choices":[{"delta":{"reasoning_content":"思考"},"finish_reason":null}]}'
        yield 'data: {"choices":[{"delta":{"content":"答案"},"finish_reason":null}]}'
        yield 'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}'
        yield "data: [DONE]"


class FakeDeepSeekClient:
    last_url: str = ""
    last_headers: dict[str, str] = {}
    last_body: dict[str, Any] = {}

    def __init__(self, *, timeout: object) -> None:
        del timeout

    async def __aenter__(self) -> "FakeDeepSeekClient":
        return self

    async def __aexit__(self, *_args: object) -> None:
        return None

    def stream(
        self,
        _method: str,
        url: str,
        *,
        headers: dict[str, str],
        json: dict[str, Any],
    ) -> FakeDeepSeekStream:
        type(self).last_url = url
        type(self).last_headers = headers
        type(self).last_body = json
        return FakeDeepSeekStream()


def test_deepseek_gateway_builds_request_and_parses_sse(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        deepseek_module.httpx,
        "AsyncClient",
        lambda *, timeout: FakeDeepSeekClient(timeout=timeout),
    )

    async def collect() -> list[StreamChunk]:
        chunks: list[StreamChunk] = []
        async for chunk in DeepSeekGateway().stream_chat(
            api_key="sk-private-test",
            model="deepseek-v4-pro",
            messages=[{"role": "user", "content": "你好"}],
            deep_thinking=True,
        ):
            chunks.append(chunk)
        return chunks

    chunks = asyncio.run(collect())

    assert [(chunk.content, chunk.reasoning) for chunk in chunks] == [
        ("", "思考"),
        ("答案", ""),
        ("", ""),
    ]
    assert chunks[-1].finish_reason == "stop"
    assert FakeDeepSeekClient.last_url.endswith("/chat/completions")
    assert FakeDeepSeekClient.last_headers["Authorization"] == "Bearer sk-private-test"
    assert FakeDeepSeekClient.last_body["stream"] is True
    assert FakeDeepSeekClient.last_body["thinking"] == {"type": "enabled"}

