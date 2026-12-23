from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
ENV_FILES = (REPOSITORY_ROOT / ".env", Path.cwd() / ".env")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=ENV_FILES,
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "DeepSeek Chat"
    app_env: str = "development"
    app_secret_key: str = "development-only-change-me"
    app_encryption_key: str = ""
    access_token_expire_minutes: int = 1440
    cors_origins: str = "http://localhost:5173,http://localhost:8080"

    database_url: str = (
        "mysql+pymysql://deepseek:deepseek_dev_password@127.0.0.1:3306/"
        "deepseek_chat?charset=utf8mb4"
    )

    deepseek_api_base_url: str = "https://api.deepseek.com/v1"
    deepseek_flash_model: str = "deepseek-v4.1-flash"
    deepseek_pro_model: str = "deepseek-v4-pro"
    deepseek_connect_timeout_seconds: float = 15
    deepseek_read_timeout_seconds: float = 180
    deepseek_deep_thinking_effort: str = "high"

    context7_api_base_url: str = "https://context7.com/api"
    context7_api_key: str = ""
    context7_timeout_seconds: float = 20

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    def model_id_for(self, model_key: str) -> str:
        if model_key == "flash":
            return self.deepseek_flash_model
        if model_key == "pro":
            return self.deepseek_pro_model
        raise ValueError(f"Unsupported model key: {model_key}")


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()

