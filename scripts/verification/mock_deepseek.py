"""Verification-only OpenAI-compatible mock used for successful stream screenshots."""

import asyncio
import json
from collections.abc import AsyncIterator

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, StreamingResponse


app = FastAPI()


def line(payload: dict[str, object]) -> str:
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"


@app.get("/v1/user/balance")
async def balance() -> JSONResponse:
    return JSONResponse(
        {
            "is_available": True,
            "balance_infos": [
                {
                    "currency": "CNY",
                    "total_balance": "12.34",
                    "granted_balance": "0.00",
                    "topped_up_balance": "12.34",
                }
            ],
        }
    )


@app.post("/v1/chat/completions")
async def chat_completions(request: Request) -> StreamingResponse:
    payload = await request.json()
    model = str(payload.get("model") or "deepseek-v4.1-flash")

    async def stream() -> AsyncIterator[str]:
        yield line(
            {
                "model": model,
                "choices": [
                    {
                        "delta": {"reasoning_content": "我先核对流式响应和来源引用，再组织答案。"},
                        "finish_reason": None,
                    }
                ],
            }
        )
        await asyncio.sleep(0.05)
        pieces = [
            "## FastAPI SSE 实现要点\n\n",
            "- 使用 `StreamingResponse` 返回 `text/event-stream`。\n",
            "- 每个事件以 `event:` 和 `data:` 描述，并以空行结束 [1]。\n",
            "- 生产代理需要关闭响应缓冲。\n\n",
            "```python\n",
            "return StreamingResponse(events(), media_type='text/event-stream')\n",
            "```\n",
        ]
        for piece in pieces:
            yield line(
                {
                    "model": model,
                    "choices": [
                        {
                            "delta": {"content": piece},
                            "finish_reason": None,
                        }
                    ],
                }
            )
            await asyncio.sleep(0.04)
        yield line(
            {
                "model": model,
                "choices": [{"delta": {}, "finish_reason": "stop"}],
            }
        )
        yield "data: [DONE]\n\n"

    return StreamingResponse(stream(), media_type="text/event-stream")

