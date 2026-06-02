# Tasks: PDF Analysis Agent

**Feature:** pdf-analysis-agent  
**Design:** `.specs/features/pdf-analysis-agent/design.md`  
**Branch:** main  
**Status:** Pending  
**Updated:** 2026-05-29  

---

## Task Summary

| # | Task | Status | Files | Tests |
|---|------|--------|-------|-------|
| T1 | Skeleton + contracts + pyproject | ⏳ Pending | `pdf_analysis/__init__.py`, `contracts.py`, `tests/__init__.py`, `pyproject.toml` | `test_contracts.py` (5) |
| T2 | Service: chunk_text + parse + agent | ⏳ Pending | `pdf_analysis/service.py` | `test_service.py` (7) |
| T3 | Coordinator routing (analyze_pdf) | ⏳ Pending | `coordinator/agent.py` | `coordinator/tests/test_agent.py` (+2) |
| T4 | Tool registration (tool_definitions) | ⏳ Pending | `shared/tool_definitions.py` | none |

---

## Execution Plan

### Phase 1 — Foundation (Sequential)

T1 cria os contratos que T2, T3 e T4 dependem.

```
T1
```

### Phase 2 — Core (Parallel)

T2, T3 e T4 dependem apenas de T1 e não tocam nos mesmos arquivos entre si.

```
     ┌── T2 [P] ── (service + test_service)
T1 ──┼── T3 [P] ── (coordinator + coordinator tests)
     └── T4 [P] ── (tool_definitions)
```

---

## Task Details

---

### T1 — Skeleton + contracts + pyproject

**What:** Criar estrutura do módulo `pdf_analysis` com contratos Pydantic e atualizar `pyproject.toml`.  
**Where:**
- `agents/pdf_analysis/__init__.py` (vazio)
- `agents/pdf_analysis/tests/__init__.py` (vazio)
- `agents/pdf_analysis/contracts.py`
- `agents/pdf_analysis/tests/test_contracts.py`
- `agents/pyproject.toml` (modificar)

**Depends on:** None  
**Requirement:** PDF-01 (estrutura), PDF-08 (camelCase)

**contracts.py — estrutura completa:**

```python
from __future__ import annotations
from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel

class AliasedModel(BaseModel):
    model_config = ConfigDict(populate_by_name=True, alias_generator=to_camel)

class PdfAnalysisTarget(AliasedModel):
    attachment_id: str
    original_name: str
    extracted_text: str

class PdfAnalysisInput(AliasedModel):
    user_question: str
    target: PdfAnalysisTarget

class PdfCitedExcerpt(AliasedModel):
    chunk_id: int
    text: str

class PdfAnalysisOutput(AliasedModel):
    success: bool
    message: str
    cited_excerpts: list[PdfCitedExcerpt] = []
    document_name: str | None = None
    total_chunks: int | None = None
    chunks_cited: int | None = None
    warning: str | None = None
```

**pyproject.toml — mudanças:**

Em `[tool.setuptools.packages.find]` → adicionar `"pdf_analysis*"` à lista `include`.

Em `[tool.pytest.ini_options]` → adicionar `"pdf_analysis/tests"` à lista `testpaths`.

**test_contracts.py — 5 testes (TDD: escrever primeiro, depois T1 passa):**

```python
# 1. PdfAnalysisOutput.model_dump(by_alias=True) tem chaves camelCase corretas
#    assert "citedExcerpts" in dump, "documentName" in dump, "totalChunks" in dump
# 2. cited_excerpts padrão é []
# 3. warning padrão é None
# 4. PdfCitedExcerpt serializa chunk_id → chunkId
# 5. PdfAnalysisTarget valida via camelCase (attachmentId, originalName, extractedText)
```

**Done when:**
- [ ] `from pdf_analysis.contracts import PdfAnalysisOutput, PdfCitedExcerpt, PdfAnalysisTarget` sem ImportError
- [ ] `PdfAnalysisOutput(success=True, message="ok").model_dump(by_alias=True)` contém `citedExcerpts`, `documentName`, `totalChunks`
- [ ] `pytest agents/pdf_analysis/tests/test_contracts.py` → 5 passed
- [ ] `pytest` geral não quebra outros testes (pyproject.toml atualizado corretamente)
- [ ] Test count: 5 testes novos, 0 deletados

**Tests:** unit  
**Gate:** `cd agents && python -m pytest pdf_analysis/tests/test_contracts.py -v`

---

### T2 — Service: chunk_text + parse_cited_chunks + run_pdf_analysis_agent [P]

**What:** Implementar a lógica completa do agente PDF em `service.py`.  
**Where:**
- `agents/pdf_analysis/service.py`
- `agents/pdf_analysis/tests/test_service.py`

**Depends on:** T1  
**Requirement:** PDF-01, PDF-02, PDF-03, PDF-04, PDF-05

**service.py — interfaces completas:**

```python
# chunk_text
def chunk_text(text: str, size: int = 1000, overlap: int = 100) -> list[str]:
    assert size > overlap, f"size ({size}) must be > overlap ({overlap})"
    # sliding window: advance = size - overlap
    # última iteração pode retornar chunk menor que size (slice behavior)

# parse_cited_chunks
def parse_cited_chunks(response: str, total: int) -> tuple[str, list[int]]:
    # regex: r'CITED_CHUNKS:\s*([\d,\s]+)'
    # se não encontrar → return (response.strip(), [])
    # ids = [int(x) for x in match.group(1).split(',') if x.strip().isdigit()]
    # valid_ids = [i for i in ids if 0 <= i < total]
    # message = response[:match.start()].strip()

# run_pdf_analysis_agent (async)
async def run_pdf_analysis_agent(
    user_question: str,
    target: PdfAnalysisTarget,
    preferred_provider: str,
    override: UserAiConfigOverride | None,
) -> PdfAnalysisOutput:
    # 1. chunk_text → truncar a MAX_CHUNKS=100
    # 2. numbered chunks com [Chunk N] header
    # 3. system prompt com instrução CITED_CHUNKS:
    # 4. AsyncOpenAI completion
    # 5. parse_cited_chunks(response, len(chunks))
    # 6. build cited_excerpts, warning, return PdfAnalysisOutput
```

**System prompt:**

```
Você é um assistente especializado em análise de documentos.
Responda a pergunta do usuário baseado APENAS no documento fornecido.
No final da sua resposta, liste os IDs dos chunks usados como:
CITED_CHUNKS: 0,3,7
```

**test_service.py — 7 testes (TDD: escrever antes):**

```python
# chunk_text
# 1. texto de 2000 chars → 3 chunks com size=1000, overlap=100
# 2. texto < size → 1 chunk
# 3. texto vazio → 0 ou 1 chunk vazio (verificar comportamento)
# 4. size <= overlap → AssertionError

# parse_cited_chunks
# 5. tag presente → (message, [0,3,7])
# 6. tag ausente → (response, [])
# 7. ids fora do range → filtrados (ex: total=5, ids=[0,99] → [0])
```

**Done when:**
- [ ] `chunk_text("x" * 2000, size=1000, overlap=100)` retorna lista de 3 strings
- [ ] `chunk_text("short", size=1000, overlap=100)` retorna lista com 1 string
- [ ] `chunk_text("x", size=5, overlap=5)` levanta `AssertionError`
- [ ] `parse_cited_chunks("resposta\nCITED_CHUNKS: 0,3", total=5)` retorna `("resposta", [0, 3])`
- [ ] `parse_cited_chunks("sem tag", total=5)` retorna `("sem tag", [])`
- [ ] `parse_cited_chunks("r\nCITED_CHUNKS: 0,99", total=5)` retorna `("r", [0])`
- [ ] `pytest agents/pdf_analysis/tests/test_service.py` → 7 passed
- [ ] Test count: 7 testes novos, 0 deletados

**Tests:** unit  
**Gate:** `cd agents && python -m pytest pdf_analysis/tests/test_service.py -v`

---

### T3 — Coordinator routing: analyze_pdf [P]

**What:** Adicionar suporte a `tool: "analyze_pdf"` no coordinator — user prompt extraction + routing.  
**Where:**
- `agents/coordinator/agent.py` (modificar)
- `agents/coordinator/tests/test_agent.py` (adicionar 2 testes)

**Depends on:** T1  
**Requirement:** PDF-06 (erro sem texto), PDF-08 (camelCase via model_dump)

**coordinator/agent.py — 2 blocos a adicionar:**

1. Em `_get_tool_user_prompt()`:
```python
elif tool == "analyze_pdf":
    return (
        'Return: {"user_question": "<question about the PDF document>"}\n'
        f"User message: {user_message}"
    )
```

2. Em `run_coordinator()` (no bloco de routing, após `analyze_spreadsheet`):
```python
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
    result = await run_pdf_analysis_agent(
        tool_input.get("user_question", request.user_message),
        target=target,
        preferred_provider=request.ai_provider,
        override=override,
    )
    return result.model_dump(by_alias=True, exclude_none=True)
```

**test_agent.py — 2 testes a adicionar (TDD: escrever antes):**

```python
# TestAnalyzePdf (nova classe)
# 1. sem attachment PDF → {"success": False, "message": "Nenhum PDF encontrado..."}
# 2. PDF com extracted_text=None → {"success": False, "message": "Nenhum PDF encontrado..."}

# Padrão de mock: patch("coordinator.agent.run_pdf_analysis_agent")
# CoordinatorAttachment(id="a", name="doc.pdf", mime_type="application/pdf",
#                       size_bytes=100, extracted_text=None, processing_status="ready")
```

**Done when:**
- [ ] `_get_tool_user_prompt(request_with_analyze_pdf)` retorna string com `"user_question"`
- [ ] Coordinator com attachment sem `extracted_text` retorna `{"success": False, ...}`
- [ ] Coordinator sem attachment PDF retorna `{"success": False, ...}`
- [ ] `pytest agents/coordinator/tests/test_agent.py` → todos passam (existentes + 2 novos)
- [ ] Test count: 2 testes novos, 0 deletados

**Tests:** unit  
**Gate:** `cd agents && python -m pytest coordinator/tests/test_agent.py -v`

---

### T4 — Tool registration: CHAT_TOOL_DEFINITIONS + TOOL_USE_GUIDANCE [P]

**What:** Registrar `analyze_pdf` em `shared/tool_definitions.py` para que o LLM do chat agent saiba quando e como usar a tool.  
**Where:**
- `agents/shared/tool_definitions.py` (modificar)

**Depends on:** T1  
**Requirement:** PDF-07

**TOOL_USE_GUIDANCE — adicionar linha:**

Após a linha de `analyze_spreadsheet`:
```python
"- analyze_pdf: user sends a PDF file and asks questions about its content. "
"Call analyze_pdf ONLY — do NOT combine with web_search.\n"
```

**CHAT_TOOL_DEFINITIONS — adicionar dict:**

```python
{
    "type": "function",
    "function": {
        "name": "analyze_pdf",
        "description": (
            "Analyze a PDF document and answer questions about its content. "
            "Returns a response with cited excerpts showing which parts of the "
            "document the answer came from. "
            "Call analyze_pdf ONLY when the user has uploaded a PDF and asks "
            "about its content — do NOT combine with web_search."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "user_question": {
                    "type": "string",
                    "description": "The user's question about the PDF content.",
                },
            },
            "required": ["user_question"],
        },
    },
},
```

**Posição:** Após o dict de `analyze_spreadsheet` na lista.

**Done when:**
- [ ] `from shared.tool_definitions import CHAT_TOOL_DEFINITIONS` contém dict com `name: "analyze_pdf"`
- [ ] `"analyze_pdf"` aparece em `TOOL_USE_GUIDANCE`
- [ ] `python -c "from shared.tool_definitions import CHAT_TOOL_DEFINITIONS; print(len(CHAT_TOOL_DEFINITIONS))"` retorna N+1 (onde N é o count atual)
- [ ] Nenhum teste existente quebra

**Tests:** none (configuração — sem lógica testável de forma isolada)  
**Gate:** `cd agents && python -c "from shared.tool_definitions import CHAT_TOOL_DEFINITIONS; [print(t['function']['name']) for t in CHAT_TOOL_DEFINITIONS]"` → inclui `analyze_pdf`

---

## Parallel Execution Map

```
Phase 1 (Sequential — foundation):
  T1 (contracts + pyproject + test_contracts)

Phase 2 (Parallel — todos dependem de T1, nenhum do outro):
  ├── T2 [P]  pdf_analysis/service.py + test_service.py
  ├── T3 [P]  coordinator/agent.py + coordinator tests
  └── T4 [P]  shared/tool_definitions.py
```

**Notas de paralelismo:**
- T2 toca só `pdf_analysis/` → sem conflito com T3 e T4
- T3 toca só `coordinator/` → sem conflito com T2 e T4
- T4 toca só `shared/tool_definitions.py` → sem conflito com T2 e T3
- Todos marcados `[P]` — testes são independentes (pytest paths separados)

---

## Task Granularity Check

| Task | Escopo | Status |
|---|---|---|
| T1: Skeleton + contracts + pyproject | 3 arquivos novos + 1 modificação + 1 test file | ✅ Coeso (fundação do módulo, indivisível) |
| T2: Service completo + testes | 1 arquivo novo + 1 test file | ✅ Granular |
| T3: Coordinator routing + testes | 1 arquivo modificado + 1 test file (adição) | ✅ Granular |
| T4: Tool definitions | 1 arquivo modificado (2 blocos) | ✅ Granular |

---

## Diagram-Definition Cross-Check

| Task | Depends on (body) | Diagrama mostra | Status |
|---|---|---|---|
| T1 | None | Raiz do grafo | ✅ Match |
| T2 | T1 | T1 → T2 | ✅ Match |
| T3 | T1 | T1 → T3 | ✅ Match |
| T4 | T1 | T1 → T4 | ✅ Match |

T2, T3, T4 marcados `[P]` — nenhum depende dos outros nessa fase. ✅

---

## Test Co-location Validation

| Task | Camada criada/modificada | Matrix exige | Task diz | Status |
|---|---|---|---|---|
| T1 | contracts.py (modelos Pydantic) | unit | unit (test_contracts.py, 5 testes) | ✅ OK |
| T2 | service.py (lógica de negócio) | unit | unit (test_service.py, 7 testes) | ✅ OK |
| T3 | coordinator/agent.py (routing) | unit | unit (test_agent.py +2 testes) | ✅ OK |
| T4 | tool_definitions.py (config) | none | none | ✅ OK |

---

## Requirement Traceability

| Req ID | Task | Coberto por |
|---|---|---|
| PDF-01 (chunking) | T2 | `chunk_text()` + test_service tests 1-3 |
| PDF-02 (LLM prompt) | T2 | `run_pdf_analysis_agent()` system prompt |
| PDF-03 (parse_cited_chunks) | T2 | `parse_cited_chunks()` + test_service tests 5-7 |
| PDF-04 (fallback warning) | T2 | `run_pdf_analysis_agent()` warning logic |
| PDF-05 (truncagem > 100 chunks) | T2 | `MAX_CHUNKS = 100` + `truncated` logic |
| PDF-06 (coordinator error) | T3 | `run_coordinator()` + test_agent tests 1-2 |
| PDF-07 (tool registration) | T4 | `CHAT_TOOL_DEFINITIONS` + `TOOL_USE_GUIDANCE` |
| PDF-08 (camelCase) | T1 | `AliasedModel` + test_contracts tests 1,4,5 |

**Coverage:** 8/8 requirements cobertos ✅

---

## Commit Messages

```
T1: feat(pdf-analysis): add contracts module and update pyproject.toml
T2: feat(pdf-analysis): implement chunk_text, parse_cited_chunks, and agent service
T3: feat(coordinator): add analyze_pdf routing and tests
T4: feat(tool-defs): register analyze_pdf tool in chat agent
```
