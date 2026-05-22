from __future__ import annotations

import json
import os
from dataclasses import dataclass
from pathlib import Path

_PROVIDERS: dict = json.loads((Path(__file__).parent / "providers.json").read_text())


class AiProviderConfig:
    def __init__(
        self,
        provider: str,
        api_key: str,
        base_url: str,
        model: str,
        default_headers: dict[str, str] | None = None,
        classify_model: str | None = None,
    ) -> None:
        self.provider = provider
        self.api_key = api_key
        self.base_url = base_url
        self.model = model
        self.default_headers: dict[str, str] = default_headers or {}
        self.classify_model: str = classify_model or model


def read_ai_provider(value: str | None) -> str:
    normalized = (value or "").strip().lower()
    if not normalized:
        return "groq"
    if normalized in _PROVIDERS:
        return normalized
    valid = ", ".join(f'"{p}"' for p in _PROVIDERS)
    raise ValueError(f"AI_PROVIDER deve ser {valid}, recebeu: {value!r}")


def _read_nonempty_env(name: str) -> str | None:
    value = os.environ.get(name)
    if value is None:
        return None
    normalized = value.strip()
    return normalized or None


def _is_api_key_compatible(provider: str, api_key: str) -> bool:
    prefix = _PROVIDERS.get(provider, {}).get("apiKeyPrefix")
    if prefix is None:
        return True
    return api_key.startswith(prefix)


def get_ai_provider_config(preferred_provider: str | None = None) -> AiProviderConfig:
    provider = preferred_provider or read_ai_provider(os.environ.get("AI_PROVIDER"))
    p = _PROVIDERS[provider]
    default_base_url: str = p["defaultBaseUrl"]
    default_model: str = p["defaultModel"]
    default_classify_model: str = p.get("classifyModel", default_model)

    if provider == "openrouter":
        api_key = _read_nonempty_env("OPENROUTER_API_KEY") or _read_nonempty_env("AI_API_KEY")
        if not api_key:
            raise RuntimeError("OPENROUTER_API_KEY ou AI_API_KEY nao configurada.")
        headers: dict[str, str] = {}
        if site_url := os.environ.get("OPENROUTER_SITE_URL"):
            headers["HTTP-Referer"] = site_url
        if app_name := os.environ.get("OPENROUTER_APP_NAME"):
            headers["X-Title"] = app_name
        return AiProviderConfig(
            provider="openrouter",
            api_key=api_key,
            base_url=os.environ.get("OPENROUTER_BASE_URL") or os.environ.get("AI_BASE_URL") or default_base_url,
            model=os.environ.get("OPENROUTER_MODEL") or os.environ.get("AI_MODEL") or default_model,
            default_headers=headers,
            classify_model=default_classify_model,
        )

    if provider == "ollama":
        api_key = _read_nonempty_env("OLLAMA_API_KEY") or _read_nonempty_env("AI_API_KEY") or "ollama"
        return AiProviderConfig(
            provider="ollama",
            api_key=api_key,
            base_url=os.environ.get("OLLAMA_BASE_URL") or os.environ.get("AI_BASE_URL") or default_base_url,
            model=os.environ.get("OLLAMA_MODEL") or os.environ.get("AI_MODEL") or default_model,
            classify_model=default_classify_model,
        )

    # default: groq
    api_key = _read_nonempty_env("GROQ_API_KEY") or _read_nonempty_env("AI_API_KEY")
    if not api_key:
        raise RuntimeError("GROQ_API_KEY ou AI_API_KEY nao configurada.")
    return AiProviderConfig(
        provider="groq",
        api_key=api_key,
        base_url=os.environ.get("GROQ_BASE_URL") or os.environ.get("AI_BASE_URL") or default_base_url,
        model=os.environ.get("GROQ_MODEL") or os.environ.get("AI_MODEL") or default_model,
        classify_model=default_classify_model,
    )


def try_get_ai_provider_config(preferred_provider: str | None = None) -> AiProviderConfig | None:
    """Returns config if an API key is available, None otherwise."""
    try:
        return get_ai_provider_config(preferred_provider)
    except RuntimeError:
        return None


@dataclass(slots=True)
class UserAiConfigOverride:
    api_key: str | None = None
    model: str | None = None
    base_url: str | None = None


def get_ai_provider_config_with_override(
    preferred_provider: str | None,
    override: UserAiConfigOverride | None,
) -> AiProviderConfig:
    provider = preferred_provider or read_ai_provider(os.environ.get("AI_PROVIDER"))
    try:
        config = get_ai_provider_config(provider)
    except RuntimeError:
        if override is None or override.api_key is None:
            raise
        if not _is_api_key_compatible(provider, override.api_key):
            raise RuntimeError(f"API key incompatível com o provedor {provider}.")
        p = _PROVIDERS[provider]
        config = AiProviderConfig(
            provider=provider,
            api_key=override.api_key,
            base_url=os.environ.get("AI_BASE_URL") or p["defaultBaseUrl"],
            model=os.environ.get("AI_MODEL") or p["defaultModel"],
        )

    if override is None:
        return config

    if override.api_key is not None and _is_api_key_compatible(provider, override.api_key):
        config.api_key = override.api_key
    if override.model is not None:
        config.model = override.model
    if override.base_url is not None:
        config.base_url = override.base_url
    return config


def try_get_ai_provider_config_with_override(
    preferred_provider: str | None,
    override: UserAiConfigOverride | None,
) -> AiProviderConfig | None:
    try:
        return get_ai_provider_config_with_override(preferred_provider, override)
    except RuntimeError:
        return None
