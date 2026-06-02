from __future__ import annotations

import asyncio
import os
from unittest.mock import AsyncMock, MagicMock, patch

from coordinator.agent import (
    _extract_image_base64_from_messages,
    _extract_text_from_content,
    run_coordinator,
)
from coordinator.contracts import (
    CoordinatorAiConfig,
    CoordinatorAttachment,
    CoordinatorContext,
    CoordinatorRunRequest,
)
from plot.contracts import PlotRunResponse, PlotSpec
from web.contracts import WebSearchInput, WebSearchOutput
from weather.contracts import WeatherOutput


def _make_context(
    chat_id: str = "chat-1",
    user_id: str = "user-1",
    attachments: list[CoordinatorAttachment] | None = None,
) -> CoordinatorContext:
    return CoordinatorContext(
        chat_id=chat_id,
        user_id=user_id,
        attachments=attachments or [],
    )


def _make_request(
    tool: str,
    user_message: str = "test",
    ai_config: CoordinatorAiConfig | None = None,
    tool_params: dict | None = None,
    context: CoordinatorContext | None = None,
) -> CoordinatorRunRequest:
    return CoordinatorRunRequest(
        request_id="req-1",
        tool=tool,
        user_message=user_message,
        context=context or _make_context(),
        ai_config=ai_config,
        tool_params=tool_params,
    )


def _make_llm_mock(response_content: str):
    """Return a mock AsyncOpenAI client that returns the given JSON string."""
    mock_message = MagicMock()
    mock_message.content = response_content
    mock_choice = MagicMock()
    mock_choice.message = mock_message
    mock_completion = MagicMock()
    mock_completion.choices = [mock_choice]

    mock_client = AsyncMock()
    mock_client.chat.completions.create = AsyncMock(return_value=mock_completion)
    return mock_client


class TestGeneratePlot:
    def test_generate_plot_extracts_from_attachment(self):
        attachment = CoordinatorAttachment(
            id="att-1",
            name="data.csv",
            mime_type="text/csv",
            size_bytes=100,
            extracted_text="Date,Sales\n2024,100\n2025,200",
            processing_status="ready",
        )
        request = _make_request(
            tool="generate_plot",
            user_message="Create a bar chart of sales",
            ai_config=CoordinatorAiConfig(api_key="gsk_test_key"),
            context=_make_context(attachments=[attachment]),
        )

        llm_mock = _make_llm_mock('{"prompt": "Date,Sales\\n2024,100", "chart_intent": "bar chart"}')

        plot_response = PlotRunResponse(
            status="ready",
            message="ok",
            title="Sales Chart",
            png_base64="abc",
            mime_type="image/png",
            width=800,
            height=600,
            size_bytes=100,
            plot=PlotSpec(chartType="bar"),
        )

        with patch("coordinator.agent.AsyncOpenAI", return_value=llm_mock), \
             patch("coordinator.agent.run_plot_request", new_callable=AsyncMock, return_value=plot_response), \
             patch("coordinator.agent.create_plot_agent_composition", return_value=MagicMock()):
            result = asyncio.run(run_coordinator(request))

        assert result["status"] == "ready"
        assert result["title"] == "Sales Chart"


class TestWebSearch:
    def test_web_search_formats_query(self):
        request = _make_request(
            tool="web_search",
            user_message="Python async generators",
            ai_config=CoordinatorAiConfig(api_key="gsk_test_key"),
        )

        llm_mock = _make_llm_mock('{"query": "Python async generators"}')

        web_search_output = WebSearchOutput(
            success=True,
            message="ok",
            query="Python async generators",
            provider="tavily",
            results=[],
        )

        with patch("coordinator.agent.AsyncOpenAI", return_value=llm_mock), \
             patch("coordinator.agent.run_web_search", new_callable=AsyncMock, return_value=web_search_output) as mock_search:
            result = asyncio.run(run_coordinator(request))

        call_args = mock_search.call_args
        assert call_args.args[0] == WebSearchInput(query="Python async generators")
        assert result["success"] is True
        assert result["query"] == "Python async generators"


class TestToolParamsBypass:
    def test_tool_params_bypass_llm(self):
        request = _make_request(
            tool="get_weather",
            user_message="What is the weather?",
            ai_config=None,
            tool_params={"location": "São Paulo"},
        )

        weather_output = WeatherOutput(
            temperature=25.0,
            feelsLike=24.0,
            humidity=60.0,
            windSpeed=10.0,
            windGust=15.0,
            conditions="Clear sky",
            location="São Paulo",
        )

        with patch("coordinator.agent.AsyncOpenAI") as mock_openai_cls, \
             patch("coordinator.agent.run_weather_operation", new_callable=AsyncMock, return_value=weather_output) as mock_weather:
            result = asyncio.run(run_coordinator(request))

        # LLM should NOT have been called (tool_params bypasses it)
        mock_openai_cls.assert_not_called()
        mock_weather.assert_called_once_with("São Paulo")
        assert result["location"] == "São Paulo"
        assert result["temperature"] == 25.0


class TestAiConfigPropagatedToSpecialist:
    def test_ai_config_propagated_to_specialist(self):
        request = _make_request(
            tool="generate_plot",
            user_message="Create a chart",
            ai_config=CoordinatorAiConfig(api_key="gsk_custom_key"),
            context=_make_context(),
        )

        llm_mock = _make_llm_mock('{"prompt": "test data", "chart_intent": "bar chart"}')

        plot_response = PlotRunResponse(
            status="ready",
            message="ok",
            title="Chart",
            png_base64="abc",
            mime_type="image/png",
            width=800,
            height=600,
            size_bytes=100,
            plot=PlotSpec(chartType="bar"),
        )

        captured_override = {}

        def capture_composition(preferred_provider=None, override=None):
            captured_override["override"] = override
            return MagicMock()

        with patch("coordinator.agent.AsyncOpenAI", return_value=llm_mock), \
             patch("coordinator.agent.run_plot_request", new_callable=AsyncMock, return_value=plot_response), \
             patch("coordinator.agent.create_plot_agent_composition", side_effect=capture_composition):
            asyncio.run(run_coordinator(request))

        assert captured_override["override"] is not None
        assert captured_override["override"].api_key == "gsk_custom_key"


class TestExtractHelpers:
    def test_extract_text_from_content_string(self):
        assert _extract_text_from_content("hello") == "hello"

    def test_extract_text_from_content_list(self):
        content = [{"type": "text", "text": "world"}, {"type": "image_url", "image_url": {"url": "data:..."}}]
        assert _extract_text_from_content(content) == "world"

    def test_extract_text_from_content_list_no_text_part(self):
        content = [{"type": "image_url", "image_url": {"url": "data:..."}}]
        assert _extract_text_from_content(content) == ""

    def test_extract_image_base64_from_messages(self):
        from coordinator.contracts import AgentMessage

        msg = AgentMessage(
            role="user",
            content=[
                {"type": "text", "text": "analyze"},
                {"type": "image_url", "image_url": {"url": "data:image/png;base64,abc123"}},
            ],
        )
        result = _extract_image_base64_from_messages([msg])
        assert result == "abc123"

    def test_extract_image_base64_no_image(self):
        from coordinator.contracts import AgentMessage

        msg = AgentMessage(role="user", content="plain text")
        assert _extract_image_base64_from_messages([msg]) == ""


class TestImageSearchCamelCaseKey:
    def test_image_search_uses_camelcase_attachment_id(self):
        attachment = CoordinatorAttachment(
            id="att-img-1",
            name="photo.png",
            mime_type="image/png",
            size_bytes=200,
            extracted_text=None,
            processing_status="ready",
        )
        request = _make_request(
            tool="image_search",
            user_message="What is in this image?",
            tool_params={"targetAttachmentId": "att-img-1", "userQuestion": "What is in this image?"},
            context=_make_context(attachments=[attachment]),
        )

        mock_result = MagicMock()
        mock_result.model_dump.return_value = {"success": True, "message": "found"}

        captured = {}

        async def _fake_image_search(question, hints, target, preferred_provider=None, override=None):
            captured["attachment_id"] = target.attachmentId
            return mock_result

        with patch("coordinator.agent.run_image_search_agent", side_effect=_fake_image_search):
            result = asyncio.run(run_coordinator(request))

        assert captured["attachment_id"] == "att-img-1"


class TestGeneratePlotUserRequestKey:
    def test_generate_plot_uses_user_request_key(self):
        request = _make_request(
            tool="generate_plot",
            user_message="make a chart",
            tool_params={"userRequest": "bar chart of sales", "targetAttachmentId": None},
            context=_make_context(),
        )

        plot_response = PlotRunResponse(
            status="ready",
            message="ok",
            title="Chart",
            png_base64="abc",
            mime_type="image/png",
            width=800,
            height=600,
            size_bytes=100,
            plot=PlotSpec(chartType="bar"),
        )

        captured_prompt = {}

        async def _fake_run_plot(plot_request, composition):
            captured_prompt["prompt"] = plot_request.prompt
            return plot_response

        with patch("coordinator.agent.run_plot_request", side_effect=_fake_run_plot), \
             patch("coordinator.agent.create_plot_agent_composition", return_value=MagicMock()):
            result = asyncio.run(run_coordinator(request))

        assert result["status"] == "ready"
        assert "bar chart of sales" in captured_prompt["prompt"]


class TestAnalyzePlot:
    def test_analyze_plot_returns_error_when_no_base64(self):
        request = _make_request(
            tool="analyze_plot",
            user_message="o que é isso?",
            tool_params={"user_question": "o que é isso?"},
        )

        result = asyncio.run(run_coordinator(request))

        assert result.get("success") is False
        assert "imagem" in result.get("message", "").lower()

    def test_analyze_plot_calls_specialist_with_target(self):
        from plot_analysis.contracts import PlotAnalysisOutput

        attachment = CoordinatorAttachment(
            id="att-plot-1",
            name="chart.png",
            mime_type="image/png",
            size_bytes=500,
            extracted_text=None,
            processing_status="ready",
        )
        request = _make_request(
            tool="analyze_plot",
            user_message="o que mostra?",
            tool_params={
                "base64Content": "abc123",
                "user_question": "o que mostra?",
                "mimeType": "image/png",
                "originalName": "chart.png",
            },
            context=_make_context(attachments=[attachment]),
        )

        mock_output = PlotAnalysisOutput(success=True, message="ok", confidence="high")

        with patch("plot_analysis.service.run_plot_analysis_agent", new_callable=AsyncMock) as mock_specialist:
            mock_specialist.return_value = mock_output
            result = asyncio.run(run_coordinator(request))

        mock_specialist.assert_called_once()
        assert result.get("success") is True

    def test_analyze_plot_multi_image_passes_two_targets(self):
        """Coordinator com images=[img1, img2] chama run_plot_analysis_agent com targets de len 2."""
        from plot_analysis.contracts import PlotAnalysisOutput

        images = [
            {"base64Content": "aaa=", "mimeType": "image/png", "originalName": "chart1.png"},
            {"base64Content": "bbb=", "mimeType": "image/png", "originalName": "chart2.png"},
        ]
        request = _make_request(
            tool="analyze_plot",
            user_message="compare esses gráficos",
            tool_params={"images": images, "user_question": "compare"},
        )

        mock_output = PlotAnalysisOutput(
            success=True, message="ok", chart_type="comparison", confidence="high"
        )

        with patch("plot_analysis.service.run_plot_analysis_agent", new_callable=AsyncMock) as mock_svc:
            mock_svc.return_value = mock_output
            result = asyncio.run(run_coordinator(request))

        call_kwargs = mock_svc.call_args
        targets_arg = call_kwargs.kwargs.get("targets") or call_kwargs.args[1]
        assert len(targets_arg) == 2
        assert targets_arg[0].base64_content == "aaa="
        assert targets_arg[1].base64_content == "bbb="
        assert result.get("success") is True

    def test_analyze_plot_backward_compat_single_base64content(self):
        """tool_input com base64Content singular (sem images) ainda funciona."""
        from plot_analysis.contracts import PlotAnalysisOutput

        request = _make_request(
            tool="analyze_plot",
            user_message="o que mostra?",
            tool_params={
                "base64Content": "xyz=",
                "mimeType": "image/png",
                "originalName": "chart.png",
                "user_question": "o que mostra?",
            },
        )

        mock_output = PlotAnalysisOutput(success=True, message="ok", confidence="high")

        with patch("plot_analysis.service.run_plot_analysis_agent", new_callable=AsyncMock) as mock_svc:
            mock_svc.return_value = mock_output
            asyncio.run(run_coordinator(request))

        call_kwargs = mock_svc.call_args
        targets_arg = call_kwargs.kwargs.get("targets") or call_kwargs.args[1]
        assert len(targets_arg) == 1
        assert targets_arg[0].base64_content == "xyz="


class TestCreatePlan:
    def test_create_plan_routes_to_planning_agent_and_returns_steps(self):
        from planning.contracts import PlanStep, PlanningRunResponse

        request = _make_request(
            tool="create_plan",
            user_message="Planeje uma viagem de 3 dias para São Paulo",
            ai_config=CoordinatorAiConfig(api_key="gsk_test_key"),
        )

        mock_response = PlanningRunResponse(
            success=True,
            steps=[
                PlanStep(id="s1", title="Reservar voo", description="Pesquise passagens"),
                PlanStep(id="s2", title="Hotéis", description="Reserve hospedagem"),
                PlanStep(id="s3", title="Roteiro", description="Monte o itinerário"),
            ],
        )

        with patch("planning.service.run_planning_agent", new_callable=AsyncMock, return_value=mock_response):
            result = asyncio.run(run_coordinator(request))

        assert result["success"] is True
        assert len(result["steps"]) == 3
        assert result["steps"][0]["title"] == "Reservar voo"

    def test_create_plan_passes_user_message_and_locale(self):
        from planning.contracts import PlanStep, PlanningRunResponse

        request = _make_request(
            tool="create_plan",
            user_message="Plan a 3-day trip to Paris",
            ai_config=CoordinatorAiConfig(api_key="gsk_test_key"),
            context=CoordinatorContext(chat_id="c1", user_id="u1", locale="en-US"),
        )

        mock_response = PlanningRunResponse(
            success=True,
            steps=[PlanStep(id="s1", title="Book flight", description="Find flights")],
        )

        with patch("planning.service.run_planning_agent", new_callable=AsyncMock) as mock_agent:
            mock_agent.return_value = mock_response
            asyncio.run(run_coordinator(request))

        mock_agent.assert_called_once()
        call_args = mock_agent.call_args[0]
        assert call_args[0] == "Plan a 3-day trip to Paris"
        assert call_args[1] == "en-US"

    def test_create_plan_returns_failure_when_agent_fails(self):
        from planning.contracts import PlanningRunResponse

        request = _make_request(
            tool="create_plan",
            user_message="Plan something",
            ai_config=CoordinatorAiConfig(api_key="gsk_test_key"),
        )

        mock_response = PlanningRunResponse(success=False, message="LLM timeout")

        with patch("planning.service.run_planning_agent", new_callable=AsyncMock, return_value=mock_response):
            result = asyncio.run(run_coordinator(request))

        assert result["success"] is False


class TestAnalyzePdf:
    def test_analyze_pdf_returns_error_when_no_pdf_attachment(self):
        """Coordinator returns error when no PDF attachment is present."""
        context = _make_context(
            attachments=[
                CoordinatorAttachment(
                    id="att-1",
                    name="data.csv",
                    mime_type="text/csv",
                    size_bytes=100,
                    extracted_text="col1,col2",
                    processing_status="ready",
                )
            ]
        )
        request = _make_request(
            tool="analyze_pdf",
            user_message="O que diz este PDF?",
            context=context,
        )

        result = asyncio.run(run_coordinator(request))
        assert result["success"] is False
        assert "PDF" in result["message"] or "texto" in result["message"].lower()

    def test_analyze_pdf_returns_error_when_pdf_has_no_extracted_text(self):
        """Coordinator returns error when PDF attachment has no extracted text."""
        context = _make_context(
            attachments=[
                CoordinatorAttachment(
                    id="att-2",
                    name="scanned.pdf",
                    mime_type="application/pdf",
                    size_bytes=500,
                    extracted_text=None,
                    processing_status="ready",
                )
            ]
        )
        request = _make_request(
            tool="analyze_pdf",
            user_message="Resuma este documento.",
            context=context,
        )

        result = asyncio.run(run_coordinator(request))
        assert result["success"] is False
        assert "PDF" in result["message"] or "texto" in result["message"].lower()


class TestNoConfigNoToolParams:
    def test_no_config_no_tool_params_returns_error_for_web_search(self):
        # Ensure no env vars are set for AI providers
        env_vars_to_clear = [
            "AI_API_KEY", "GROQ_API_KEY", "OPENROUTER_API_KEY", "OLLAMA_API_KEY",
        ]
        cleaned_env = {k: v for k, v in os.environ.items() if k not in env_vars_to_clear}

        request = _make_request(
            tool="web_search",
            user_message="search for something",
            ai_config=None,
            tool_params=None,
        )

        with patch.dict(os.environ, cleaned_env, clear=True):
            result = asyncio.run(run_coordinator(request))

        # Should return error because web_search needs LLM but no config available
        assert result.get("success") is False or "error" in result
