from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, EmailStr, Field, SecretStr, StringConstraints


DisplayName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=80)]
PasswordValue = Annotated[str, Field(min_length=8, max_length=128)]


class RegisterRequest(BaseModel):
    display_name: DisplayName
    email: EmailStr
    password: PasswordValue


class LoginRequest(BaseModel):
    email: EmailStr
    password: PasswordValue


class UserResponse(BaseModel):
    id: str
    display_name: str
    email: str
    api_key_configured: bool
    api_key_last_four: str | None
    created_at: datetime


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserResponse


class AccountResponse(BaseModel):
    id: str
    display_name: str
    email: str
    api_key_configured: bool
    api_key_last_four: str | None


class ApiKeyUpdateRequest(BaseModel):
    api_key: SecretStr = Field(min_length=8, max_length=512)

