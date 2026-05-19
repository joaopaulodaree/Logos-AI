# Guia: Como criar um novo agente no Logos AI

Este documento descreve, passo a passo, como criar um novo agente especialista no serviço Python/FastAPI do Logos AI. Usa o agente `plot_analysis` — que analisa gráficos e imagens de charts usando visão computacional via LLM — como exemplo concreto de implementação real.

---

## Visão geral da arquitetura

Cada agente especialista é um módulo Python independente com a seguinte estrutura:

```
<nome_do_agente>/
    __init__.py
    contracts.py      # modelos Pydantic (entrada/saída)
    service.py        # lógica do agente (chamadas ao LLM)
    tests/
        __init__.py
        test_contracts.py
        test_<nome>.py
```

O fluxo de uma requisição é:

```
Frontend → POST /agents/chat/run
    → chat/agent.py (stream SSE, detecta tool calls)
    → coordinator/agent.py (roteia para o especialista correto)
    → <agente>/service.py (executa a lógica)
    → retorna dict serializado ao chat
```

Para tools que envolvem imagem (como `analyze_plot`), o `chat/agent.py` extrai o base64 da imagem das mensagens **antes** de enviar ao coordinator, injetando os dados de imagem em `tool_params`.

---

## Arquivos criados e modificados

### Criados (novos módulos)

| Arquivo | Papel |
|---|---|
| `shared/utils.py` | Função `sanitize_model_json` compartilhada: remove code fences e extrai o primeiro objeto JSON de uma string |
| `plot_analysis/__init__.py` | Marca o diretório como pacote Python (arquivo vazio) |
| `plot_analysis/contracts.py` | Modelos Pydantic com campos snake_case e aliases camelCase via `alias_generator=to_camel` |
| `plot_analysis/service.py` | Implementação do agente: `_fallback_output`, `_analyze_with_llm`, `run_plot_analysis_agent` |
| `plot_analysis/tests/__init__.py` | Marca o diretório de testes como pacote |
| `plot_analysis/tests/test_contracts.py` | Testes dos modelos Pydantic (serialização, aliases, defaults) |
| `plot_analysis/tests/test_plot_analysis.py` | Testes do service com mock do `AsyncOpenAI` |

### Modificados (integrações)

| Arquivo | O que mudou |
|---|---|
| `image_search/service.py` | Passou a importar `sanitize_model_json` de `shared.utils` (foi extraído para lá) |
| `app.py` | Novo endpoint `POST /agents/plot-analysis/run` com `response_model_by_alias=True` e `response_model_exclude_none=True` |
| `shared/tool_definitions.py` | Schema da tool `analyze_plot` adicionado a `CHAT_TOOL_DEFINITIONS`; guidance adicionado a `TOOL_USE_GUIDANCE` |
| `chat/agent.py` | Função `_extract_image_from_messages` adicionada; `_build_coordinator_request` passa a injetar `base64Content`, `mimeType` e `originalName` em `tool_params` quando a tool é `analyze_plot`; hints de intenção adicionados a `_TOOL_INTENT_HINTS` |
| `coordinator/contracts.py` | `"analyze_plot"` adicionado ao `Literal` de `CoordinatorTool` |
| `coordinator/agent.py` | Case `analyze_plot` adicionado em `run_coordinator` e em `_get_tool_user_prompt` |
| `pyproject.toml` | `"plot_analysis/tests"` adicionado à lista `testpaths` |

---

## Passo 1 — Utilitários compartilhados (`shared/utils.py`)

Antes de criar o agente, verifique se a lógica que você vai escrever já existe ou deveria existir em `shared/`. O critério é simples: se dois agentes distintos precisam da mesma função auxiliar, ela vai para `shared/utils.py`.

No caso do `plot_analysis`, a função `sanitize_model_json` — que remove code fences (` ```json `) e extrai o primeiro objeto JSON da resposta do LLM — já existia dentro de `image_search/service.py`. Como `plot_analysis` também precisava dela, ela foi extraída para `shared/utils.py` e ambos os módulos passaram a importá-la de lá.

```python
# shared/utils.py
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
```

**Regra prática:** se você vai copiar código de outro agente, pare e mova para `shared/` em vez de duplicar.

---

## Passo 2 — Contratos (`contracts.py`)

Os contratos definem a interface do agente: o que ele recebe (input) e o que retorna (output). Todos os modelos Pydantic herdam de `AliasedModel`, que configura automaticamente aliases camelCase para todos os campos.

### Padrão `AliasedModel`

```python
# plot_analysis/contracts.py
from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel

class AliasedModel(BaseModel):
    model_config = ConfigDict(
        populate_by_name=True,   # aceita snake_case E camelCase ao ler
        alias_generator=to_camel, # gera aliases camelCase automaticamente
    )
```

**Por que isso importa:**
- Os campos Python usam `snake_case` (ex: `attachment_id`, `original_name`)
- O JSON da API usa `camelCase` (ex: `attachmentId`, `originalName`)
- `populate_by_name=True` permite que o Python interno use snake_case sem quebrar a deserialização de JSON camelCase recebido
- No endpoint FastAPI, `response_model_by_alias=True` garante que a serialização de saída use camelCase

### Modelos do `plot_analysis`

```python
PlotAnalysisTarget      # descreve a imagem: attachmentId, originalName, mimeType, base64Content
PlotAnalysisInput       # userQuestion + target
PlotAnalysisAxes        # x, y (opcionais)
PlotAnalysisDataPoint   # label, value
PlotAnalysisOutput      # success, message, chartType, title, axes, summary, insights, dataPoints, confidence
PlotAnalysisRunRequest  # requestId, input, aiProvider (opcional), aiConfig (opcional)
PlotAnalysisRunResponse # output: PlotAnalysisOutput
```

O campo `confidence` usa um `Literal` tipado:

```python
PlotAnalysisConfidence = Literal["low", "medium", "high"]
```

---

## Passo 3 — Service (`service.py`)

O service implementa três funções com papéis bem definidos:

### `_fallback_output` — saída de erro sem LLM

Retorna um `PlotAnalysisOutput` com `success=False` quando não há provedor de IA configurado. **Nunca levanta exceção.**

```python
def _fallback_output(target: PlotAnalysisTarget) -> PlotAnalysisOutput:
    return PlotAnalysisOutput(
        success=False,
        message=f"Não foi possível analisar '{target.original_name}': nenhum provedor de IA configurado.",
        confidence="low",
    )
```

### `_analyze_with_llm` — chamada real ao LLM

Constrói a mensagem com a imagem em base64 usando o formato `data:<mime>;base64,<conteúdo>`, chama o LLM via `AsyncOpenAI` e parseia o JSON retornado.

```python
async def _analyze_with_llm(
    target: PlotAnalysisTarget,
    user_question: str,
    config: AiProviderConfig,
) -> PlotAnalysisOutput:
    client = AsyncOpenAI(api_key=config.api_key, base_url=config.base_url or None)
    data_url = f"data:{target.mime_type};base64,{target.base64_content}"
    response = await client.chat.completions.create(
        model=config.model,
        temperature=0.1,
        messages=[
            {"role": "system", "content": _build_system_prompt()},
            {"role": "user", "content": [
                {"type": "text", "text": user_question},
                {"type": "image_url", "image_url": {"url": data_url}},
            ]},
        ],
    )
    raw = response.choices[0].message.content or ""
    parsed = json.loads(sanitize_model_json(raw))
    # ... constrói e retorna PlotAnalysisOutput
```

### `run_plot_analysis_agent` — ponto de entrada público

É a única função pública do módulo. Resolve o provedor de IA, chama `_analyze_with_llm` e captura qualquer exceção retornando `success=False` em vez de propagar o erro.

```python
async def run_plot_analysis_agent(
    user_question: str,
    target: PlotAnalysisTarget,
    preferred_provider: str | None = None,
    override: UserAiConfigOverride | None = None,
) -> PlotAnalysisOutput:
    config = try_get_ai_provider_config_with_override(preferred_provider, override)
    if config is None:
        return _fallback_output(target)
    try:
        return await _analyze_with_llm(target, user_question, config)
    except Exception:
        logger.exception("plot_analysis_llm_error original_name=%s", target.original_name)
        return PlotAnalysisOutput(
            success=False,
            message=f"Erro ao analisar '{target.original_name}'. Tente novamente.",
            confidence="low",
        )
```

**Padrão importante:** agentes nunca levantam exceções para cima — encapsulam erros em `success=False` para que o coordinator e o chat possam responder ao usuário de forma amigável.

---

## Passo 4 — Testes (TDD)

Os testes são escritos **antes** da implementação. O workflow é:

1. Escreva os testes que descrevem o comportamento esperado
2. Execute — todos devem falhar (sem implementação)
3. Implemente o mínimo necessário para passarem
4. Refatore se necessário

### Padrão de mock do `AsyncOpenAI`

Para testar código assíncrono que chama o LLM, usa-se `unittest.mock.patch` com `AsyncMock`:

```python
@pytest.mark.anyio
async def test_run_with_llm_parses_all_fields():
    mock_config = AiProviderConfig(provider="groq", api_key="sk-test", model="gpt-4o", base_url=None)

    mock_completion = MagicMock()
    mock_completion.choices = [MagicMock()]
    mock_completion.choices[0].message.content = json.dumps({...})

    with (
        patch("plot_analysis.service.try_get_ai_provider_config_with_override", return_value=mock_config),
        patch("plot_analysis.service.AsyncOpenAI") as mock_openai,
    ):
        mock_client = AsyncMock()
        mock_client.chat.completions.create = AsyncMock(return_value=mock_completion)
        mock_openai.return_value = mock_client

        result = await run_plot_analysis_agent("o que é isso?", target=_make_target())

    assert result.success is True
```

**Pontos importantes:**
- `@pytest.mark.anyio` é obrigatório para funções `async def` de teste
- O patch deve apontar para onde o símbolo é **usado**, não onde é **definido**: `"plot_analysis.service.AsyncOpenAI"`, não `"openai.AsyncOpenAI"`
- O mesmo vale para `try_get_ai_provider_config_with_override`: o patch é em `"plot_analysis.service.try_get_ai_provider_config_with_override"`

### Testes dos contratos

Os testes de contratos verificam serialização, aliases e defaults sem precisar de mocks de rede:

```python
def test_run_request_validates_via_camel_case_aliases():
    request = PlotAnalysisRunRequest.model_validate({
        "requestId": "x",
        "input": {
            "userQuestion": "Q?",
            "target": {
                "attachmentId": "a",
                "originalName": "c.png",
                "mimeType": "image/png",
                "base64Content": "abc",
            },
        },
    })
    assert request.request_id == "x"
    assert request.input.user_question == "Q?"
```

```python
def test_output_model_dump_by_alias_contains_expected_keys():
    output = PlotAnalysisOutput(success=True, message="ok")
    dumped = output.model_dump(by_alias=True)
    assert "chartType" in dumped
    assert "dataPoints" in dumped
```

---

## Passo 5 — Endpoint (`app.py`)

O endpoint segue o padrão dos demais agentes:

```python
@app.post(
    "/agents/plot-analysis/run",
    response_model=PlotAnalysisRunResponse,
    response_model_by_alias=True,       # serializa campos com alias camelCase
    response_model_exclude_none=True,   # omite campos None na resposta
)
async def run_plot_analysis(request: PlotAnalysisRunRequest) -> PlotAnalysisRunResponse:
    start = time.perf_counter()
    try:
        override = None
        if request.ai_config:
            from shared.ai_provider_config import UserAiConfigOverride
            override = UserAiConfigOverride(
                api_key=request.ai_config.get("apiKey"),
                model=request.ai_config.get("model"),
                base_url=request.ai_config.get("baseUrl"),
            )
        output = await run_plot_analysis_agent(
            request.input.user_question,
            request.input.target,
            preferred_provider=request.ai_provider,
            override=override,
        )
        return PlotAnalysisRunResponse(output=output)
    except Exception:
        logger.exception("plot_analysis_run_unhandled_exception request_id=%s", request.request_id)
        return PlotAnalysisRunResponse(
            output=PlotAnalysisOutput(
                success=False,
                message="Serviço de análise de gráficos temporariamente indisponível.",
                confidence="low",
            )
        )
    finally:
        duration_ms = round((time.perf_counter() - start) * 1000, 2)
        logger.info("plot_analysis_run request_id=%s duration_ms=%s", request.request_id, duration_ms)
```

**Padrões obrigatórios:**
- `response_model_by_alias=True` — garante JSON camelCase na resposta
- `response_model_exclude_none=True` — não serializa campos opcionais nulos
- `time.perf_counter()` no `finally` — mede e loga a duração de cada requisição
- O endpoint **nunca levanta exceção**: captura tudo e retorna `success=False`

---

## Passo 6 — Tool definitions (`shared/tool_definitions.py`)

Para que o LLM do chat saiba quando usar o agente, adicione:

### Schema em `CHAT_TOOL_DEFINITIONS`

```python
{
    "type": "function",
    "function": {
        "name": "analyze_plot",
        "description": (
            "Analyze a chart or graph image sent by the user. "
            "Use when the user sends a chart image and asks for analysis, "
            "data interpretation, trends, values, or insights from the chart. "
            "Do NOT use for generating new charts — use generate_plot for that."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "user_question": {
                    "type": "string",
                    "description": "The user's question about the chart.",
                },
            },
            "required": ["user_question"],
        },
    },
},
```

**Nota sobre o schema:** a tool `analyze_plot` só declara `user_question` como parâmetro — a imagem **não** é passada pelo LLM (o LLM não tem acesso a ela diretamente). A extração da imagem das mensagens acontece no `chat/agent.py`, como descrito a seguir.

### Guidance em `TOOL_USE_GUIDANCE`

Adicione instruções em linguagem natural para orientar o LLM quando usar (e quando **não** usar) a tool:

```python
TOOL_USE_GUIDANCE = (
    "Use tools only when they materially improve the answer.\n\n"
    "Chart analysis:\n"
    "- Use analyze_plot when the user sends a chart image and asks about its content, data, or trends.\n"
    "- Do not use analyze_plot to generate new charts — use generate_plot for that.\n\n"
    ...
)
```

---

## Passo 7 — Extração de imagem no `chat/agent.py`

Para tools que precisam de imagem, o `chat/agent.py` é responsável por extrair o base64 das mensagens **antes** de delegar ao coordinator. Isso mantém o coordinator agnóstico em relação ao formato das mensagens do chat.

### `_extract_image_from_messages`

Percorre as mensagens em ordem reversa e extrai `(base64, mimeType, originalName)` da imagem mais recente:

```python
def _extract_image_from_messages(messages: list) -> tuple[str, str, str]:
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
```

### `_build_coordinator_request`

Quando a tool chamada é `analyze_plot`, injeta os dados de imagem em `tool_params`:

```python
def _build_coordinator_request(request, tool_call, parsed_args) -> CoordinatorRunRequest:
    if tool_call["name"] == "analyze_plot":
        b64, mime, name = _extract_image_from_messages(request.context.messages)
        parsed_args = {**parsed_args, "base64Content": b64, "mimeType": mime, "originalName": name}

    return CoordinatorRunRequest(
        request_id=request.request_id,
        tool=_map_tool_name_to_coordinator(tool_call["name"]),
        tool_params=parsed_args,
        ...
    )
```

### `_TOOL_INTENT_HINTS`

Adicione termos que indicam intenção de usar a tool. Esses hints evitam que o sistema desabilite tools para mensagens curtas ou conversacionais quando o usuário menciona gráficos:

```python
_TOOL_INTENT_HINTS = (
    ...
    "analise",
    "analisa",
    "interprete",
    "interpreta",
    "o que mostra",
    "extraia os dados",
    "leia o gráfico",
)
```

---

## Passo 8 — Integração no Coordinator

### `coordinator/contracts.py` — adicionar ao `CoordinatorTool`

Adicione o nome da nova tool ao `Literal`:

```python
CoordinatorTool = Literal[
    "generate_plot",
    "analyze_plot",   # <- adicionado
    "web_search",
    ...
]
```

### `coordinator/agent.py` — `_get_tool_user_prompt`

Adicione um case para informar ao LLM como extrair parâmetros quando não há `tool_params` (ex: chamada direta ao endpoint do coordinator sem passar pelo chat):

```python
elif tool == "analyze_plot":
    return (
        'Return: {"user_question": "<question about the chart>"}\n'
        f"User message: {user_message}"
    )
```

### `coordinator/agent.py` — case em `run_coordinator`

Adicione o roteamento para o especialista. Note o **import lazy** dentro do case:

```python
elif tool == "analyze_plot":
    from plot_analysis.contracts import PlotAnalysisTarget
    from plot_analysis.service import run_plot_analysis_agent

    base64_content = tool_input.get("base64Content", "")
    if not base64_content:
        return {
            "success": False,
            "message": "Nenhuma imagem de gráfico encontrada. Por favor envie uma imagem de gráfico.",
        }
    att = next(iter(request.context.attachments), None)
    target = PlotAnalysisTarget(
        attachment_id=att.id if att else "unknown",
        original_name=tool_input.get("originalName") or (att.name if att else "chart.png"),
        mime_type=tool_input.get("mimeType") or (att.mime_type if att else "image/png"),
        message_id=None,
        base64_content=base64_content,
    )
    user_q = tool_input.get("user_question") or request.user_message
    result = await run_plot_analysis_agent(
        user_q, target=target, preferred_provider=request.ai_provider, override=override,
    )
    return result.model_dump(by_alias=True, exclude_none=True)
```

**Atenção ao mock nos testes do coordinator:** como o import de `run_plot_analysis_agent` é **local/lazy** (feito dentro do `elif tool == "analyze_plot":`), o patch deve apontar para o caminho do módulo original, não para `coordinator.agent`:

```python
# CORRETO — patch no módulo de origem
with patch("plot_analysis.service.run_plot_analysis_agent", new_callable=AsyncMock) as mock_specialist:
    ...

# ERRADO — o import local no coordinator não seria interceptado
with patch("coordinator.agent.run_plot_analysis_agent", new_callable=AsyncMock) as mock_specialist:
    ...
```

---

## Passo 9 — `pyproject.toml`

Adicione o diretório de testes à lista `testpaths` para que o pytest os descubra:

```toml
[tool.pytest.ini_options]
testpaths = [
  "tests",
  "web/tests",
  "weather/tests",
  "browser/tests",
  "image_search/tests",
  "plot/tests",
  "coordinator/tests",
  "chat/tests",
  "shared/tests",
  "plot_analysis/tests",  # <- adicionado
]
pythonpath = ["."]
```

---

## Checklist de criação de um novo agente

- [ ] Verificar se há código duplicável em `shared/utils.py` — extrair se sim
- [ ] Criar `<agente>/__init__.py` (vazio)
- [ ] Criar `<agente>/contracts.py` com `AliasedModel` e todos os modelos de input/output
- [ ] Escrever `<agente>/tests/test_contracts.py` (testes de serialização e defaults)
- [ ] Escrever `<agente>/tests/test_<agente>.py` (testes do service com mock do LLM)
- [ ] Implementar `<agente>/service.py` com `_fallback_output`, função LLM interna e `run_<agente>_agent`
- [ ] Adicionar endpoint em `app.py` com `response_model_by_alias=True` e `response_model_exclude_none=True`
- [ ] Adicionar schema em `CHAT_TOOL_DEFINITIONS` em `shared/tool_definitions.py`
- [ ] Adicionar guidance em `TOOL_USE_GUIDANCE` em `shared/tool_definitions.py`
- [ ] Adicionar nome da tool ao `CoordinatorTool` Literal em `coordinator/contracts.py`
- [ ] Adicionar case em `_get_tool_user_prompt` em `coordinator/agent.py`
- [ ] Adicionar case em `run_coordinator` em `coordinator/agent.py` (import lazy)
- [ ] Se a tool precisar de imagem: adicionar extração em `_build_coordinator_request` em `chat/agent.py`
- [ ] Adicionar hints de intenção à tupla `_TOOL_INTENT_HINTS` em `chat/agent.py`
- [ ] Adicionar `"<agente>/tests"` a `testpaths` em `pyproject.toml`
- [ ] Executar `pytest` e garantir que todos os testes passam
