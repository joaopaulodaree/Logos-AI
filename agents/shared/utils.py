from __future__ import annotations
import re


def sanitize_model_json(raw: str) -> str:
    """Remove code fences e extrai o primeiro objeto JSON válido da string."""
    trimmed = raw.strip()
    if trimmed.startswith("```"):
        m = re.match(r"^```(?:json)?\s*([\s\S]*?)\s*```$", trimmed, re.IGNORECASE)
        if m:
            return m.group(1).strip()
    m = re.search(r"\{[\s\S]*\}", trimmed)
    if m:
        return m.group(0)
    return trimmed
