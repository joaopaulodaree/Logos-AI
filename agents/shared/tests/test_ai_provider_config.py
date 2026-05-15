from __future__ import annotations

import pytest

from shared.ai_provider_config import (
    AiProviderConfig,
    UserAiConfigOverride,
    get_ai_provider_config,
    get_ai_provider_config_with_override,
    try_get_ai_provider_config_with_override,
)

_ENV_KEYS = [
    "AI_PROVIDER",
    "GROQ_API_KEY",
    "OPENROUTER_API_KEY",
    "OPENROUTER_BASE_URL",
    "OPENROUTER_MODEL",
    "AI_API_KEY",
    "GROQ_BASE_URL",
    "AI_BASE_URL",
    "GROQ_MODEL",
    "AI_MODEL",
]


def _clear_groq_and_generic_keys(monkeypatch: pytest.MonkeyPatch) -> None:
    for key in _ENV_KEYS:
        monkeypatch.delenv(key, raising=False)


def test_override_api_key_replaces_env_key(monkeypatch: pytest.MonkeyPatch) -> None:
    _clear_groq_and_generic_keys(monkeypatch)
    monkeypatch.setenv("GROQ_API_KEY", "gsk_env_key_123")
    override = UserAiConfigOverride(api_key="gsk_override_key_456")
    config = get_ai_provider_config_with_override("groq", override)
    assert config.api_key == "gsk_override_key_456"


def test_override_none_fields_use_env(monkeypatch: pytest.MonkeyPatch) -> None:
    _clear_groq_and_generic_keys(monkeypatch)
    monkeypatch.setenv("GROQ_API_KEY", "gsk_env_key")
    monkeypatch.setenv("GROQ_MODEL", "env-model")
    override = UserAiConfigOverride(api_key="gsk_my_key")
    config = get_ai_provider_config_with_override("groq", override)
    assert config.api_key == "gsk_my_key"
    assert config.model == "env-model"
    assert "api.groq.com" in config.base_url


def test_override_none_passthrough(monkeypatch: pytest.MonkeyPatch) -> None:
    _clear_groq_and_generic_keys(monkeypatch)
    monkeypatch.setenv("GROQ_API_KEY", "gsk_some_key")
    base = get_ai_provider_config("groq")
    result = get_ai_provider_config_with_override("groq", None)
    assert result.api_key == base.api_key
    assert result.model == base.model
    assert result.base_url == base.base_url


def test_try_override_returns_none_when_no_key(monkeypatch: pytest.MonkeyPatch) -> None:
    _clear_groq_and_generic_keys(monkeypatch)
    result = try_get_ai_provider_config_with_override("groq", None)
    assert result is None


def test_try_override_returns_config_when_override_provides_key(monkeypatch: pytest.MonkeyPatch) -> None:
    _clear_groq_and_generic_keys(monkeypatch)
    override = UserAiConfigOverride(api_key="gsk_injected_key")
    result = try_get_ai_provider_config_with_override("groq", override)
    assert result is not None
    assert result.api_key == "gsk_injected_key"


def test_override_model_and_base_url(monkeypatch: pytest.MonkeyPatch) -> None:
    _clear_groq_and_generic_keys(monkeypatch)
    monkeypatch.setenv("GROQ_API_KEY", "gsk_key")
    override = UserAiConfigOverride(model="custom-model", base_url="https://custom.api/v1")
    config = get_ai_provider_config_with_override("groq", override)
    assert config.model == "custom-model"
    assert config.base_url == "https://custom.api/v1"
    assert config.api_key == "gsk_key"


def test_whitespace_env_key_is_treated_as_missing(monkeypatch: pytest.MonkeyPatch) -> None:
    _clear_groq_and_generic_keys(monkeypatch)
    monkeypatch.setenv("GROQ_API_KEY", "   ")
    with pytest.raises(RuntimeError, match="GROQ_API_KEY ou AI_API_KEY nao configurada."):
        get_ai_provider_config("groq")


def test_openrouter_ignores_incompatible_user_override_when_env_key_exists(monkeypatch: pytest.MonkeyPatch) -> None:
    _clear_groq_and_generic_keys(monkeypatch)
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-or-v1-env-key")
    override = UserAiConfigOverride(api_key="gsk_wrong_provider")

    config = get_ai_provider_config_with_override("openrouter", override)

    assert config.api_key == "sk-or-v1-env-key"


def test_openrouter_rejects_incompatible_user_override_without_env_key(monkeypatch: pytest.MonkeyPatch) -> None:
    _clear_groq_and_generic_keys(monkeypatch)
    override = UserAiConfigOverride(api_key="gsk_wrong_provider")

    with pytest.raises(RuntimeError, match="API key incompatível"):
        get_ai_provider_config_with_override("openrouter", override)
