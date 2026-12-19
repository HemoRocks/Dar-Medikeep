"""
Basic tests to ensure pytest is working correctly.
"""

import pytest
from fastapi.testclient import TestClient


def test_basic_math():
    """Test basic math to ensure pytest is working."""
    assert 1 + 1 == 2
    assert 2 * 3 == 6


def test_string_operations():
    """Test basic string operations."""
    test_string = "Medical Records"
    assert "Medical" in test_string
    assert test_string.lower() == "medical records"


def test_app_health(client: TestClient):
    """Test basic app health endpoint."""
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_health_database_outage(client, monkeypatch):
    from sqlalchemy.exc import OperationalError
    from app.main import engine

    def unavailable():
        raise OperationalError(None, None, Exception("private connection details"))

    with monkeypatch.context() as patch:
        patch.setattr(engine, "connect", unavailable)
        response = client.get("/health")
        assert response.status_code == 503
        assert response.json()["database"] == "unavailable"
        assert "private connection details" not in response.text
    assert client.get("/health").status_code == 200


def test_health_database_timeout(client, monkeypatch):
    import time
    from app import main

    monkeypatch.setattr(main, "_probe_timeout", 0.01)
    monkeypatch.setattr(main, "_database_ready", lambda: time.sleep(0.1) or True)
    response = client.get("/health")
    assert response.status_code == 503
    assert response.json()["status"] == "unhealthy"


class TestBasicFunctionality:
    """Basic functionality tests."""

    def test_environment_setup(self):
        """Test that environment variables are set correctly."""
        import os

        assert os.getenv("TESTING") == "1"

    def test_imports(self):
        """Test that key modules can be imported."""
        from app.main import app
        from app.core.config import settings

        assert app is not None
        assert settings is not None
