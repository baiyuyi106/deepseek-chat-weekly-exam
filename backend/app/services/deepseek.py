from __future__ import annotations

import json
from collections.abc import AsyncIterator
from dataclasses import dataclass
from typing import Any

import httpx

from app.config import settings


@dataclass(slots=True)
class StreamChunk:
    content: str = ""
    reasoning: str = ""
    finish_reason: str | None = None


class DeepSeekError(RuntimeError):
    def __init__(self, message: str, *, code: str = "upstream_error") -> None:
        super().__init__(message)
        self.message = message
        self.code = code


class DeepSeekGateway:
    async def stream_chat(
        self,
        *,
        api_key: str,
        model: str,
        messages: list[dict[str, str]],
        deep_thinking: bool,
    ) -> AsyncIterator[StreamChunk]:
        body: dict[str, Any] = {
            "model": model,
            "messages": messages,
            "stream": True,
        }
        if deep_thinking:
            body["thinking"] = {"type": "enabled"}
            body["reasoning_effort"] = settings.deepseek_deep_thinking_effort

        url = f"{settings.deepseek_api_base_url.rstrip('/')}/chat/completions"
        timeout = httpx.Timeout(
            settings.deepseek_read_timeout_seconds,
            connect=settings.deepseek_connect_timeout_seconds,
        )
        headers = {
            "Authorization": f"Bearer {api_key}",
            "Accept": "text/event-stream",
            "Content-Type": "application/json",
        }

        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                async with client.stream("POST", url, headers=headers, json=body) as response:
                    if response.is_error:
                        await response.aread()
                        if response.status_code in {401, 403}:
                            raise DeepSeekError(
                                "DeepSeek API Key 无效或没有模型访问权限",
                                code="invalid_api_key",
                            )
                        if response.status_code == 429:
                            raise DeepSeekError(
                                "模型服务请求过于频繁，请稍后重试",
                                code="rate_limited",
                            )
                        raise DeepSeekError(
                            f"模型服务请求失败（HTTP {response.status_code}）",
                            code="upstream_error",
                        )

                    async for line in response.aiter_lines():
                        if not line or line.startswith(":"):
                            continue
                        if not line.startswith("data:"):
                            continue
                        data = line[5:].strip()
                        if not data:
                            continue
                        if data == "[DONE]":
                            break
                        try:
                            payload = json.loads(data)
                        except json.JSONDecodeError:
                            continue

                        choices = payload.get("choices") or []
                        if not choices:
                            continue
                        choice = choices[0]
                        delta = choice.get("delta") or {}
                        finish_reason = choice.get("finish_reason")
                        reasoning = (
                            delta.get("reasoning_content")
                            or delta.get("reasoning")
                            or ""
                        )
                        content = delta.get("content") or ""
                        if content or reasoning or finish_reason:
                            yield StreamChunk(
                                content=content,
                                reasoning=reasoning,
                                finish_reason=finish_reason,
                            )
        except DeepSeekError:
            raise
        except httpx.TimeoutException as exc:
            raise DeepSeekError(
                "模型服务响应超时，请稍后重试",
                code="upstream_timeout",
            ) from exc
        except httpx.HTTPError as exc:
            raise DeepSeekError(
                "无法连接模型服务，请稍后重试",
                code="upstream_unavailable",
            ) from exc

