# Design: Spreadsheet Analysis Agent

**Feature ID:** spreadsheet-analysis-agent  
**Last Updated:** 2026-05-19  

---

## Arquitetura Geral

O agente segue o mesmo padrão dos demais especialistas (`plot_analysis`, `stock_chart_analysis`):

```
Frontend → TypeScript → POST /agents/spreadsheet-analysis/run
                                  ↓
                     agents/spreadsheet_analysis/service.py
                          ↓               ↓
                       pandas          AsyncOpenAI
                    (parse + stats)   (LLM reasoning)
```

A diferença-chave em relação aos agentes de visão: **o LLM não "vê" o arquivo diretamente**. Em vez disso, o serviço extrai um resumo estruturado dos dados (colunas, tipos, estatísticas pré-computadas, amostra) e envia esse resumo como texto para o LLM, que interpreta a pergunta e compõe a resposta. Isso é mais seguro, mais barato (menos tokens de imagem) e funciona com qualquer modelo de linguagem.

---

## Estratégia de Análise ("Stats-First LLM")

```
base64_content
      ↓
 _parse_file()         ← pandas: decodifica base64 → DataFrame
      ↓
 _extract_stats()      ← pandas: shape, dtypes, nunique, totais, médias, min, max
      ↓
 _build_context()      ← monta texto: schema + primeiras 5 linhas + stats completas
      ↓
 LLM (AsyncOpenAI)     ← recebe context + user_question → retorna JSON
      ↓
 _parse_llm_response() ← extrai message, data_points, insights, suggestions, confidence
      ↓
 SpreadsheetOutput
```

**Por que não gerar código pandas?** Executar código gerado pelo LLM introduz riscos de segurança e é difícil de testar. A abordagem "stats-first" pré-computa tudo com pandas de forma determinística e deixa o LLM apenas interpretar os números — mais seguro, mais previsível e testável sem mock de LLM para a maioria dos cenários.

---

## Módulo `agents/spreadsheet_analysis/`

### `contracts.py`

```python
SpreadsheetConfidence = Literal["low", "medium", "high"]

class SpreadsheetAnalysisTarget(AliasedModel):
    attachment_id: str
    original_name: str
    mime_type: str   # "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" | "text/csv"
    message_id: str | None = None
    base64_content: str

class SpreadsheetAnalysisInput(AliasedModel):
    user_question: str   # pode ser vazio → auto-summary mode
    target: SpreadsheetAnalysisTarget

class SpreadsheetDataPoint(AliasedModel):
    label: str
    value: str

class SpreadsheetAnalysisOutput(AliasedModel):
    success: bool
    message: str
    row_count: int | None = None
    column_count: int | None = None
    columns: list[str] = []
    summary: str | None = None
    data_points: list[SpreadsheetDataPoint] = []
    insights: list[str] = []
    suggestions: list[str] = []        # preenchido quando sem pergunta específica
    available_sheets: list[str] = []   # para .xlsx com múltiplas abas
    confidence: SpreadsheetConfidence = "low"

class SpreadsheetAnalysisRunRequest(AliasedModel):
    request_id: str
    input: SpreadsheetAnalysisInput
    ai_provider: str | None = None
    ai_config: dict | None = None

class SpreadsheetAnalysisRunResponse(AliasedModel):
    output: SpreadsheetAnalysisOutput
```

### `service.py` — Funções principais

| Função | Responsabilidade |
|--------|-----------------|
| `run_spreadsheet_analysis_agent(...)` | Entry point público; resolve provider, chama parse + stats + LLM |
| `_parse_file(target)` | Decodifica base64, detecta formato por `mime_type`, retorna `(DataFrame, available_sheets)` |
| `_extract_stats(df)` | Computa shape, dtypes, nunique, somas, médias, min, max para colunas numéricas |
| `_build_context(df, stats, available_sheets)` | Monta string de contexto: schema + 5 primeiras linhas + stats |
| `_build_system_prompt()` | Prompt do sistema com instruções para o LLM |
| `_analyze_with_llm(input, config)` | Chama AsyncOpenAI com context + user_question, parseia JSON |
| `_auto_summary_output(df, stats, available_sheets)` | Constrói output sem LLM quando `user_question` está vazio |
| `_fallback_output(target)` | Output de erro quando sem AI provider |

### Parsing de arquivo

```python
def _parse_file(target: SpreadsheetAnalysisTarget) -> tuple[pd.DataFrame, list[str]]:
    raw = base64.b64decode(target.base64_content)
    if "spreadsheetml" in target.mime_type or target.original_name.endswith(".xlsx"):
        xl = pd.ExcelFile(io.BytesIO(raw))
        available_sheets = xl.sheet_names
        df = xl.parse(0)          # sempre primeira aba (AD-SA-07)
    else:
        df = pd.read_csv(io.StringIO(raw.decode("utf-8", errors="replace")))
        available_sheets = []
    return df, available_sheets
```

### Prompt do sistema

O LLM recebe um JSON estruturado com:
- `schema`: lista de `{column, dtype, nunique, nulls}`
- `sample`: primeiras 5 linhas como lista de dicts
- `stats`: para cada coluna numérica: `{sum, mean, min, max, count}`
- `user_question`: pergunta do usuário

Retorna JSON:
```json
{
  "message": "string — resposta narrativa completa",
  "data_points": [{"label": "...", "value": "..."}],
  "insights": ["..."],
  "suggestions": ["..."],
  "confidence": "low|medium|high"
}
```

---

## Nova Dependência Python

`openpyxl` — necessário para `pandas` ler `.xlsx`. Não está em `requirements.txt` nem `pyproject.toml`.

**Ação:** adicionar `openpyxl` em ambos os arquivos.

---

## Integração com o Coordinator

### `agents/coordinator/agent.py`

Adicionar case para `analyze_spreadsheet`:
```python
case "analyze_spreadsheet":
    from spreadsheet_analysis.service import run_spreadsheet_analysis_agent
    from spreadsheet_analysis.contracts import SpreadsheetAnalysisTarget
    target = SpreadsheetAnalysisTarget(**tool_input["target"])
    result = await run_spreadsheet_analysis_agent(
        user_question=tool_input.get("userQuestion", ""),
        target=target,
        preferred_provider=request.ai_provider,
        override=override,
    )
    return result.model_dump(by_alias=True)
```

### `agents/shared/tool_definitions.py`

Adicionar schema OpenAI para `analyze_spreadsheet`:
```python
{
    "name": "analyze_spreadsheet",
    "description": "Analisa uma planilha (.xlsx ou .csv) e responde perguntas sobre os dados...",
    "parameters": {
        "type": "object",
        "properties": {
            "userQuestion": {"type": "string"},
            "target": { ... }   # mesmo shape de PlotAnalysisTarget
        },
        "required": ["userQuestion", "target"]
    }
}
```

### `agents/chat/agent.py`

Adicionar `analyze_spreadsheet` ao `CHAT_TOOL_DEFINITIONS` e ao intent-gate (detectar quando o usuário envia arquivo `.xlsx`/`.csv`).

---

## Integração TypeScript

### `backend/src/tools/index.ts` (ou arquivo equivalente)

Adicionar handler para `analyze_spreadsheet` que:
1. Recebe o `tool_input` do chat agent Python
2. Busca o `attachment` pelo `attachmentId` no banco
3. Popula `base64Content`
4. Faz POST para `http://agents:8000/agents/spreadsheet-analysis/run`
5. Retorna o resultado

---

## `agents/app.py`

Adicionar endpoint:
```python
@app.post("/agents/spreadsheet-analysis/run")
async def spreadsheet_analysis_run(request: SpreadsheetAnalysisRunRequest):
    output = await run_spreadsheet_analysis_agent(
        user_question=request.input.user_question,
        target=request.input.target,
        preferred_provider=request.ai_provider,
        override=UserAiConfigOverride(...) if request.ai_config else None,
    )
    return SpreadsheetAnalysisRunResponse(output=output)
```

---

## `pyproject.toml` — registrar o pacote

Adicionar `spreadsheet_analysis*` na lista `include` do `[tool.setuptools.packages.find]`.

---

## Estrutura de Arquivos

```
agents/
├── spreadsheet_analysis/
│   ├── __init__.py
│   ├── contracts.py
│   ├── service.py
│   └── tests/
│       ├── __init__.py
│       ├── test_contracts.py
│       └── test_service.py
├── app.py                          ← novo endpoint
├── coordinator/agent.py            ← novo case
├── shared/tool_definitions.py      ← novo tool schema
├── chat/agent.py                   ← nova tool no CHAT_TOOL_DEFINITIONS
├── requirements.txt                ← + openpyxl
└── pyproject.toml                  ← + openpyxl + spreadsheet_analysis*

backend/src/tools/                  ← handler TypeScript (T8)
```
