from __future__ import annotations

import json

from shared.utils import sanitize_model_json


def test_sanitize_strips_json_code_fence() -> None:
    raw = "```json\n{\"a\":1}\n```"
    result = sanitize_model_json(raw)
    assert result == '{"a":1}'


def test_sanitize_strips_bare_code_fence() -> None:
    raw = "```\n{\"a\":1}\n```"
    result = sanitize_model_json(raw)
    assert result == '{"a":1}'


def test_sanitize_extracts_embedded_json() -> None:
    raw = 'aqui está o resultado: {"a":1} fim'
    result = sanitize_model_json(raw)
    parsed = json.loads(result)
    assert parsed == {"a": 1}


def test_sanitize_returns_plain_json_unchanged() -> None:
    raw = '{"a":1}'
    result = sanitize_model_json(raw)
    assert result == '{"a":1}'
