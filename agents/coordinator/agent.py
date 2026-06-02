from __future__ import annotations

import json
import re

from openai import AsyncOpenAI

from coordinator.contracts import CoordinatorRunRequest
from shared.ai_provider_config import AiProviderConfig, UserAiConfigOverride, try_get_ai_provider_config_with_override
from plot.contracts import PlotRunRequest, PlotLimits, PlotAttachmentContext, AgentMessage
from web.contracts import WebSearchInput, WebExtractInput
from image_search.contracts import ImageSearchTarget
from plot.agent import run_plot_request, create_plot_agent_composition
from web.service import run_web_search, run_web_extract
from image_search.service import run_image_search_agent
from weather.service import run_weather_operation
from browser.service import run_browser_operation


def _strip_code_fences(text: str) -> str:
    return re.sub(r"```[a-zA-Z]*\n?", "", text).strip()


def _get_llm_system_prompt() -> str:
    return "Extract tool parameters from the user message as JSON. Respond with ONLY a JSON object."


def _get_tool_user_prompt(tool: str, request: CoordinatorRunRequest) -> str:
    user_message = request.user_message
    attachments_context = ""
    if request.context.attachments:
        lines = []
        for att in request.context.attachments:
            text_preview = (att.extracted_text or "")[:500]
            lines.append(
                f"Attachment id={att.id} name={att.name} mimeType={att.mime_type}: {text_preview}"
            )
        attachments_context = "\nAttachments:\n" + "\n".join(lines)

    messages_context = ""
    if request.context.messages:
        lines = []
        for msg in request.context.messages[-5:]:
            lines.append(f"{msg.role}: {msg.content[:200]}")
        messages_context = "\nConversation context:\n" + "\n".join(lines)

    if tool == "generate_plot":
        return (
            'Extract tabular data from attachments and messages. '
            'Return: {"prompt": "<intent> + tabular data in markdown table format", '
            '"chart_intent": "<description of chart type and axes>"}\n'
            f"User message: {user_message}"
            f"{attachments_context}"
            f"{messages_context}"
        )
    elif tool == "web_search":
        return (
            'Return: {"query": "<optimized search query from user message>"}\n'
            f"User message: {user_message}"
        )
    elif tool == "web_extract":
        return (
            'Return: {"url": "<URL extracted from user message>"}\n'
            f"User message: {user_message}"
        )
    elif tool == "image_search":
        attachment_ids = [att.id for att in request.context.attachments]
        return (
            'Return: {"user_question": "<question about the image>", '
            '"target_attachment_id": "<attachment id>"}\n'
            f"Available attachment ids: {attachment_ids}\n"
            f"User message: {user_message}"
        )
    elif tool == "get_weather":
        return (
            'Return: {"location": "<location name>"}\n'
            f"User message: {user_message}"
        )
    elif tool == "open_browser":
        return (
            'Return: {"url": "<URL>"}\n'
            f"User message: {user_message}"
        )
    elif tool == "analyze_plot":
        image_count = sum(
            1 for att in request.context.attachments
            if att.mime_type.startswith("image/")
        )
        return (
            f'Return: {{"user_question": "<question about the {image_count or 1} chart(s)>"}}\n'
            f"User message: {user_message}"
        )
    elif tool == "analyze_stock_chart":
        return (
            'Return: {"user_question": "<question about the stock market chart>"}\n'
            f"User message: {user_message}"
        )
    elif tool == "analyze_pdf":
        return (
            'Return: {"user_question": "<question about the PDF document>"}\n'
            f"User message: {user_message}"
        )
    else:
        return f"User message: {user_message}"


async def _build_tool_input_with_llm(
    request: CoordinatorRunRequest,
    config: AiProviderConfig,
) -> dict:
    client = AsyncOpenAI(
        api_key=config.api_key,
        base_url=config.base_url,
        default_headers=config.default_headers or {},
    )

    user_prompt = _get_tool_user_prompt(request.tool, request)

    completion = await client.chat.completions.create(
        model=config.model,
        temperature=0,
        messages=[
            {"role": "system", "content": _get_llm_system_prompt()},
            {"role": "user", "content": user_prompt},
        ],
    )

    raw_content = (completion.choices[0].message.content or "").strip()
    cleaned = _strip_code_fences(raw_content)
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError as exc:
        return {"error": f"Invalid JSON from LLM: {exc}. Raw: {cleaned[:100]}"}


def _build_tool_input_deterministic(request: CoordinatorRunRequest) -> dict:
    tool = request.tool
    user_message = request.user_message

    if tool == "get_weather":
        return {"location": user_message}

    if tool == "create_plan":
        return {}  # user_message is passed directly to the planning agent

    if tool in ("open_browser", "web_extract"):
        url_match = re.search(r"https?://[^\s]+", user_message)
        if url_match:
            return {"url": url_match.group(0)}
        return {"error": f"No URL found in message"}

    # generate_plot, web_search, image_search require LLM
    return {"error": "LLM required for this tool but no AI provider configured"}


def _extract_text_from_content(content: str | list) -> str:
    """Extrai texto de content string ou lista de partes OpenAI."""
    if isinstance(content, str):
        return content
    for part in content:
        if isinstance(part, dict) and part.get("type") == "text":
            return part.get("text", "")
    return ""


def _extract_image_base64_from_messages(messages: list) -> str:
    """Percorre mensagens em ordem reversa e retorna o primeiro base64 de image_url encontrado."""
    for msg in reversed(messages):
        content = msg.content if hasattr(msg, "content") else ""
        if not isinstance(content, list):
            continue
        for part in content:
            if isinstance(part, dict) and part.get("type") == "image_url":
                url = part.get("image_url", {}).get("url", "")
                if url.startswith("data:") and ";base64," in url:
                    return url.split(";base64,", 1)[1]
    return ""


async def run_coordinator(request: CoordinatorRunRequest) -> dict:
    """Route request to correct specialist. Returns serializable dict."""
    try:
        # Step 1 — resolve config
        override = (
            UserAiConfigOverride(
                api_key=request.ai_config.api_key,
                model=request.ai_config.model,
                base_url=request.ai_config.base_url,
            )
            if request.ai_config
            else None
        )
        config = try_get_ai_provider_config_with_override(request.ai_provider, override)

        # Step 2 — get tool input dict
        tool = request.tool
        if request.tool_params is not None:
            tool_input = request.tool_params
        elif tool == "create_plan":
            tool_input = {}  # user_message is passed directly to the planning agent
        elif config is not None:
            tool_input = await _build_tool_input_with_llm(request, config)
        else:
            tool_input = _build_tool_input_deterministic(request)

        # Step 3 — route to specialist
        print(f"[COORDINATOR] tool={tool} tool_input={json.dumps(tool_input)[:500]}", flush=True)

        if tool == "generate_plot":
            user_request = tool_input.get("userRequest") or tool_input.get("prompt") or ""
            enriched_text = ""
            for msg in reversed(request.context.messages):
                if msg.role == "user":
                    enriched_text = _extract_text_from_content(msg.content)
                    break
            plot_prompt = user_request + ("\n\n" + enriched_text if enriched_text else "") or request.user_message
            print(f"[COORDINATOR][PLOT] plot_prompt={plot_prompt[:500]!r}", flush=True)
            plot_request = PlotRunRequest(
                request_id=request.request_id,
                chat_id=request.context.chat_id,
                user_id=request.context.user_id,
                ai_provider=request.ai_provider,
                locale=request.context.locale,
                prompt=plot_prompt,
                conversation_context=[
                    AgentMessage(role=m.role, content=m.content)
                    for m in request.context.messages
                ],
                attachments=[
                    PlotAttachmentContext(
                        id=a.id,
                        name=a.name,
                        mimeType=a.mime_type,
                        sizeBytes=a.size_bytes,
                        extractedText=a.extracted_text,
                        processingStatus=a.processing_status,
                        processingError=a.processing_error,
                    )
                    for a in request.context.attachments
                ],
                limits=PlotLimits(maxInputBytes=512_000, maxRows=1_000, maxPngBytes=2_000_000),
            )
            composition = create_plot_agent_composition(
                preferred_provider=request.ai_provider,
                override=override,
            )
            result = await run_plot_request(plot_request, composition)
            return result.model_dump(by_alias=True, exclude_none=True)

        elif tool == "web_search":
            if tool_input.get("error"):
                return {
                    "success": False,
                    "message": tool_input["error"],
                    "query": "",
                    "results": [],
                }
            from web.service import WebToolConfig, get_web_tool_config
            base_config = get_web_tool_config()
            web_config = WebToolConfig(
                search_provider="tavily",
                brave_search_api_key=None,
                tavily_api_key=request.context.tavily_api_key or base_config.tavily_api_key,
                fetch_timeout_ms=base_config.fetch_timeout_ms,
                extract_max_chars=base_config.extract_max_chars,
                extract_max_bytes=base_config.extract_max_bytes,
                user_agent=base_config.user_agent,
            )
            result = await run_web_search(WebSearchInput(query=tool_input["query"]), web_config)
            return result.model_dump(by_alias=True, exclude_none=True)

        elif tool == "web_extract":
            if tool_input.get("error"):
                return {"success": False, "message": tool_input["error"]}
            result = await run_web_extract(WebExtractInput(url=tool_input["url"]))
            return result.model_dump(by_alias=True, exclude_none=True)

        elif tool == "image_search":
            if tool_input.get("error"):
                return {"success": False, "message": tool_input["error"]}

            # Find attachment by target_attachment_id; fall back to sole attachment
            target_id = tool_input.get("targetAttachmentId") or tool_input.get("target_attachment_id")
            att = None
            if target_id:
                for a in request.context.attachments:
                    if a.id == target_id:
                        att = a
                        break
                if att is None:
                    return {"success": False, "message": f"Attachment {target_id} not found"}
            elif len(request.context.attachments) == 1:
                att = request.context.attachments[0]

            if att is None:
                return {"success": False, "message": "No target attachment found"}

            base64_content = _extract_image_base64_from_messages(request.context.messages)
            target = ImageSearchTarget(
                attachmentId=att.id,
                originalName=att.name,
                mimeType=att.mime_type,
                messageId=None,
                base64Content=base64_content,
            )
            result = await run_image_search_agent(
                tool_input.get("user_question", request.user_message),
                hints=None,
                target=target,
                preferred_provider=request.ai_provider,
                override=override,
            )
            return result.model_dump(by_alias=True, exclude_none=True)

        elif tool == "get_weather":
            if tool_input.get("error"):
                return {"success": False, "message": tool_input["error"]}
            result = await run_weather_operation(tool_input["location"])
            return result.model_dump(by_alias=True, exclude_none=True)

        elif tool == "open_browser":
            if tool_input.get("error"):
                return {"success": False, "message": tool_input["error"]}
            result = await run_browser_operation(tool_input["url"])
            return result.model_dump(by_alias=True, exclude_none=True)

        elif tool == "analyze_plot":
            from plot_analysis.contracts import PlotAnalysisTarget
            from plot_analysis.service import run_plot_analysis_agent

            # CC-12: ler lista de imagens; fallback para base64Content singular (backward compat)
            images = tool_input.get("images") or []
            if not images:
                b64 = tool_input.get("base64Content", "")
                if b64:
                    images = [{
                        "base64Content": b64,
                        "mimeType": tool_input.get("mimeType", "image/png"),
                        "originalName": tool_input.get("originalName", "chart.png"),
                    }]

            targets = [
                PlotAnalysisTarget(
                    attachment_id=f"img-{i}",
                    original_name=img.get("originalName", f"chart-{i}.png"),
                    mime_type=img.get("mimeType", "image/png"),
                    message_id=None,
                    base64_content=img.get("base64Content", ""),
                )
                for i, img in enumerate(images)
                if img.get("base64Content")
            ]

            if not targets:
                return {
                    "success": False,
                    "message": "Nenhuma imagem de gráfico encontrada. Por favor envie uma imagem de gráfico.",
                }

            print(
                f"[COORDINATOR][ANALYZE_PLOT] targets={len(targets)} provider={request.ai_provider!r}",
                flush=True,
            )
            user_q = tool_input.get("user_question") or request.user_message
            result = await run_plot_analysis_agent(
                user_q,
                targets=targets,
                preferred_provider=request.ai_provider,
                override=override,
            )
            print(
                f"[COORDINATOR][ANALYZE_PLOT] result success={result.success} msg={result.message!r}",
                flush=True,
            )
            return result.model_dump(by_alias=True, exclude_none=True)

        elif tool == "analyze_stock_chart":
            from stock_chart_analysis.contracts import StockChartTarget
            from stock_chart_analysis.service import run_stock_chart_analysis_agent

            base64_content = tool_input.get("base64Content", "")
            print(
                f"[COORDINATOR][ANALYZE_STOCK_CHART] base64_len={len(base64_content)} "
                f"mime={tool_input.get('mimeType')!r} name={tool_input.get('originalName')!r} "
                f"provider={request.ai_provider!r}",
                flush=True,
            )
            if not base64_content:
                return {
                    "success": False,
                    "message": "Nenhuma imagem de gráfico encontrada. Por favor envie uma imagem do gráfico de mercado.",
                }
            att = next(iter(request.context.attachments), None)
            target = StockChartTarget(
                attachment_id=att.id if att else "unknown",
                original_name=tool_input.get("originalName") or (att.name if att else "chart.png"),
                mime_type=tool_input.get("mimeType") or (att.mime_type if att else "image/png"),
                message_id=None,
                base64_content=base64_content,
            )
            user_q = tool_input.get("user_question") or request.user_message
            result = await run_stock_chart_analysis_agent(
                user_q,
                target=target,
                preferred_provider=request.ai_provider,
                override=override,
            )
            print(
                f"[COORDINATOR][ANALYZE_STOCK_CHART] result success={result.success} msg={result.message!r}",
                flush=True,
            )
            return result.model_dump(by_alias=True, exclude_none=True)

        elif tool == "analyze_spreadsheet":
            from spreadsheet_analysis.contracts import SpreadsheetAnalysisTarget
            from spreadsheet_analysis.service import run_spreadsheet_analysis_agent

            target_data = tool_input.get("target", {})
            target = SpreadsheetAnalysisTarget(**target_data)
            result = await run_spreadsheet_analysis_agent(
                user_question=tool_input.get("userQuestion", ""),
                target=target,
                preferred_provider=request.ai_provider,
                override=override,
            )
            return result.model_dump(by_alias=True)

        elif tool in (
            "search_metabase", "list_databases", "list_dashboards",
            "list_cards", "get_dashboard", "get_card", "preview_metabase_query",
        ):
            from metabase.service import (
                run_metabase_search, run_list_dashboards, run_get_dashboard,
                run_list_cards, run_get_card, run_list_databases, run_preview_query,
            )
            from metabase.contracts import MetabaseConfig

            mb_cfg = request.context.metabase_config
            mb_config = (
                MetabaseConfig.model_validate(mb_cfg.model_dump(by_alias=True))
                if mb_cfg else MetabaseConfig()
            )

            if tool == "search_metabase":
                result = await run_metabase_search(tool_input.get("query", ""), mb_config)
            elif tool == "list_dashboards":
                result = await run_list_dashboards(mb_config)
            elif tool == "list_cards":
                result = await run_list_cards(mb_config)
            elif tool == "list_databases":
                result = await run_list_databases(mb_config)
            elif tool == "get_dashboard":
                result = await run_get_dashboard(
                    int(tool_input.get("dashboardId", 0)),
                    tool_input.get("filters"),
                    mb_config,
                )
            elif tool == "get_card":
                result = await run_get_card(int(tool_input.get("cardId", 0)), mb_config)
            elif tool == "preview_metabase_query":
                result = await run_preview_query(
                    int(tool_input.get("databaseId", 0)),
                    tool_input.get("sql", ""),
                    mb_config,
                )
            return result.model_dump(by_alias=True, exclude_none=True)

        elif tool == "analyze_pdf":
            from pdf_analysis.contracts import PdfAnalysisTarget
            from pdf_analysis.service import run_pdf_analysis_agent

            att = next(
                (a for a in request.context.attachments if a.mime_type == "application/pdf"),
                None,
            )
            if not att or not att.extracted_text:
                return {"success": False, "message": "Nenhum PDF encontrado ou texto não extraído."}

            target = PdfAnalysisTarget(
                attachment_id=att.id,
                original_name=att.name,
                extracted_text=att.extracted_text,
            )
            # Fallback to raw user_message if coordinator LLM omits user_question
            result = await run_pdf_analysis_agent(
                tool_input.get("user_question", request.user_message),
                target=target,
                preferred_provider=request.ai_provider,
                override=override,
            )
            return result.model_dump(by_alias=True, exclude_none=True)

        elif tool == "create_plan":
            import planning.service as _planning_svc
            from shared.ai_provider_config import get_ai_provider_config_with_override

            plan_config = config or get_ai_provider_config_with_override(request.ai_provider, override)
            query = tool_input.get("query") or request.user_message
            result = await _planning_svc.run_planning_agent(
                query,
                request.context.locale,
                plan_config,
            )
            return result.model_dump(by_alias=True, exclude_none=True)

        else:
            return {"success": False, "message": f"Unknown tool: {tool}"}

    except Exception as exc:
        print(
            f"[COORDINATOR] unhandled exception type={type(exc).__name__!r} msg={str(exc)[:300]}",
            flush=True,
        )
        return {"success": False, "message": str(exc)}
