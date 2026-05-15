from __future__ import annotations

import os

DEFAULT_GROQ_BASE_URL = "https://api.groq.com/openai/v1"
DEFAULT_GROQ_MODEL = "meta-llama/llama-4-scout-17b-16e-instruct"
DEFAULT_OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"
DEFAULT_OPENROUTER_MODEL = "qwen/qwen3.5-9b"
DEFAULT_OLLAMA_BASE_URL = "http://127.0.0.1:11434/v1"
DEFAULT_OLLAMA_MODEL = "llama3.2"


class AiProviderConfig:
    def __init__(
        self,
        provider: str,
        api_key: str,
        base_url: str,
        model: str,
        default_headers: dict[str, str] | None = None,
    ) -> None:
        self.provider = provider
        self.api_key = api_key
        self.base_url = base_url
        self.model = model
        self.default_headers: dict[str, str] = default_headers or {}


def read_ai_provider(value: str | None) -> str:
    normalized = (value or "").strip().lower()
    if not normalized:
        return "groq"
    if normalized in {"groq", "openrouter", "ollama"}:
        return normalized
    raise ValueError(f'AI_PROVIDER deve ser "groq", "openrouter" ou "ollama", recebeu: {value!r}')


def get_ai_provider_config(preferred_provider: str | None = None) -> AiProviderConfig:
    provider = preferred_provider or read_ai_provider(os.environ.get("AI_PROVIDER"))

    if provider == "openrouter":
        api_key = os.environ.get("OPENROUTER_API_KEY") or os.environ.get("AI_API_KEY")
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
            base_url=os.environ.get("OPENROUTER_BASE_URL") or os.environ.get("AI_BASE_URL") or DEFAULT_OPENROUTER_BASE_URL,
            model=os.environ.get("OPENROUTER_MODEL") or os.environ.get("AI_MODEL") or DEFAULT_OPENROUTER_MODEL,
            default_headers=headers,
        )

    if provider == "ollama":
        api_key = os.environ.get("OLLAMA_API_KEY") or os.environ.get("AI_API_KEY") or "ollama"
        return AiProviderConfig(
            provider="ollama",
            api_key=api_key,
            base_url=os.environ.get("OLLAMA_BASE_URL") or os.environ.get("AI_BASE_URL") or DEFAULT_OLLAMA_BASE_URL,
            model=os.environ.get("OLLAMA_MODEL") or os.environ.get("AI_MODEL") or DEFAULT_OLLAMA_MODEL,
        )

    # default: groq
    api_key = os.environ.get("GROQ_API_KEY") or os.environ.get("AI_API_KEY")
    if not api_key:
        raise RuntimeError("GROQ_API_KEY ou AI_API_KEY nao configurada.")
    return AiProviderConfig(
        provider="groq",
        api_key=api_key,
        base_url=os.environ.get("GROQ_BASE_URL") or os.environ.get("AI_BASE_URL") or DEFAULT_GROQ_BASE_URL,
        model=os.environ.get("GROQ_MODEL") or os.environ.get("AI_MODEL") or DEFAULT_GROQ_MODEL,
    )


def try_get_ai_provider_config(preferred_provider: str | None = None) -> AiProviderConfig | None:
    """Returns config if an API key is available, None otherwise."""
    try:
        return get_ai_provider_config(preferred_provider)
    except RuntimeError:
        return None
