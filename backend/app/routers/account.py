import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.dependencies import get_current_user
from app.models import User
from app.schemas import AccountResponse, ApiKeyUpdateRequest
from app.security import decrypt_secret, encrypt_secret, secret_last_four


router = APIRouter(prefix="/account", tags=["account"])


def _account_response(user: User) -> AccountResponse:
    return AccountResponse(
        id=user.id,
        display_name=user.display_name,
        email=user.email,
        api_key_configured=bool(user.api_key_encrypted),
        api_key_last_four=user.api_key_last_four,
    )


@router.get("", response_model=AccountResponse)
def get_account(current_user: User = Depends(get_current_user)) -> AccountResponse:
    return _account_response(current_user)


@router.put("/api-key", response_model=AccountResponse)
def update_api_key(
    payload: ApiKeyUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AccountResponse:
    api_key = payload.api_key.get_secret_value().strip()
    if len(api_key) < 8:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="API Key 长度不足",
        )

    current_user.api_key_encrypted = encrypt_secret(api_key)
    current_user.api_key_last_four = secret_last_four(api_key)
    db.add(current_user)
    db.commit()
    db.refresh(current_user)
    return _account_response(current_user)


@router.get("/balance")
def get_balance(current_user: User = Depends(get_current_user)) -> dict[str, object]:
    if not current_user.api_key_encrypted:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="请先配置 DeepSeek API Key",
        )

    api_key = decrypt_secret(current_user.api_key_encrypted)
    url = f"{settings.deepseek_api_base_url.rstrip('/')}/user/balance"
    timeout = httpx.Timeout(
        settings.deepseek_read_timeout_seconds,
        connect=settings.deepseek_connect_timeout_seconds,
    )
    try:
        with httpx.Client(timeout=timeout) as client:
            response = client.get(
                url,
                headers={"Authorization": f"Bearer {api_key}"},
            )
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="余额服务暂时不可用，请稍后重试",
        ) from exc

    if response.status_code == status.HTTP_404_NOT_FOUND:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="当前兼容接口不支持余额查询",
        )
    if response.is_error:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="上游余额接口拒绝了请求，请检查 API Key",
        )

    try:
        payload = response.json()
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="余额接口返回了无法识别的数据",
        ) from exc

    return payload if isinstance(payload, dict) else {"data": payload}

