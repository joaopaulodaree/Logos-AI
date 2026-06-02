# Design: PDF Analysis Agent

**Spec:** `.specs/features/pdf-analysis-agent/spec.md`  
**Status:** Approved  
**Last Updated:** 2026-05-29

---

## Architecture Overview

```
User message (chat)
        │
        ▼
┌─────────────────────────────┐
│  chat/agent.py              │
│  LLM with CHAT_TOOL_DEFS    │  ← T4: add "analyze_pdf" tool def + guidance
│  picks tool: "analyze_pdf"  │
└────────────┬────────────────┘
             │ run_coordinator(tool="analyze_pdf")
             ▼
┌─────────────────────────────┐
│  coordinator/agent.py       │
│  _get_tool_user_prompt()    │  ← T3: add analyze_pdf branch
│  run_coordinator()          │  ← T3: add elif tool == "analyze_pdf":
└────────────┬────────────────┘
             │ CoordinatorRunRequest.context.attachments
             │ (includes extracted_text from backend, max 30k chars)
             ▼
┌─────────────────────────────┐
│  pdf_analysis/service.py    │
│  chunk_text()               │  ← T2: split text into numbered chunks
│  run_pdf_analysis_agent()   │  ← T2: call LLM, parse CITED_CHUNKS
│  parse_cited_chunks()       │  ← T2: extract + validate chunk IDs
└────────────┬────────────────┘
             │ PdfAnalysisOutput
             ▼
┌─────────────────────────────┐
│  coordinator returns        │
│  result.model_dump(         │
│    by_alias=True,           │
│    exclude_none=True)       │
└─────────────────────────────┘
             │
             ▼
        Frontend Chat
        (citedExcerpts inline
         in assistant message)
```

**Data flow for `extracted_text`:**

```
PDF upload
   │
   ▼
backend/src/services/file-processing.service.ts
   PDFParse → cleanText → truncateAttachmentText(max=30_000 chars)
   → stored in attachments.extracted_text (DB)
   │
   ▼
backend/src/controllers/chat.controller.ts
   → enrichMessagesWithAttachments
   → chat agent receives attachments[].extractedText
   │
   ▼
chat/agent.py → CoordinatorContext.attachments
   → CoordinatorAttachment.extracted_text (str | None)
   │
   ▼
pdf_analysis/service.py
   → chunk_text(extracted_text, size=1000, overlap=100)
```

---

## Code Reuse Analysis

### Existing Components to Leverage

| Component | Location | How to Use |
|---|---|---|
| `AliasedModel` | Cada `contracts.py` local | Copiar mesma definição com `to_camel` alias_generator |
| `try_get_ai_provider_config_with_override` | `shared/ai_provider_config.py` | Import direto — resolve provider/model/key |
| `UserAiConfigOverride` | `shared/ai_provider_config.py` | Tipo do parâmetro `override` |
| `AsyncOpenAI` pattern | `spreadsheet_analysis/service.py` | Mesmo padrão de client + completion |
| Coordinator routing | `coordinator/agent.py` (linhas ~130-250) | Adicionar `elif tool == "analyze_pdf":` no bloco existente |
| CHAT_TOOL_DEFINITIONS | `shared/tool_definitions.py` | Adicionar dict à lista existente |

### Integration Points

| Sistema | Método |
|---|---|
| chat/agent.py | Nenhuma mudança — `_build_coordinator_request` já passa `tool_params` genérico |
| coordinator/agent.py | Adicionar 2 novos blocos (user_prompt + routing) |
| Backend attachment pipeline | Nenhuma mudança — `extracted_text` já populado para PDFs |

---

## Components

### T1: pdf_analysis/contracts.py

- **Purpose:** Tipos Pydantic para input/output do agente PDF com serialização camelCase
- **Location:** `agents/pdf_analysis/contracts.py`
- **Interfaces:**
  - `PdfAnalysisTarget(attachment_id, original_name, extracted_text)` — o documento a analisar
  - `PdfAnalysisInput(user_question, target)` — entrada do agente
  - `PdfCitedExcerpt(chunk_id, text)` — um trecho citado
  - `PdfAnalysisOutput(success, message, cited_excerpts, document_name, total_chunks, chunks_cited, warning)` — saída
- **Dependencies:** `pydantic`, `pydantic.alias_generators.to_camel`
- **Reuses:** Padrão idêntico de `spreadsheet_analysis/contracts.py`

```python
# AliasedModel (local — não em shared/models.py)
class AliasedModel(BaseModel):
    model_config = ConfigDict(
        populate_by_name=True,
        alias_generator=to_camel,
    )
```

### T2: pdf_analysis/service.py

- **Purpose:** Lógica de chunking, chamada ao LLM, parsing de cited_excerpts
- **Location:** `agents/pdf_analysis/service.py`
- **Interfaces:**
  - `chunk_text(text: str, size: int = 1000, overlap: int = 100) -> list[str]`
  - `parse_cited_chunks(response: str, total: int) -> tuple[str, list[int]]`
  - `run_pdf_analysis_agent(user_question, target, preferred_provider, override) -> PdfAnalysisOutput`
- **Dependencies:** `openai.AsyncOpenAI`, `shared.ai_provider_config`, `pdf_analysis.contracts`
- **Reuses:** Padrão de `spreadsheet_analysis/service.py` para client AsyncOpenAI

#### chunk_text — algoritmo

```
text: "AAAA...AAAA" (len=2000)
size=1000, overlap=100 → advance=900

i=0:    chunk[0] = text[0:1000]
i=900:  chunk[1] = text[900:1900]
i=1800: chunk[2] = text[1800:2800] → truncado ao len(text), chunk parcial OK

assert size > overlap  ← guard obrigatório (AD-PA-08)
```

#### parse_cited_chunks — algoritmo

```
response = "Resposta do LLM.\n\nCITED_CHUNKS: 0,3,7"

1. re.search(r'CITED_CHUNKS:\s*([\d,\s]+)', response)
2. Se não encontrar → return (response.strip(), [])
3. ids = [int(x) for x in match.group(1).split(',') if x.strip().isdigit()]
4. valid_ids = [i for i in ids if 0 <= i < total]  ← range check
5. message = response[:match.start()].strip()
6. return (message, valid_ids)
```

#### run_pdf_analysis_agent — fluxo

```
1. chunks = chunk_text(extracted_text)
2. truncated = len(chunks) > MAX_CHUNKS (=100)
3. chunks = chunks[:MAX_CHUNKS]
4. numbered = "[Chunk 0]\n...\n\n[Chunk 1]\n..."
5. system = "...responda com CITED_CHUNKS: 0,3,7 no final..."
6. LLM call → response
7. message, cited_ids = parse_cited_chunks(response, len(chunks))
8. cited_excerpts = [PdfCitedExcerpt(chunk_id=i, text=chunks[i]) for i in cited_ids]
9. warning = None
   if not cited_excerpts:
       warning = "Citações não disponíveis — resposta baseada no documento completo."
   elif truncated:
       warning = "Documento truncado a 100 chunks. Últimas seções não analisadas."
10. return PdfAnalysisOutput(
        success=True, message=message,
        cited_excerpts=cited_excerpts,
        document_name=target.original_name,
        total_chunks=len(chunks),
        chunks_cited=len(cited_excerpts),
        warning=warning,
    )
```

### T3: coordinator/agent.py (modificação)

- **Purpose:** Rotear `tool: "analyze_pdf"` para `run_pdf_analysis_agent`
- **Location:** `agents/coordinator/agent.py`
- **Mudanças:**

Em `_get_tool_user_prompt()`:
```python
elif tool == "analyze_pdf":
    return (
        'Return: {"user_question": "<question about the PDF document>"}\n'
        f"User message: {user_message}"
    )
```

Em `run_coordinator()` (no bloco de routing):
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
    # Fallback a request.user_message se o LLM do coordinator omitir user_question
    result = await run_pdf_analysis_agent(
        tool_input.get("user_question", request.user_message),
        target=target,
        preferred_provider=request.ai_provider,
        override=override,
    )
    return result.model_dump(by_alias=True, exclude_none=True)
```

### T4: shared/tool_definitions.py (modificação)

- **Purpose:** Registrar `analyze_pdf` para que o LLM do chat agent saiba quando usar
- **Location:** `agents/shared/tool_definitions.py`

Em `TOOL_USE_GUIDANCE` (adicionar linha):
```python
"- analyze_pdf: user sends a PDF file and asks questions about its content. "
"Call analyze_pdf ONLY — do NOT combine with web_search.\n"
```

Em `CHAT_TOOL_DEFINITIONS` (adicionar dict):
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

---

## Data Models

### PdfAnalysisTarget

```python
class PdfAnalysisTarget(AliasedModel):
    attachment_id: str           # → attachmentId
    original_name: str           # → originalName
    extracted_text: str          # → extractedText (max 30k chars from backend)
```

### PdfCitedExcerpt

```python
class PdfCitedExcerpt(AliasedModel):
    chunk_id: int                # → chunkId
    text: str                    # chunk text verbatim
```

### PdfAnalysisOutput

```python
class PdfAnalysisOutput(AliasedModel):
    success: bool
    message: str                              # LLM answer (stripped of CITED_CHUNKS line)
    cited_excerpts: list[PdfCitedExcerpt] = []  # → citedExcerpts
    document_name: str | None = None          # → documentName
    total_chunks: int | None = None           # → totalChunks
    chunks_cited: int | None = None           # → chunksCited
    warning: str | None = None               # truncation or missing citations
```

---

## Error Handling Strategy

| Cenário | Handling | O usuário vê |
|---|---|---|
| PDF sem `extracted_text` (None ou "") | Coordinator retorna `success: False` | "Nenhum PDF encontrado ou texto não extraído." |
| Nenhum attachment de PDF | Coordinator retorna `success: False` | "Nenhum PDF encontrado ou texto não extraído." |
| LLM não retorna `CITED_CHUNKS:` | `cited_excerpts = []` + `warning` | Resposta sem citações, com aviso |
| chunk_id fora do range | Filtrado silenciosamente | Resposta com citações válidas apenas |
| PDF > 100 chunks (>100k chars) | Processa apenas primeiros 100 + `warning` | Resposta parcial, com aviso de truncagem |
| LLM exception | Coordinator captura → `success: False` | Mensagem de erro do serviço |
| `size <= overlap` em chunk_text | `AssertionError` imediato | Erro de serviço (bug de configuração) |

---

## Tech Decisions

| Decisão | Escolha | Rationale |
|---|---|---|
| Chunking strategy | Sliding window simples (1000 chars, 100 overlap) | Sem deps extras; demonstra o conceito para a banca; PDFs reais ficam em ~34 chunks com o cap de 30k do backend |
| Citation protocol | `CITED_CHUNKS: 0,3,7` no final do output LLM | Simples de parsear com regex; LLMs modernos seguem bem; fallback robusto |
| Transport | Coordinator (não endpoint direto) | Suficiente para o fluxo de chat; endpoint direto é overhead sem uso no TCC |
| AliasedModel location | Local em cada contracts.py | Padrão estabelecido no projeto; refatoração para shared é TODO separado |

---

## pyproject.toml Changes Required

Em `[tool.setuptools.packages.find]` → adicionar `"pdf_analysis*"` à lista `include`.

Em `[tool.pytest.ini_options]` → adicionar `"pdf_analysis/tests"` à lista `testpaths`.
