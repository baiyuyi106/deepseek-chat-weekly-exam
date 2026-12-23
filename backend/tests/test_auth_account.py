import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.database import Base, SessionLocal, engine
from app.main import app
from app.models import User
from app.security import decrypt_secret


@pytest.fixture(autouse=True)
def reset_database() -> None:
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)


@pytest.fixture
def client() -> TestClient:
    with TestClient(app) as test_client:
        yield test_client


def register(client: TestClient) -> dict[str, object]:
    response = client.post(
        "/api/auth/register",
        json={
            "display_name": "测试用户",
            "email": "User@Example.com",
            "password": "strong-password",
        },
    )
    assert response.status_code == 201
    return response.json()


def test_register_login_and_current_user(client: TestClient) -> None:
    registration = register(client)
    assert registration["user"]["email"] == "user@example.com"
    assert registration["token_type"] == "bearer"

    duplicate = client.post(
        "/api/auth/register",
        json={
            "display_name": "另一个用户",
            "email": "user@example.com",
            "password": "another-password",
        },
    )
    assert duplicate.status_code == 409

    wrong_password = client.post(
        "/api/auth/login",
        json={"email": "user@example.com", "password": "incorrect-password"},
    )
    assert wrong_password.status_code == 401

    login = client.post(
        "/api/auth/login",
        json={"email": "user@example.com", "password": "strong-password"},
    )
    assert login.status_code == 200
    token = login.json()["access_token"]

    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["display_name"] == "测试用户"


def test_unauthenticated_account_is_rejected(client: TestClient) -> None:
    response = client.get("/api/account")
    assert response.status_code == 401


def test_api_key_is_encrypted_and_only_last_four_are_returned(client: TestClient) -> None:
    token = register(client)["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    secret = "sk-test-private-api-key-9876"

    response = client.put(
        "/api/account/api-key",
        headers=headers,
        json={"api_key": secret},
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["api_key_configured"] is True
    assert payload["api_key_last_four"] == "9876"
    assert secret not in response.text

    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == "user@example.com"))
        assert user is not None
        assert user.api_key_encrypted is not None
        assert secret not in user.api_key_encrypted
        assert decrypt_secret(user.api_key_encrypted) == secret


def test_balance_requires_configured_key(client: TestClient) -> None:
    token = register(client)["access_token"]
    response = client.get(
        "/api/account/balance",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert response.status_code == 409

