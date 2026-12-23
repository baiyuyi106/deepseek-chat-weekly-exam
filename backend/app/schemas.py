from datetime import datetime
from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    EmailStr,
    Field,
    SecretStr,
    StringConstraints,
    model_validator,
)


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


ModelKey = Literal["flash", "pro"]
ConversationTitle = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=80),
]


class ConversationCreateRequest(BaseModel):
    model_key: ModelKey = "flash"


class ConversationUpdateRequest(BaseModel):
    title: ConversationTitle


class SourceResponse(BaseModel):
    title: str
    url: str
    snippet: str
    library_id: str | None = None


class MessageResponse(BaseModel):
    id: str
    role: str
    content: str
    reasoning_content: str | None
    model_key: str | None
    deep_thinking: bool
    web_search: bool
    sources: list[SourceResponse] = Field(default_factory=list)
    status: str
    created_at: datetime


class ConversationSummary(BaseModel):
    id: str
    title: str
    model_key: str
    created_at: datetime
    updated_at: datetime


class ConversationDetail(ConversationSummary):
    messages: list[MessageResponse] = Field(default_factory=list)


class ChatRequest(BaseModel):
    content: str | None = Field(default=None, max_length=20000)
    model: ModelKey = "flash"
    deep_thinking: bool = False
    web_search: bool = False
    regenerate: bool = False

    @model_validator(mode="after")
    def validate_message_content(self) -> "ChatRequest":
        if not self.regenerate and not (self.content and self.content.strip()):
            raise ValueError("消息内容不能为空")
        return self


