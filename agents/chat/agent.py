from __future__ import annotations

import asyncio
import json
import re
from collections.abc import AsyncGenerator

from openai import APIStatusError, AsyncOpenAI

from chat.contracts import AgUiEventType, ChatAgentRunRequest
from coordinator.agent import run_coordinator
from coordinator.contracts import CoordinatorAttachment, CoordinatorContext, CoordinatorRunRequest
from shared.ai_provider_config import UserAiConfigOverride, get_ai_provider_config_with_override
from shared.tool_definitions import CHAT_TOOL_DEFINITIONS, TOOL_USE_GUIDANCE

_MAX_TOOL_CALLS_PER_NAME = 2
_UNLIMITED_TOOLS = {"read_project_source"}
_SINGLE_USE_TOOLS = {"create_plan"}


def _extract_text_from_content(content: str | list) -> str:
    if isinstance(content, str):
        return content
    for part in content:
        if isinstance(part, dict) and part.get("type") == "text":
            return part.get("text", "")
    return ""


def _sse_event(event_type: str, **kwargs) -> str:
    payload = {"type": event_type, **kwargs}
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"


def _last_user_message_has_image(request: ChatAgentRunRequest) -> bool:
    for message in reversed(request.context.messages):
        if message.role == "user":
            content = message.content
            if isinstance(content, list):
                return any(
                    isinstance(p, dict) and p.get("type") == "image_url"
                    for p in content
                )
            return False
    return False


def _build_model_messages(request: ChatAgentRunRequest) -> list[dict]:
    model_messages: list[dict] = [{"role": "system", "content": TOOL_USE_GUIDANCE}]
    if _last_user_message_has_image(request):
        model_messages.append({
            "role": "system",
            "content": (
                "O usuário enviou uma imagem nesta mensagem. "
                "Se a imagem for um gráfico de mercado financeiro (candlestick, OHLC, preço de ativo), "
                "use APENAS analyze_stock_chart. "
                "Se for outro tipo de gráfico (barras, pizza, linhas, dispersão), use APENAS analyze_plot. "
                "NÃO chame web_search junto com analyze_plot ou analyze_stock_chart — a imagem é a fonte dos dados."
            ),
        })
    if request.context.enable_web_search:
        model_messages.append({"role": "system", "content": "O usuário ativou a busca web para esta mensagem. Você DEVE chamar web_search pelo menos uma vez antes de responder, mesmo que julgue conhecer a resposta."})
    if request.context.user_instructions:
        model_messages.append({"role": "system", "content": request.context.user_instructions})
    if request.context.project_context:
        model_messages.append({"role": "system", "content": request.context.project_context})
    if request.context.planning_context:
        model_messages.append({
            "role": "system",
            "content": (
                f"O usuário aprovou o seguinte plano para esta tarefa: "
                f"{request.context.planning_context}. "
                "Gere a resposta com base exatamente nessas etapas, na ordem aprovada."
            ),
        })

    messages = request.context.messages
    last_user_idx = next(
        (i for i in reversed(range(len(messages))) if messages[i].role == "user"),
        None,
    )
    for i, message in enumerate(messages):
        content = message.content
        if isinstance(content, list) and i != last_user_idx:
            content = [p for p in content if isinstance(p, dict) and p.get("type") != "image_url"]
            if not content:
                content = ""
            elif len(content) == 1 and content[0].get("type") == "text":
                content = content[0].get("text", "")
        model_messages.append({"role": message.role, "content": content})
    return model_messages


def _map_tool_name_to_coordinator(tool_name: str) -> str:
    return tool_name


_SPREADSHEET_MIME_TYPES = {
    "text/csv",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}


def _extract_image_from_messages(
    messages: list,
) -> tuple[str, str, str]:
    """Retorna (base64, mimeType, originalName) da imagem mais recente nas mensagens."""
    for msg in reversed(messages):
        content = msg.content if hasattr(msg, "content") else ""
        if not isinstance(content, list):
            continue
        for part in content:
            if not isinstance(part, dict) or part.get("type") != "image_url":
                continue
            url = part.get("image_url", {}).get("url", "")
            if url.startswith("data:") and ";base64," in url:
                header, b64 = url.split(";base64,", 1)
                mime = header.replace("data:", "")
                ext = mime.split("/")[-1] if "/" in mime else "png"
                return b64, mime, f"chart.{ext}"
    return "", "image/png", "chart.png"


def _extract_all_images_from_messages(messages: list) -> list[dict]:
    """Retorna todas as imagens base64 nas mensagens, em ordem cronológica."""
    results = []
    for msg in messages:
        content = msg.content if hasattr(msg, "content") else ""
        if not isinstance(content, list):
            continue
        for part in content:
            if not isinstance(part, dict) or part.get("type") != "image_url":
                continue
            url = part.get("image_url", {}).get("url", "")
            if url.startswith("data:") and ";base64," in url:
                header, b64 = url.split(";base64,", 1)
                mime = header.replace("data:", "")
                ext = mime.split("/")[-1] if "/" in mime else "png"
                results.append({"base64Content": b64, "mimeType": mime, "originalName": f"chart.{ext}"})
    return results


def _extract_spreadsheet_from_messages(
    messages: list,
) -> tuple[str, str, str, str]:
    """Retorna (attachmentId, base64, mimeType, originalName) da planilha mais recente nas mensagens.

    Procura data URLs com MIME type de planilha em partes do conteúdo da mensagem,
    e também inspeciona message.attachments para obter metadados adicionais.
    """
    attachment_meta: dict[str, dict] = {}
    for msg in messages:
        for att in getattr(msg, "attachments", []) or []:
            mime = getattr(att, "mime_type", "") or ""
            if mime in _SPREADSHEET_MIME_TYPES:
                attachment_meta[getattr(att, "id", "")] = {
                    "id": getattr(att, "id", ""),
                    "name": getattr(att, "name", "spreadsheet"),
                    "mime": mime,
                }

    for msg in reversed(messages):
        content = msg.content if hasattr(msg, "content") else ""
        if not isinstance(content, list):
            continue
        for part in content:
            if not isinstance(part, dict) or part.get("type") != "image_url":
                continue
            url = part.get("image_url", {}).get("url", "")
            if not (url.startswith("data:") and ";base64," in url):
                continue
            header, b64 = url.split(";base64,", 1)
            mime = header.replace("data:", "")
            if mime not in _SPREADSHEET_MIME_TYPES:
                continue
            ext = "csv" if mime == "text/csv" else "xlsx"
            # Look for attachment metadata that matches this MIME type
            meta = next(
                (v for v in attachment_meta.values() if v["mime"] == mime),
                None,
            )
            att_id = meta["id"] if meta else "unknown"
            name = meta["name"] if meta else f"spreadsheet.{ext}"
            return att_id, b64, mime, name

    # Fallback: return metadata only (base64 will be empty — coordinator will handle gracefully)
    meta = next(iter(attachment_meta.values()), None)
    if meta:
        return meta["id"], "", meta["mime"], meta["name"]

    return "unknown", "", "text/csv", "spreadsheet.csv"


def _extract_project_source_images(
    model_messages: list[dict],
    project_sources: list,
) -> list[dict]:
    """Return base64 image dicts for project sources referenced via read_project_source calls."""
    # Collect source IDs that the LLM called read_project_source for
    source_tool_ids: dict[str, str] = {}  # tool_call_id → source_id
    for msg in model_messages:
        if msg.get("role") != "assistant":
            continue
        for tc in msg.get("tool_calls") or []:
            if tc.get("function", {}).get("name") == "read_project_source":
                try:
                    args = json.loads(tc.get("function", {}).get("arguments", "{}"))
                    sid = args.get("source_id", "")
                    if sid:
                        source_tool_ids[tc.get("id", "")] = sid
                except (json.JSONDecodeError, AttributeError):
                    pass

    referenced_ids = set(source_tool_ids.values())
    images: list[dict] = []
    for src in project_sources:
        if src.id not in referenced_ids:
            continue
        if not src.mime_type.startswith("image/"):
            continue
        if not src.base64_content:
            continue
        ext = src.mime_type.split("/")[-1] if "/" in src.mime_type else "png"
        images.append({
            "base64Content": src.base64_content,
            "mimeType": src.mime_type,
            "originalName": src.name or f"chart.{ext}",
        })
    return images


def _build_coordinator_request(
    request: ChatAgentRunRequest,
    tool_call: dict,
    parsed_args: dict,
    model_messages: list[dict] | None = None,
) -> CoordinatorRunRequest:
    if tool_call["name"] == "analyze_stock_chart":
        b64, mime, name = _extract_image_from_messages(request.context.messages)
        parsed_args = {**parsed_args, "base64Content": b64, "mimeType": mime, "originalName": name}
    elif tool_call["name"] == "analyze_plot":
        images = _extract_all_images_from_messages(request.context.messages)
        # Pull image project sources the LLM explicitly read via read_project_source
        if model_messages is not None:
            ps_images = _extract_project_source_images(model_messages, request.context.project_sources)
            images = images + ps_images
        # Safety net: LLM sometimes calls analyze_plot before read_project_source.
        # If images is still empty, include all image project sources that have content.
        if not images:
            for src in request.context.project_sources:
                if src.mime_type.startswith("image/") and src.base64_content:
                    ext = src.mime_type.split("/")[-1] if "/" in src.mime_type else "png"
                    images.append({
                        "base64Content": src.base64_content,
                        "mimeType": src.mime_type,
                        "originalName": src.name or f"chart.{ext}",
                    })
        parsed_args = {**parsed_args, "images": images}
    elif tool_call["name"] == "analyze_spreadsheet":
        att_id, b64, mime, name = _extract_spreadsheet_from_messages(request.context.messages)
        existing_target = parsed_args.get("target") or {}
        parsed_args = {
            **parsed_args,
            "target": {
                **existing_target,
                "attachmentId": existing_target.get("attachmentId") or att_id,
                "originalName": existing_target.get("originalName") or name,
                "mimeType": existing_target.get("mimeType") or mime,
                "messageId": existing_target.get("messageId"),
                "base64Content": b64,
            },
        }

    return CoordinatorRunRequest(
        request_id=request.request_id,
        tool=_map_tool_name_to_coordinator(tool_call["name"]),
        user_message=_extract_text_from_content(request.context.messages[-1].content) if request.context.messages else "",
        context=CoordinatorContext.model_validate(
            {
                "chatId": request.context.chat_id,
                "userId": request.context.user_id,
                "locale": request.context.locale,
                "messages": [
                    {"id": m.id, "role": m.role, "content": m.content}
                    for m in request.context.messages
                ],
                "attachments": [
                    attachment.model_dump(by_alias=True)
                    for message in request.context.messages
                    for attachment in message.attachments
                ],
                "metabaseConfig": (
                    request.context.metabase_config.model_dump(by_alias=True)
                    if request.context.metabase_config else None
                ),
                "tavilyApiKey": request.context.tavily_api_key,
            }
        ),
        ai_provider=request.ai_provider,
        ai_config=request.ai_config,
        tool_params=parsed_args,
    )


def _model_content_for_tool_result(tool_name: str, tool_result: dict) -> str:
    """Return the tool result JSON the LLM sees, with generate_plot binary stripped."""
    if tool_name == "generate_plot" and tool_result.get("status") == "ready":
        model_result = {k: v for k, v in tool_result.items() if k != "png_base64"}
        model_result["message"] = (
            "Gráfico gerado e exibido ao usuário com sucesso. "
            "Confirme em uma frase curta que o gráfico foi criado. "
            "NÃO inclua imagens, markdown de imagem, descrições visuais "
            "ou disclaimers sobre não conseguir visualizar o gráfico."
        )
        return json.dumps(model_result, ensure_ascii=False)
    if tool_name == "create_plan" and tool_result.get("success"):
        step_count = len(tool_result.get("steps") or [])
        return json.dumps({
            "success": True,
            "step_count": step_count,
            "message": (
                f"Planejamento criado com {step_count} etapas e exibido ao usuário. "
                "Confirme em uma frase curta que o plano foi criado. Não repita as etapas."
            ),
        }, ensure_ascii=False)
    return json.dumps(tool_result, ensure_ascii=False)


def _normalize_optional(value: str | None) -> str | None:
    if value is None:
        return None
    normalized = value.strip()
    return normalized if normalized else None


def _project_source_attachments(model_messages: list[dict]) -> list[CoordinatorAttachment]:
    """Scan model_messages for read_project_source results and return them as synthetic attachments.

    This ensures generate_plot always has access to the actual file content even when the LLM
    reformats the data as bullet points or omits it entirely on retry.
    """
    source_tool_ids: set[str] = set()
    for msg in model_messages:
        if msg.get("role") != "assistant":
            continue
        for tc in msg.get("tool_calls") or []:
            if tc.get("function", {}).get("name") == "read_project_source":
                tc_id = tc.get("id", "")
                if tc_id:
                    source_tool_ids.add(tc_id)

    if not source_tool_ids:
        return []

    attachments: list[CoordinatorAttachment] = []
    for msg in model_messages:
        if msg.get("role") != "tool" or msg.get("tool_call_id") not in source_tool_ids:
            continue
        try:
            result = json.loads(msg.get("content", "{}"))
            content = result.get("content", "")
            if not content:
                continue
            name = result.get("source_name", "source")
            mime = result.get("mime_type", "text/plain")
            attachments.append(
                CoordinatorAttachment.model_validate({
                    "id": f"project-source-{name}",
                    "name": name,
                    "mimeType": mime,
                    "sizeBytes": len(content.encode("utf-8")),
                    "extractedText": content,
                    "processingStatus": "ready",
                })
            )
        except (json.JSONDecodeError, AttributeError):
            pass

    return attachments


_GREETING_PATTERN = re.compile(
    r"^\s*(oi+|ol[áa]+|eai+|opa+|hello|hi+|hey+|bom dia|boa tarde|boa noite)\s*[!?.,]*\s*$",
    re.IGNORECASE,
)
_TOOL_INTENT_HINTS = (
    "http://",
    "https://",
    "www.",
    "pesquise",
    "procure",
    "busque",
    "na web",
    "na internet",
    "web search",
    "search",
    "url",
    "link",
    "site",
    "clima",
    "tempo",
    "weather",
    "imagem",
    "image",
    "foto",
    "gráfico",
    "grafico",
    "chart",
    "dashboard",
    "plot",
    "metabase",
    "card",
    "query sql",
    "banco metabase",
    "database metabase",
    "mostre o dashboard",
    "mostrar dashboard",
    "analise",
    "analisa",
    "interprete",
    "interpreta",
    "o que mostra",
    "extraia os dados",
    "leia o gráfico",
    "candle",
    "candlestick",
    "ohlc",
    "ação",
    "ativo",
    "bolsa",
    "mercado financeiro",
    "suporte",
    "resistência",
    "tendência",
    "volatilidade",
    ".xlsx",
    ".csv",
    "planilha",
    "tabela",
    "excel",
    "spreadsheet",
)


def _should_disable_tools_for_message(request: ChatAgentRunRequest) -> bool:
    latest_user_message = ""
    for message in reversed(request.context.messages):
        if message.role == "user":
            latest_user_message = _extract_text_from_content(message.content or "").strip()
            break

    if not latest_user_message:
        return False

    lowered = latest_user_message.lower()
    if any(hint in lowered for hint in _TOOL_INTENT_HINTS):
        return False

    if _GREETING_PATTERN.match(latest_user_message):
        return True

    # Keep plain conversational short messages tool-free (helps weaker local models).
    return len(latest_user_message) <= 24 and len(latest_user_message.split()) <= 4


async def stream_chat_reply(request: ChatAgentRunRequest) -> AsyncGenerator[str, None]:
    assistant_message_id = f"assistant-{request.run_id}"
    try:
        ai_config = request.ai_config
        override = (
            UserAiConfigOverride(
                api_key=_normalize_optional(ai_config.api_key),
                model=_normalize_optional(ai_config.model),
                base_url=_normalize_optional(ai_config.base_url),
            )
            if ai_config
            else None
        )
        config = get_ai_provider_config_with_override(request.ai_provider, override)
        client = AsyncOpenAI(
            api_key=config.api_key,
            base_url=config.base_url,
            default_headers=config.default_headers or {},
        )
        model_messages = _build_model_messages(request)

        yield _sse_event(AgUiEventType.RUN_STARTED.value, threadId=request.thread_id, runId=request.run_id)
        yield _sse_event(AgUiEventType.TEXT_MESSAGE_START.value, messageId=assistant_message_id, role="assistant")

        tool_call_counts: dict[str, int] = {}
        _single_use_done: set[str] = set()
        _limit_exceeded = False
        # Disable tools when executing an approved plan — the LLM must generate
        # text directly from the planning_context, not re-plan or call tools.
        disable_tools = _should_disable_tools_for_message(request) or bool(request.context.planning_context)

        _llm_call_count = 0
        while True:
            _llm_call_count += 1
            print(f"[CHAT] llm_call={_llm_call_count} messages={len(model_messages)}", flush=True)
            completion_kwargs = {
                "model": config.model,
                "messages": model_messages,
                "temperature": 0.7,
                "stream": True,
            }
            has_tool_messages = any(m.get("role") == "tool" for m in model_messages)
            if not disable_tools:
                completion_kwargs["tools"] = CHAT_TOOL_DEFINITIONS
                completion_kwargs["tool_choice"] = "auto"
            elif has_tool_messages:
                # The OpenAI spec requires `tools` to be present when tool messages
                # are in the conversation history — omitting it causes providers to hang.
                completion_kwargs["tools"] = CHAT_TOOL_DEFINITIONS
                completion_kwargs["tool_choice"] = "none"

            stream = await client.chat.completions.create(**completion_kwargs)
            print(f"[CHAT] llm_call={_llm_call_count} stream_created", flush=True)

            content_parts: list[str] = []
            tool_calls_by_index: dict[int, dict] = {}

            async for chunk in stream:
                choice = (chunk.choices or [None])[0]
                if not choice:
                    continue
                delta = choice.delta
                if not delta:
                    continue
                if delta.content:
                    content_parts.append(delta.content)
                    yield _sse_event(
                        AgUiEventType.TEXT_MESSAGE_CONTENT.value,
                        messageId=assistant_message_id,
                        delta=delta.content,
                    )

                for delta_tool_call in delta.tool_calls or []:
                    index = delta_tool_call.index or 0
                    current = tool_calls_by_index.get(index) or {
                        "id": "",
                        "name": "",
                        "arguments": "",
                        "emitted_start": False,
                    }
                    current["id"] = delta_tool_call.id or current["id"]
                    current["name"] = delta_tool_call.function.name or current["name"]
                    args_delta = delta_tool_call.function.arguments or ""
                    if args_delta:
                        current["arguments"] += args_delta
                    if current["id"] and current["name"] and not current["emitted_start"]:
                        current["emitted_start"] = True
                        yield _sse_event(
                            AgUiEventType.TOOL_CALL_START.value,
                            toolCallId=current["id"],
                            toolCallName=current["name"],
                            parentMessageId=assistant_message_id,
                        )
                    if current["id"] and args_delta:
                        yield _sse_event(
                            AgUiEventType.TOOL_CALL_ARGS.value,
                            toolCallId=current["id"],
                            delta=args_delta,
                        )
                    tool_calls_by_index[index] = current

            if not tool_calls_by_index:
                break

            completed_tool_calls = [tool_calls_by_index[i] for i in sorted(tool_calls_by_index.keys())]
            model_messages.append(
                {
                    "role": "assistant",
                    "content": "".join(content_parts) or None,
                    "tool_calls": [
                        {
                            "id": tool_call["id"],
                            "type": "function",
                            "function": {
                                "name": tool_call["name"],
                                "arguments": tool_call["arguments"],
                            },
                        }
                        for tool_call in completed_tool_calls
                    ],
                }
            )

            for tool_call in completed_tool_calls:
                yield _sse_event(AgUiEventType.TOOL_CALL_END.value, toolCallId=tool_call["id"])

                tool_name = tool_call["name"]
                tool_call_counts[tool_name] = tool_call_counts.get(tool_name, 0) + 1
                print(f"[CHAT] tool_call: name={tool_name} attempt={tool_call_counts[tool_name]}", flush=True)

                if tool_call_counts[tool_name] > _MAX_TOOL_CALLS_PER_NAME and tool_name not in _UNLIMITED_TOOLS:
                    print(f"[CHAT] retry limit reached for '{tool_name}', encerrando loop.", flush=True)
                    yield _sse_event(
                        AgUiEventType.TEXT_MESSAGE_CONTENT.value,
                        messageId=assistant_message_id,
                        delta=f"\n\nNão foi possível completar '{tool_name}' após {_MAX_TOOL_CALLS_PER_NAME} tentativas.",
                    )
                    _limit_exceeded = True
                    break

                if tool_name in _SINGLE_USE_TOOLS and tool_name in _single_use_done:
                    print(f"[CHAT] skipping duplicate {tool_name} call (already executed this turn)", flush=True)
                    model_messages.append({
                        "role": "tool",
                        "tool_call_id": tool_call["id"],
                        "content": json.dumps({"success": False, "message": "already called"}),
                    })
                    continue

                try:
                    parsed_args = json.loads(tool_call["arguments"] or "{}")
                except json.JSONDecodeError:
                    parsed_args = {}

                if tool_name == "read_project_source":
                    source_id = parsed_args.get("source_id", "")
                    source = next(
                        (s for s in request.context.project_sources if s.id == source_id),
                        None,
                    )
                    if source is None:
                        tool_result = {"error": f"Fonte '{source_id}' não encontrada no projeto."}
                    elif source.mime_type.startswith("image/"):
                        if source.base64_content:
                            tool_result = {
                                "source_name": source.name,
                                "mime_type": source.mime_type,
                                "content": f"Imagem carregada: {source.name}. Use analyze_plot para analisar ou comparar visualmente.",
                                "image_available": True,
                            }
                        else:
                            tool_result = {"error": f"Imagem '{source.name}' não possui conteúdo disponível para análise visual."}
                    elif not source.extracted_text:
                        tool_result = {"error": f"Fonte '{source.name}' não possui texto extraído (formato não suportado)."}
                    else:
                        tool_result = {"source_name": source.name, "mime_type": source.mime_type, "content": source.extracted_text}
                    tool_result_str = json.dumps(tool_result, ensure_ascii=False)
                    yield _sse_event(
                        AgUiEventType.TOOL_CALL_RESULT.value,
                        toolCallId=tool_call["id"],
                        content=tool_result_str,
                    )
                    model_messages.append({
                        "role": "tool",
                        "tool_call_id": tool_call["id"],
                        "content": tool_result_str,
                    })
                    continue

                coordinator_request = _build_coordinator_request(request, tool_call, parsed_args, model_messages)

                if tool_name == "generate_plot":
                    source_attachments = _project_source_attachments(model_messages)
                    if source_attachments:
                        coordinator_request.context.attachments.extend(source_attachments)

                try:
                    tool_result = await asyncio.wait_for(
                        run_coordinator(coordinator_request), timeout=35.0
                    )
                    print(f"[CHAT] coordinator done: tool={tool_name} success={tool_result.get('success')}", flush=True)
                except asyncio.TimeoutError:
                    print(f"[CHAT] coordinator timeout for tool={tool_name}", flush=True)
                    tool_result = {
                        "success": False,
                        "message": f"Ferramenta '{tool_name}' não respondeu a tempo. Tente novamente.",
                    }
                tool_content = json.dumps(tool_result, ensure_ascii=False)
                model_content = _model_content_for_tool_result(tool_name, tool_result)

                yield _sse_event(
                    AgUiEventType.TOOL_CALL_RESULT.value,
                    toolCallId=tool_call["id"],
                    role="tool",
                    content=tool_content,
                )
                model_messages.append(
                    {
                        "role": "tool",
                        "tool_call_id": tool_call["id"],
                        "content": model_content,
                    }
                )

                if tool_name in _SINGLE_USE_TOOLS:
                    _single_use_done.add(tool_name)

                if tool_name == "create_plan" and tool_result.get("success"):
                    # Plan is shown via TOOL_CALL_RESULT. Emit a short confirmation and
                    # close the stream — no second LLM call needed (and it hangs on OpenRouter).
                    step_count = len(tool_result.get("steps") or [])
                    locale = request.context.locale or "pt-BR"
                    if locale.startswith("en"):
                        confirmation = f"Plan created with {step_count} steps."
                    else:
                        confirmation = f"Planejamento criado com {step_count} etapas."
                    yield _sse_event(
                        AgUiEventType.TEXT_MESSAGE_CONTENT.value,
                        messageId=assistant_message_id,
                        delta=confirmation,
                    )
                    _limit_exceeded = True
                    break

                if tool_name in ("analyze_plot", "analyze_stock_chart"):
                    # Image was already processed — strip it from all user messages so the
                    # follow-up LLM call doesn't resend the base64 payload and hit provider limits.
                    stripped_count = 0
                    for msg in model_messages:
                        if msg.get("role") == "user" and isinstance(msg.get("content"), list):
                            cleaned = [
                                p for p in msg["content"]
                                if not (isinstance(p, dict) and p.get("type") == "image_url")
                            ]
                            if len(cleaned) != len(msg["content"]):
                                stripped_count += 1
                            if len(cleaned) == 1 and isinstance(cleaned[0], dict) and cleaned[0].get("type") == "text":
                                msg["content"] = cleaned[0].get("text", "")
                            else:
                                msg["content"] = cleaned or ""
                    print(f"[CHAT] analyze_plot done: stripped image_url from {stripped_count} user message(s)", flush=True)

            if _limit_exceeded:
                break

        yield _sse_event(AgUiEventType.TEXT_MESSAGE_END.value, messageId=assistant_message_id)
        yield _sse_event(AgUiEventType.RUN_FINISHED.value, threadId=request.thread_id, runId=request.run_id)
    except Exception as exc:
        message = str(exc)
        if isinstance(exc, APIStatusError) and exc.status_code == 401:
            message = (
                f"Falha de autenticacao no provedor de IA ({request.ai_provider or 'default'}): "
                "verifique API key e base URL em Configuracoes > Modelos de IA."
            )
        yield _sse_event(AgUiEventType.RUN_ERROR.value, message=message)
