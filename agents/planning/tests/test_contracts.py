import pytest

from planning.contracts import PlanStep, PlanningRunRequest, PlanningRunResponse


class TestPlanStep:
    def test_step_serializes_with_expected_fields(self):
        step = PlanStep(id="s1", title="Reservar voo", description="Pesquise e reserve passagens")
        dumped = step.model_dump(by_alias=True)
        assert dumped["id"] == "s1"
        assert dumped["title"] == "Reservar voo"
        assert dumped["description"] == "Pesquise e reserve passagens"


class TestPlanningRunRequest:
    def test_accepts_camel_case_user_message(self):
        req = PlanningRunRequest.model_validate({"userMessage": "Planeje uma viagem", "locale": "pt-BR"})
        assert req.user_message == "Planeje uma viagem"
        assert req.locale == "pt-BR"

    def test_locale_defaults_to_pt_br(self):
        req = PlanningRunRequest.model_validate({"userMessage": "Plan a trip"})
        assert req.locale == "pt-BR"

    def test_accepts_ai_provider(self):
        req = PlanningRunRequest.model_validate({"userMessage": "x", "aiProvider": "groq"})
        assert req.ai_provider == "groq"

    def test_ai_provider_defaults_to_none(self):
        req = PlanningRunRequest.model_validate({"userMessage": "x"})
        assert req.ai_provider is None


class TestPlanningRunResponse:
    def test_success_response_with_steps(self):
        step = PlanStep(id="s1", title="T", description="D")
        resp = PlanningRunResponse(success=True, steps=[step])
        assert resp.success is True
        assert len(resp.steps) == 1

    def test_failure_response_has_empty_steps(self):
        resp = PlanningRunResponse(success=False, message="LLM error")
        assert resp.success is False
        assert resp.steps == []
        assert resp.message == "LLM error"

    def test_serializes_by_alias(self):
        step = PlanStep(id="s1", title="T", description="D")
        resp = PlanningRunResponse(success=True, steps=[step])
        dumped = resp.model_dump(by_alias=True)
        assert "success" in dumped
        assert "steps" in dumped
