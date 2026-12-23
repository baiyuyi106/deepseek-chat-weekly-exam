import json
from collections.abc import AsyncIterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.database import Base, SessionLocal, engine
from app.main import app
from app.models import Conversation, Message
from app.routers import conversations as conversations_module
from app.services.deepseek import DeepSeekError, DeepSeekGateway, StreamChunk
from app.services.search import Context7SearchClient, SourceItem


@pytest.fixture(autouse=True)
def reset_database() -> None:
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)


@pytest.fixture
def client() -> TestClient:
    with TestClient(app) as test_client:
        yield test_client


def auth_headers(client: TestClient, email: str = "chat@example.com") -> dict[str, str]:
    response = client.post(
        "/api/auth/register",
        json={
            "display_name": "会话测试",
            "email": email,
            "password": "strong-password",
        },
    )
    assert response.status_code == 201
    token = response.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    key_response = client.put(
        "/api/account/api-key",
        headers=headers,
        json={"api_key": "sk-test-streaming-key-1234"},
    )
    assert key_response.status_code == 200
    return headers


def parse_sse(text: str) -> list[tuple[str, dict[str, object]]]:
    events: list[tuple[str, dict[str, object]]] = []
    event_name = "message"
    for line in text.splitlines():
        if line.startswith("event:"):
            event_name = line[6:].strip()
        elif line.startswith("data:"):
            events.append((event_name, json.loads(line[5:].strip())))
    return events


def test_conversation_crud_and_user_isolation(client: TestClient) -> None:
    headers = auth_headers(client)
    created = client.post(
        "/api/conversations",
        headers=headers,
        json={"model_key": "flash"},
    )
    assert created.status_code == 201
    conversation_id = created.json()["id"]

    listed = client.get("/api/conversations", headers=headers)
    assert [item["id"] for item in listed.json()] == [conversation_id]

    renamed = client.patch(
        f"/api/conversations/{conversation_id}",
        headers=headers,
        json={"title": "昆明旅行计划"},
    )
    assert renamed.status_code == 200
    assert renamed.json()["title"] == "昆明旅行计划"

    other_headers = auth_headers(client, "other@example.com")
    hidden = client.get(
        f"/api/conversations/{conversation_id}",
        headers=other_headers,
    )
    assert hidden.status_code == 404

    deleted = client.delete(
        f"/api/conversations/{conversation_id}",
        headers=headers,
    )
    assert deleted.status_code == 204
    assert client.get("/api/conversations", headers=headers).json() == []


def test_sse_stream_persists_content_reasoning_and_model(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    captured: dict[str, object] = {}

    async def fake_stream(
        _self: DeepSeekGateway,
        *,
        api_key: str,
        model: str,
        messages: list[dict[str, str]],
        deep_thinking: bool,
    ) -> AsyncIterator[StreamChunk]:
        captured.update(
            {
                "api_key": api_key,
                "model": model,
                "messages": messages,
                "deep_thinking": deep_thinking,
            }
        )
        yield StreamChunk(reasoning="先分析问题。")
        yield StreamChunk(content="# 标题\n\n")
        yield StreamChunk(content="最终回答", finish_reason="stop")

    monkeypatch.setattr(DeepSeekGateway, "stream_chat", fake_stream)
    headers = auth_headers(client)
    created = client.post("/api/conversations", headers=headers, json={})
    conversation_id = created.json()["id"]

    response = client.post(
        f"/api/conversations/{conversation_id}/messages",
        headers=headers,
        json={
            "content": "请解释 SSE",
            "model": "pro",
            "deep_thinking": True,
            "web_search": False,
        },
    )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    events = parse_sse(response.text)
    event_names = [name for name, _ in events]
    assert event_names == ["meta", "reasoning", "delta", "delta", "done"]
    assert events[1][1]["content"] == "先分析问题。"
    assert "".join(
        payload["content"]
        for name, payload in events
        if name == "delta"
    ) == "# 标题\n\n最终回答"

    assert captured["api_key"] == "sk-test-streaming-key-1234"
    assert captured["model"] == "deepseek-v4-pro"
    assert captured["deep_thinking"] is True
    model_messages = captured["messages"]
    assert isinstance(model_messages, list)
    assert model_messages[-1] == {"role": "user", "content": "请解释 SSE"}

    detail = client.get(
        f"/api/conversations/{conversation_id}",
        headers=headers,
    ).json()
    assert detail["title"] == "请解释 SSE"
    assert detail["model_key"] == "pro"
    assert len(detail["messages"]) == 2
    assistant = detail["messages"][1]
    assert assistant["content"] == "# 标题\n\n最终回答"
    assert assistant["reasoning_content"] == "先分析问题。"
    assert assistant["status"] == "completed"


def test_web_search_sources_are_forwarded_to_model(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    captured_prompt: dict[str, str] = {}

    async def fake_search(_self: Context7SearchClient, query: str) -> list[SourceItem]:
        assert query == "FastAPI SSE 怎么使用"
        return [
            SourceItem(
                title="FastAPI Response",
                url="https://fastapi.tiangolo.com/advanced/custom-response/",
                snippet="Use StreamingResponse for streaming responses.",
                library_id="/fastapi/fastapi",
            )
        ]

    async def fake_stream(
        _self: DeepSeekGateway,
        *,
        api_key: str,
        model: str,
        messages: list[dict[str, str]],
        deep_thinking: bool,
    ) -> AsyncIterator[StreamChunk]:
        del api_key, model, deep_thinking
        captured_prompt["system"] = messages[0]["content"]
        yield StreamChunk(content="StreamingResponse 用于流式响应 [1]", finish_reason="stop")

    monkeypatch.setattr(Context7SearchClient, "search", fake_search)
    monkeypatch.setattr(DeepSeekGateway, "stream_chat", fake_stream)

    headers = auth_headers(client)
    conversation_id = client.post(
        "/api/conversations",
        headers=headers,
        json={},
    ).json()["id"]

    response = client.post(
        f"/api/conversations/{conversation_id}/messages",
        headers=headers,
        json={
            "content": "FastAPI SSE 怎么使用",
            "web_search": True,
        },
    )
    assert response.status_code == 200
    events = parse_sse(response.text)
    sources_event = next(payload for name, payload in events if name == "sources")
    assert sources_event["items"][0]["title"] == "FastAPI Response"
    assert "https://fastapi.tiangolo.com/advanced/custom-response/" in captured_prompt["system"]
    assert "[1]" in captured_prompt["system"]


def test_upstream_error_is_emitted_and_partial_answer_is_saved(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def failing_stream(
        _self: DeepSeekGateway,
        *,
        api_key: str,
        model: str,
        messages: list[dict[str, str]],
        deep_thinking: bool,
    ) -> AsyncIterator[StreamChunk]:
        del api_key, model, messages, deep_thinking
        yield StreamChunk(content="部分内容")
        raise DeepSeekError("模型服务响应超时", code="upstream_timeout")

    monkeypatch.setattr(DeepSeekGateway, "stream_chat", failing_stream)
    headers = auth_headers(client)
    conversation_id = client.post(
        "/api/conversations",
        headers=headers,
        json={},
    ).json()["id"]

    response = client.post(
        f"/api/conversations/{conversation_id}/messages",
        headers=headers,
        json={"content": "触发超时"},
    )
    events = parse_sse(response.text)
    assert events[-1][0] == "error"
    assert events[-1][1]["code"] == "upstream_timeout"

    with SessionLocal() as db:
        conversation = db.scalar(select(Conversation))
        assert conversation is not None
        assistant = db.scalar(
            select(Message).where(Message.role == "assistant")
        )
        assert assistant is not None
        assert assistant.content == "部分内容"
        assert assistant.status == "failed"


def test_regenerate_replaces_last_assistant_message(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    counter = 0

    async def fake_stream(
        _self: DeepSeekGateway,
        *,
        api_key: str,
        model: str,
        messages: list[dict[str, str]],
        deep_thinking: bool,
    ) -> AsyncIterator[StreamChunk]:
        nonlocal counter
        del api_key, model, messages, deep_thinking
        counter += 1
        yield StreamChunk(content=f"回答 {counter}", finish_reason="stop")

    monkeypatch.setattr(DeepSeekGateway, "stream_chat", fake_stream)
    headers = auth_headers(client)
    conversation_id = client.post(
        "/api/conversations",
        headers=headers,
        json={},
    ).json()["id"]
    client.post(
        f"/api/conversations/{conversation_id}/messages",
        headers=headers,
        json={"content": "同一个问题"},
    )

    for expected_answer in (2, 3):
        regenerated = client.post(
            f"/api/conversations/{conversation_id}/messages",
            headers=headers,
            json={"content": None, "regenerate": True},
        )
        assert regenerated.status_code == 200
        detail = client.get(
            f"/api/conversations/{conversation_id}",
            headers=headers,
        ).json()
        assert len(detail["messages"]) == 2
        assert detail["messages"][1]["content"] == f"回答 {expected_answer}"


def test_unknown_model_and_empty_message_are_rejected(client: TestClient) -> None:
    headers = auth_headers(client)
    conversation_id = client.post(
        "/api/conversations",
        headers=headers,
        json={},
    ).json()["id"]

    unknown = client.post(
        f"/api/conversations/{conversation_id}/messages",
        headers=headers,
        json={"content": "hello", "model": "untrusted-model"},
    )
    assert unknown.status_code == 422

    empty = client.post(
        f"/api/conversations/{conversation_id}/messages",
        headers=headers,
        json={"content": "   "},
    )
    assert empty.status_code == 422

