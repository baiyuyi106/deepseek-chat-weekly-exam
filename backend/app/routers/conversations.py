from __future__ import annotations

import asyncio
import json
from datetime import UTC, datetime
from collections.abc import AsyncIterator
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Response, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import SessionLocal, get_db
from app.dependencies import get_current_user
from app.models import Conversation, Message, User, utc_now
from app.schemas import (
    ChatRequest,
    ConversationCreateRequest,
    ConversationDetail,
    ConversationSummary,
    ConversationUpdateRequest,
    MessageResponse,
    SourceResponse,
)
from app.security import decrypt_secret
from app.services.deepseek import DeepSeekError, DeepSeekGateway, StreamChunk
from app.services.search import Context7SearchClient, Context7SearchError, SourceItem


router = APIRouter(prefix="/conversations", tags=["conversations"])
deepseek_gateway = DeepSeekGateway()
search_client = Context7SearchClient()


def _get_owned_conversation(
    db: Session,
    user_id: str,
    conversation_id: str,
) -> Conversation:
    conversation = db.scalar(
        select(Conversation).where(
            Conversation.id == conversation_id,
            Conversation.user_id == user_id,
        )
    )
    if conversation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="会话不存在",
        )
    return conversation


def _summary(conversation: Conversation) -> ConversationSummary:
    return ConversationSummary(
        id=conversation.id,
        title=conversation.title,
        model_key=conversation.model_key,
        created_at=conversation.created_at,
        updated_at=conversation.updated_at,
    )


def _sources_from_message(message: Message) -> list[SourceResponse]:
    if not message.sources_json:
        return []
    try:
        raw = json.loads(message.sources_json)
    except (TypeError, json.JSONDecodeError):
        return []
    if not isinstance(raw, list):
        return []
    sources: list[SourceResponse] = []
    for item in raw:
        try:
            sources.append(SourceResponse.model_validate(item))
        except (TypeError, ValueError):
            continue
    return sources


def _message_response(message: Message) -> MessageResponse:
    return MessageResponse(
        id=message.id,
        role=message.role,
        content=message.content,
        reasoning_content=message.reasoning_content,
        model_key=message.model_key,
        deep_thinking=message.deep_thinking,
        web_search=message.web_search,
        sources=_sources_from_message(message),
        status=message.status,
        created_at=message.created_at,
    )


def _detail(conversation: Conversation, messages: list[Message]) -> ConversationDetail:
    return ConversationDetail(
        id=conversation.id,
        title=conversation.title,
        model_key=conversation.model_key,
        created_at=conversation.created_at,
        updated_at=conversation.updated_at,
        messages=[_message_response(message) for message in messages],
    )


def _conversation_messages(db: Session, conversation_id: str) -> list[Message]:
    return list(
        db.scalars(
            select(Message)
            .where(Message.conversation_id == conversation_id)
            .order_by(Message.created_at.asc(), Message.id.asc())
        )
    )


def _auto_title(content: str) -> str:
    compact = " ".join(content.split())
    return compact[:36] + ("…" if len(compact) > 36 else "") or "新对话"


def _model_messages(
    history: list[Message],
    *,
    search_requested: bool,
    sources: list[SourceItem],
    search_notice: str | None,
) -> list[dict[str, str]]:
    system_content = (
        "你是一个严谨、清晰的中文 AI 助手。使用 Markdown 回答，不要虚构事实。"
    )
    if search_requested:
        if sources:
            lines = [
                "下面是 Context7 在线文档检索结果。回答时应利用这些证据，"
                "并在相关陈述后用 [1]、[2] 这样的编号引用来源。",
                "",
            ]
            for index, source in enumerate(sources, start=1):
                lines.append(
                    f"[{index}] {source.title}\nURL: {source.url}\n"
                    f"内容: {source.snippet}"
                )
            system_content += "\n\n" + "\n\n".join(lines)
        elif search_notice:
            system_content += (
                f"\n\n用户开启了联网搜索，但本次检索不可用：{search_notice}。"
                "请说明无法验证实时信息，不要编造检索结果。"
            )
        else:
            system_content += (
                "\n\n用户开启了联网搜索，但 Context7 没有返回相关文档。"
                "请明确说明没有检索到证据，不要编造实时信息。"
            )

    payload: list[dict[str, str]] = [{"role": "system", "content": system_content}]
    for message in history[-40:]:
        if message.role not in {"user", "assistant"}:
            continue
        content = message.content.strip()
        if not content:
            continue
        payload.append({"role": message.role, "content": content})
    return payload


def _sse(event: str, payload: dict[str, Any]) -> str:
    serialized = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    return f"event: {event}\ndata: {serialized}\n\n"


@router.get("", response_model=list[ConversationSummary])
def list_conversations(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ConversationSummary]:
    conversations = db.scalars(
        select(Conversation)
        .where(Conversation.user_id == current_user.id)
        .order_by(Conversation.updated_at.desc(), Conversation.created_at.desc())
    )
    return [_summary(conversation) for conversation in conversations]


@router.post(
    "",
    response_model=ConversationSummary,
    status_code=status.HTTP_201_CREATED,
)
def create_conversation(
    payload: ConversationCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ConversationSummary:
    conversation = Conversation(
        user_id=current_user.id,
        title="新对话",
        model_key=payload.model_key,
    )
    db.add(conversation)
    db.commit()
    db.refresh(conversation)
    return _summary(conversation)


@router.get("/{conversation_id}", response_model=ConversationDetail)
def get_conversation(
    conversation_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ConversationDetail:
    conversation = _get_owned_conversation(db, current_user.id, conversation_id)
    return _detail(conversation, _conversation_messages(db, conversation.id))


@router.patch("/{conversation_id}", response_model=ConversationSummary)
def rename_conversation(
    conversation_id: str,
    payload: ConversationUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ConversationSummary:
    conversation = _get_owned_conversation(db, current_user.id, conversation_id)
    conversation.title = payload.title
    conversation.updated_at = utc_now()
    db.commit()
    db.refresh(conversation)
    return _summary(conversation)


@router.delete("/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_conversation(
    conversation_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    conversation = _get_owned_conversation(db, current_user.id, conversation_id)
    db.delete(conversation)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{conversation_id}/messages")
async def send_message(
    conversation_id: str,
    payload: ChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    conversation = _get_owned_conversation(db, current_user.id, conversation_id)
    if not current_user.api_key_encrypted:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="请先在账户设置中配置 DeepSeek API Key",
        )

    history = _conversation_messages(db, conversation.id)
    user_message: Message | None = None

    if payload.regenerate:
        user_message = next(
            (message for message in reversed(history) if message.role == "user"),
            None,
        )
        if user_message is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="当前会话没有可重新生成的用户消息",
            )
        content = user_message.content
        if history and history[-1].role == "assistant":
            db.delete(history[-1])
            history = history[:-1]
    else:
        content = (payload.content or "").strip()
        user_message = Message(
            conversation_id=conversation.id,
            role="user",
            content=content,
            model_key=payload.model,
            deep_thinking=payload.deep_thinking,
            web_search=payload.web_search,
            status="completed",
        )
        db.add(user_message)
        db.flush()
        history.append(user_message)
        if conversation.title == "新对话":
            conversation.title = _auto_title(content)

    conversation.model_key = payload.model
    conversation.updated_at = utc_now()
    db.commit()
    db.refresh(user_message)

    history = _conversation_messages(db, conversation.id)
    sources: list[SourceItem] = []
    search_notice: str | None = None
    if payload.web_search:
        try:
            sources = await search_client.search(content)
        except Context7SearchError as exc:
            search_notice = str(exc)

    model_messages = _model_messages(
        history,
        search_requested=payload.web_search,
        sources=sources,
        search_notice=search_notice,
    )
    assistant_message = Message(
        conversation_id=conversation.id,
        role="assistant",
        content="",
        reasoning_content="",
        model_key=payload.model,
        deep_thinking=payload.deep_thinking,
        web_search=payload.web_search,
        sources_json=json.dumps(
            [source.to_dict() for source in sources],
            ensure_ascii=False,
        ),
        status="streaming",
    )
    db.add(assistant_message)
    db.commit()
    db.refresh(assistant_message)

    api_key = decrypt_secret(current_user.api_key_encrypted)
    model_id = settings.model_id_for(payload.model)
    gateway = deepseek_gateway
    source_payload = [source.to_dict() for source in sources]

    async def event_stream() -> AsyncIterator[str]:
        content_parts: list[str] = []
        reasoning_parts: list[str] = []
        finish_reason: str | None = None

        yield _sse(
            "meta",
            {
                "conversation_id": conversation.id,
                "user_message_id": user_message.id,
                "assistant_message_id": assistant_message.id,
                "model": payload.model,
            },
        )
        if payload.web_search:
            yield _sse(
                "sources",
                {"items": source_payload, "notice": search_notice},
            )

        stream_db = SessionLocal()
        persisted_message = stream_db.get(Message, assistant_message.id)
        persisted_conversation = stream_db.get(Conversation, conversation.id)

        def persist_stream(status_value: str) -> None:
            if persisted_message is not None:
                persisted_message.content = "".join(content_parts)
                persisted_message.reasoning_content = "".join(reasoning_parts) or None
                persisted_message.status = status_value
            if persisted_conversation is not None and status_value == "completed":
                persisted_conversation.updated_at = datetime.now(UTC)
            try:
                stream_db.commit()
            except Exception:
                stream_db.rollback()

        def close_stream_session() -> None:
            nonlocal stream_db
            if stream_db is not None:
                stream_db.close()
                stream_db = None

        try:
            async for chunk in gateway.stream_chat(
                api_key=api_key,
                model=model_id,
                messages=model_messages,
                deep_thinking=payload.deep_thinking,
            ):
                if chunk.reasoning:
                    reasoning_parts.append(chunk.reasoning)
                    yield _sse("reasoning", {"content": chunk.reasoning})
                if chunk.content:
                    content_parts.append(chunk.content)
                    yield _sse("delta", {"content": chunk.content})
                if chunk.finish_reason:
                    finish_reason = chunk.finish_reason

            persist_stream("completed")
            close_stream_session()
            yield _sse(
                "done",
                {
                    "message_id": assistant_message.id,
                    "finish_reason": finish_reason or "stop",
                },
            )
        except asyncio.CancelledError:
            persist_stream("cancelled")
            close_stream_session()
            raise
        except DeepSeekError as exc:
            persist_stream("failed")
            close_stream_session()
            yield _sse("error", {"code": exc.code, "message": exc.message})
        except Exception:
            persist_stream("failed")
            close_stream_session()
            yield _sse(
                "error",
                {
                    "code": "internal_error",
                    "message": "生成回答时发生内部错误，请稍后重试",
                },
            )
        finally:
            if stream_db is not None:
                persist_stream("cancelled")
                close_stream_session()

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "X-Accel-Buffering": "no",
        },
    )

