from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any

import httpx

from app.config import settings


class Context7SearchError(RuntimeError):
    pass


@dataclass(slots=True)
class SourceItem:
    title: str
    url: str
    snippet: str
    library_id: str | None = None

    def to_dict(self) -> dict[str, str | None]:
        return asdict(self)


def _normalized_url(value: object) -> str:
    if not isinstance(value, str) or not value.strip():
        return "https://context7.com"
    candidate = value.strip()
    if candidate.startswith(("https://", "http://")):
        return candidate
    if candidate.startswith("/"):
        return f"https://context7.com{candidate}"
    return "https://context7.com"


def _clip(value: str, limit: int) -> str:
    compact = " ".join(value.split())
    return compact if len(compact) <= limit else f"{compact[:limit].rstrip()}…"


class Context7SearchClient:
    async def search(self, query: str) -> list[SourceItem]:
        api_key = settings.context7_api_key.strip()
        if not api_key:
            raise Context7SearchError("服务器未配置 Context7 API Key")

        url = f"{settings.context7_api_base_url.rstrip('/')}/v3/search"
        timeout = httpx.Timeout(settings.context7_timeout_seconds)
        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                response = await client.get(
                    url,
                    params={"query": query[:2000], "type": "json"},
                    headers={
                        "Authorization": f"Bearer {api_key}",
                        "Accept": "application/json",
                    },
                )
        except httpx.TimeoutException as exc:
            raise Context7SearchError("联网文档搜索超时，请稍后重试") from exc
        except httpx.HTTPError as exc:
            raise Context7SearchError("联网文档搜索暂时不可用") from exc

        if response.status_code == 404:
            return []
        if response.status_code in {401, 403}:
            raise Context7SearchError("Context7 API Key 无效或没有搜索权限")
        if response.status_code == 429:
            raise Context7SearchError("联网文档搜索请求过于频繁，请稍后重试")
        if response.is_error:
            raise Context7SearchError(
                f"联网文档搜索失败（HTTP {response.status_code}）"
            )

        try:
            payload = response.json()
        except ValueError as exc:
            raise Context7SearchError("联网文档搜索返回了无法识别的数据") from exc
        if not isinstance(payload, dict):
            return []

        candidates: list[tuple[int, SourceItem]] = []
        for item in payload.get("infoSnippets") or []:
            if not isinstance(item, dict):
                continue
            content = str(item.get("content") or "")
            title = str(item.get("breadcrumb") or item.get("pageId") or "Context7 文档")
            candidates.append(
                (
                    int(item.get("rank") or 999),
                    SourceItem(
                        title=_clip(title, 180),
                        url=_normalized_url(item.get("pageId")),
                        snippet=_clip(content, 1000),
                        library_id=str(item.get("libraryId"))
                        if item.get("libraryId")
                        else None,
                    ),
                )
            )

        for item in payload.get("codeSnippets") or []:
            if not isinstance(item, dict):
                continue
            title_parts = [item.get("pageTitle"), item.get("codeTitle")]
            title = " · ".join(
                str(part).strip() for part in title_parts if part and str(part).strip()
            )
            code_examples = item.get("codeList") or []
            first_code = ""
            if code_examples and isinstance(code_examples[0], dict):
                first_code = str(code_examples[0].get("code") or "")
            snippet = item.get("codeDescription") or first_code
            candidates.append(
                (
                    int(item.get("rank") or 999),
                    SourceItem(
                        title=_clip(title or "Context7 代码示例", 180),
                        url=_normalized_url(item.get("codeId")),
                        snippet=_clip(str(snippet or ""), 1000),
                        library_id=str(item.get("libraryId"))
                        if item.get("libraryId")
                        else None,
                    ),
                )
            )

        results: list[SourceItem] = []
        seen: set[tuple[str, str]] = set()
        for _, source in sorted(candidates, key=lambda pair: pair[0]):
            identity = (source.url, source.title)
            if identity in seen or not source.snippet:
                continue
            seen.add(identity)
            results.append(source)
            if len(results) == 5:
                break
        return results

