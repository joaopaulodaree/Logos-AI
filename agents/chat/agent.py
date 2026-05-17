from __future__ import annotations

import json
import re
from collections.abc import AsyncGenerator

from openai import APIStatusError, AsyncOpenAI

from chat.contracts import AgUiEventType, ChatAgentRunRequest
from coordinator.agent import run_coordinator
from coordinator.contracts import CoordinatorContext, CoordinatorRunRequest
from shared.ai_provider_config import UserAiConfigOverride, get_ai_provider_config_with_override

CHAT_TOOL_DEFINITIONS: list[dict] = [
    {
        "type": "function",
        "function": {
            "name": "generate_plot",
            "description": "Generate one static PNG plot from tabular data in the current chat.",
            "parameters": {
                "type": "object",
                "properties": {
                    "userRequest": {"type": "string"},
                    "targetAttachmentId": {"type": "string"},
                },
                "required": ["userRequest"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "web_search",
            "description": "Search the public web for current or external information.",
            "parameters": {
                "type": "object",
                "properties": {"query": {"type": "string"}, "count": {"type": "number"}},
                "required": ["query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "web_extract",
            "description": "Extract readable text from one public HTTP(S) URL.",
            "parameters": {
                "type": "object",
                "properties": {"url": {"type": "string"}, "maxChars": {"type": "number"}},
                "required": ["url"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_weather",
            "description": "Get current weather for a location.",
            "parameters": {
                "type": "object",
                "properties": {"location": {"type": "string"}},
                "required": ["location"],
            },
        },
    },
]

TOOL_USE_GUIDANCE = "Use tools only when they materially improve the answer."

_MAX_TOOL_CALLS_PER_NAME = 2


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


def _build_model_messages(request: ChatAgentRunRequest) -> list[dict]:
    model_messages: list[dict] = [{"role": "system", "content": TOOL_USE_GUIDANCE}]
    if request.context.enable_web_search:
        model_messages.append({"role": "system", "content": "O usuário ativou a busca web para esta mensagem. Você DEVE chamar web_search pelo menos uma vez antes de responder, mesmo que julgue conhecer a resposta."})
    if request.context.user_instructions:
        model_messages.append({"role": "system", "content": request.context.user_instructions})
    if request.context.project_context:
        model_messages.append({"role": "system", "content": request.context.project_context})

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


def _normalize_optional(value: str | None) -> str | None:
    if value is None:
        return None
    normalized = value.strip()
    return normalized if normalized else None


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
        _limit_exceeded = False

        while True:
            disable_tools = _should_disable_tools_for_message(request)
            completion_kwargs = {
                "model": config.model,
                "messages": model_messages,
                "temperature": 0.7,
                "stream": True,
            }
            if not disable_tools:
                completion_kwargs["tools"] = CHAT_TOOL_DEFINITIONS
                completion_kwargs["tool_choice"] = "auto"

            stream = await client.chat.completions.create(**completion_kwargs)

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

                if tool_call_counts[tool_name] > _MAX_TOOL_CALLS_PER_NAME:
                    print(f"[CHAT] retry limit reached for '{tool_name}', encerrando loop.", flush=True)
                    yield _sse_event(
                        AgUiEventType.TEXT_MESSAGE_CONTENT.value,
                        messageId=assistant_message_id,
                        delta=f"\n\nNão foi possível completar '{tool_name}' após {_MAX_TOOL_CALLS_PER_NAME} tentativas.",
                    )
                    _limit_exceeded = True
                    break

                try:
                    parsed_args = json.loads(tool_call["arguments"] or "{}")
                except json.JSONDecodeError:
                    parsed_args = {}

                coordinator_request = CoordinatorRunRequest(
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
                        }
                    ),
                    ai_provider=request.ai_provider,
                    ai_config=request.ai_config,
                    tool_params=parsed_args,
                )
                tool_result = await run_coordinator(coordinator_request)
                tool_content = json.dumps(tool_result, ensure_ascii=False)

                # Strip png_base64 from what the LLM sees: the model doesn't need the
                # base64 blob and it causes it to retry thinking the chart wasn't shown.
                # Note: PlotRunResponse.png_base64 has no alias, so model_dump(by_alias=True)
                # still produces "png_base64" (snake_case).
                if tool_name == "generate_plot" and tool_result.get("status") == "ready":
                    model_result = {k: v for k, v in tool_result.items() if k != "png_base64"}
                    model_result["message"] = (
                        "Gráfico gerado e exibido ao usuário com sucesso. "
                        "Confirme em uma frase curta que o gráfico foi criado. "
                        "NÃO inclua imagens, markdown de imagem, descrições visuais "
                        "ou disclaimers sobre não conseguir visualizar o gráfico."
                    )
                    model_content = json.dumps(model_result, ensure_ascii=False)
                else:
                    model_content = tool_content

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
