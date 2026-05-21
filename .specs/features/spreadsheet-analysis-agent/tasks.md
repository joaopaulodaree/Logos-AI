# Tasks: Spreadsheet Analysis Agent

**Feature:** spreadsheet-analysis-agent  
**Branch:** feature/spreadsheet-analysis-agent  
**Updated:** 2026-05-19  

---

## Task Summary

| # | Task | Status | Files |
|---|------|--------|-------|
| T1 | Adicionar dependência `openpyxl` | ⏳ Pending | `requirements.txt`, `pyproject.toml` |
| T2 | Criar skeleton do módulo | ⏳ Pending | `spreadsheet_analysis/__init__.py`, `tests/__init__.py` |
| T3 | Implementar contracts | ⏳ Pending | `spreadsheet_analysis/contracts.py` |
| T4 | Escrever testes (TDD red) | ⏳ Pending | `tests/test_contracts.py`, `tests/test_service.py` |
| T5 | Implementar service | ⏳ Pending | `spreadsheet_analysis/service.py` |
| T6 | Adicionar endpoint FastAPI | ⏳ Pending | `app.py` |
| T7 | Adicionar roteamento no coordinator | ⏳ Pending | `coordinator/agent.py` |
| T8 | Adicionar tool definition | ⏳ Pending | `shared/tool_definitions.py` |
| T9 | Atualizar chat agent | ⏳ Pending | `chat/agent.py` |
| T10 | Registrar pacote no pyproject.toml | ⏳ Pending | `pyproject.toml` |
| T11 | Handler TypeScript | ⏳ Pending | `backend/src/tools/` |
| T12 | Rodar suite completa de testes | ⏳ Pending | — |

---

## Task Details

### T1 — Dependência `openpyxl`

`openpyxl` é necessário para `pandas.read_excel()` ler arquivos `.xlsx`. Não está em `requirements.txt` nem `pyproject.toml`.

**Arquivos:**
- `agents/requirements.txt` → adicionar linha `openpyxl`
- `agents/pyproject.toml` → adicionar `"openpyxl"` em `dependencies`

**Done when:** `pip show openpyxl` retorna versão; `import openpyxl` não lança ImportError.

---

### T2 — Skeleton do módulo

**Arquivos a criar:**
- `agents/spreadsheet_analysis/__init__.py` (vazio)
- `agents/spreadsheet_analysis/tests/__init__.py` (vazio)

**Done when:** `from spreadsheet_analysis import *` não lança ImportError.

---

### T3 — Contracts

Models Pydantic com `AliasedModel` (camelCase via `to_camel`):

| Classe | Campos principais |
|--------|------------------|
| `SpreadsheetAnalysisTarget` | `attachment_id`, `original_name`, `mime_type`, `message_id`, `base64_content` |
| `SpreadsheetAnalysisInput` | `user_question`, `target` |
| `SpreadsheetDataPoint` | `label`, `value` |
| `SpreadsheetAnalysisOutput` | `success`, `message`, `row_count`, `column_count`, `columns`, `summary`, `data_points`, `insights`, `suggestions`, `available_sheets`, `confidence` |
| `SpreadsheetAnalysisRunRequest` | `request_id`, `input`, `ai_provider`, `ai_config` |
| `SpreadsheetAnalysisRunResponse` | `output` |

`SpreadsheetConfidence = Literal["low", "medium", "high"]`

**Done when:** `contracts.py` importa sem erro; todos os modelos serializam em camelCase.

---

### T4 — Testes (TDD — escrever ANTES da implementação do service)

**`test_contracts.py`** (~8 testes):
- Alias camelCase correto em `target` (ex: `attachmentId`, `base64Content`)
- Alias camelCase em `input` (`userQuestion`)
- Campos opcionais com defaults corretos (`suggestions=[]`, `available_sheets=[]`, `confidence="low"`)
- `model_dump(by_alias=True)` retorna chaves camelCase
- `SpreadsheetAnalysisRunResponse` serializa corretamente

**`test_service.py`** (~14 testes):
- `_parse_file` com CSV sintético em base64 retorna DataFrame correto
- `_parse_file` com XLSX sintético (1 aba) retorna DataFrame correto
- `_parse_file` com XLSX multi-aba: retorna primeira aba + `available_sheets` com todas
- `_extract_stats` com DataFrame numérico retorna sum, mean, min, max, count corretos
- `_extract_stats` com DataFrame sem colunas numéricas retorna dict vazio
- `_auto_summary_output` sem pergunta retorna `summary` preenchido + `suggestions` com ≥3 itens
- `_auto_summary_output` preenche `row_count`, `column_count`, `columns`
- `_fallback_output` retorna `success=False` com mensagem clara
- `run_spreadsheet_analysis_agent` sem provider retorna fallback (sem mock LLM)
- `run_spreadsheet_analysis_agent` com pergunta vazia retorna auto-summary (sem mock LLM)
- `run_spreadsheet_analysis_agent` com LLM mockado retorna output populado
- `run_spreadsheet_analysis_agent` com LLM lançando exceção retorna `success=False`
- Normalização de confidence: valores inválidos caem em `"low"`
- `_build_context` gera string legível com schema + stats

**Done when:** todos os testes rodam e **falham** (red phase).

---

### T5 — Service (`service.py`)

Implementar todas as funções do design:

1. **`_parse_file(target)`** — decodifica base64, detecta formato por `mime_type`/extensão, retorna `(DataFrame, available_sheets: list[str])`
2. **`_extract_stats(df)`** — para colunas numéricas: sum, mean, min, max, count. Retorna `dict[str, dict]`
3. **`_build_context(df, stats, available_sheets)`** — string com: schema (coluna+dtype+nulls), 5 primeiras linhas como tabela, stats numéricas
4. **`_build_system_prompt()`** — persona de analista de dados, instrução de retornar JSON com `message`, `data_points`, `insights`, `suggestions`, `confidence`
5. **`_auto_summary_output(df, stats, available_sheets)`** — constrói `SpreadsheetAnalysisOutput` sem LLM (para `user_question` vazio)
6. **`_analyze_with_llm(input, config)`** — chama `AsyncOpenAI`, parseia JSON da resposta
7. **`_fallback_output(target)`** — output para sem AI provider
8. **`run_spreadsheet_analysis_agent(user_question, target, preferred_provider, override)`** — entry point público

**Regras de negócio:**
- Se `user_question.strip() == ""` → chamar `_auto_summary_output` (sem LLM)
- Se `config is None` → chamar `_fallback_output`
- Exceções do LLM → `success=False` com mensagem amigável
- `available_sheets` populado para `.xlsx`; vazio para `.csv`
- Quando `available_sheets` tem >1 aba, `message` menciona que apenas a primeira foi analisada

**Done when:** todos os testes de T4 passam (green phase).

---

### T6 — Endpoint FastAPI

Em `agents/app.py`, adicionar:

```python
from spreadsheet_analysis.contracts import SpreadsheetAnalysisRunRequest, SpreadsheetAnalysisRunResponse
from spreadsheet_analysis.service import run_spreadsheet_analysis_agent

@app.post("/agents/spreadsheet-analysis/run", response_model=SpreadsheetAnalysisRunResponse)
async def spreadsheet_analysis_run(request: SpreadsheetAnalysisRunRequest):
    override = _extract_override(request.ai_config)   # padrão já existe no app.py
    output = await run_spreadsheet_analysis_agent(
        user_question=request.input.user_question,
        target=request.input.target,
        preferred_provider=request.ai_provider,
        override=override,
    )
    return SpreadsheetAnalysisRunResponse(output=output)
```

**Done when:** `POST /agents/spreadsheet-analysis/run` com payload válido retorna 200.

---

### T7 — Coordinator routing

Em `agents/coordinator/agent.py`, adicionar case `analyze_spreadsheet` no switch de tools (mesmo padrão de `analyze_plot` e `analyze_stock_chart`):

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

**Done when:** coordinator roteia `analyze_spreadsheet` sem erro; testes do coordinator continuam passando.

---

### T8 — Tool definition

Em `agents/shared/tool_definitions.py`, adicionar `analyze_spreadsheet` à lista `CHAT_TOOL_DEFINITIONS`:

```python
{
    "name": "analyze_spreadsheet",
    "description": (
        "Analisa uma planilha (.xlsx ou .csv) e responde perguntas sobre seus dados. "
        "Suporta soma, média, mínimo, máximo, contagem e percentual. "
        "Se nenhuma pergunta específica for feita, retorna um resumo automático da planilha."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "userQuestion": {"type": "string", "description": "Pergunta do usuário sobre os dados"},
            "target": {
                "type": "object",
                "properties": {
                    "attachmentId": {"type": "string"},
                    "originalName": {"type": "string"},
                    "mimeType": {"type": "string"},
                    "messageId": {"type": ["string", "null"]},
                    "base64Content": {"type": "string"},
                },
                "required": ["attachmentId", "originalName", "mimeType", "base64Content"],
            },
        },
        "required": ["userQuestion", "target"],
    },
}
```

Atualizar `TOOL_USE_GUIDANCE` para incluir `analyze_spreadsheet`.

**Done when:** tool aparece em `CHAT_TOOL_DEFINITIONS`; guidance menciona planilhas.

---

### T9 — Chat agent

Em `agents/chat/agent.py`, três mudanças:

1. Adicionar `analyze_spreadsheet` ao `CHAT_TOOL_DEFINITIONS` (importar de `shared/tool_definitions.py`)
2. Adicionar keywords de planilha ao `_TOOL_INTENT_HINTS` (ex: `".xlsx"`, `".csv"`, `"planilha"`, `"tabela"`, `"excel"`)
3. Adicionar `analyze_spreadsheet` à condição de file-injection em `_build_coordinator_request` (quando o attachment for `.xlsx`/`.csv`)

**Done when:** chat agent reconhece planilhas e inclui `analyze_spreadsheet` no schema de tools.

---

### T10 — pyproject.toml

Dois ajustes:
1. Adicionar `"spreadsheet_analysis*"` à lista `include` em `[tool.setuptools.packages.find]`
2. Adicionar `"spreadsheet_analysis/tests"` a `testpaths` (se existir essa config)

**Done when:** `pip install -e .` reconhece o pacote; pytest descobre os testes.

---

### T11 — Handler TypeScript

Em `backend/src/tools/` (seguir o padrão dos handlers existentes de `analyze_plot`/`analyze_stock_chart`):

1. Criar (ou adicionar ao arquivo de tools existente) handler para `analyze_spreadsheet`
2. Handler: recebe `tool_input`, busca attachment por `attachmentId`, popula `base64Content`, faz POST para `http://agents:8000/agents/spreadsheet-analysis/run`
3. Retornar resultado como string JSON para o chat agent

**Done when:** tool TypeScript existe e é chamada corretamente; testes TypeScript (se houver) passam.

---

### T12 — Suite de testes

```bash
cd agents && .venv/bin/pytest --tb=short -q
```

**Alvo:** 152 (pre-existing) + ~22 novos = **~174 testes passando**.

---

## Gate Final

```bash
cd agents && .venv/bin/pytest --tb=short -q
# Esperado: ~174 passed, 0 failed
```

---

## Ordem de Execução Recomendada

```
T1 → T2 → T3 → T4 (red) → T5 (green) → T6 → T7 → T8 → T9 → T10 → T11 → T12
```

T1 deve vir primeiro (openpyxl necessário para T4/T5 funcionarem).  
T4 deve ser commitado no estado "red" para evidenciar TDD.  
T11 (TypeScript) pode ser feito em paralelo com T6–T10 se houver dois contextos disponíveis.
