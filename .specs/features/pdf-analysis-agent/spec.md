# Spec: PDF Analysis Agent

**Feature ID:** pdf-analysis-agent  
**Status:** Ready for implementation  
**Complexity:** Large  
**Last Updated:** 2026-05-29  

---

## Summary

Adicionar um agente especialista Python (`pdf_analysis`) que recebe o texto extraído de um arquivo PDF, divide em chunks numerados, envia ao LLM com a pergunta do usuário, e retorna a resposta acompanhada de `cited_excerpts` — os trechos específicos do documento que fundamentaram a resposta.

---

## Motivation

O sistema já tem agentes para imagens (`plot_analysis`, `stock_chart_analysis`), planilhas (`spreadsheet_analysis`) e geração de gráficos (`plot`). Nenhum trata PDFs de forma especializada. Atualmente, o texto extraído de PDFs é passado como contexto genérico para outros agentes, sem rastreamento de fontes.

O diferencial acadêmico: `cited_excerpts` estruturados demonstram awareness da técnica RAG (Retrieval Augmented Generation) para a banca, sem precisar de vector database — chunking manual + citação estruturada é uma versão pedagogicamente clara do mesmo conceito.

---

## Decisões de Design

- **AD-PA-01** — Abordagem: chunks de 1000 chars com overlap de 100 (não RAG completo com vector search).
- **AD-PA-02** — Citações = trechos de texto (strings), não números de página exatos.
- **AD-PA-03** — `extracted_text` do attachment já é populado pelo backend (`file-processing.service.ts`, cap 30k chars) — sem nova etapa de extração.
- **AD-PA-04** — `AliasedModel` definido localmente em `contracts.py`, mesmo padrão de todos os outros agentes.
- **AD-PA-05** — Agente acessível via coordinator (`tool: "analyze_pdf"`), sem endpoint FastAPI direto (coordinator-only é suficiente para esta iteração).
- **AD-PA-06** — `CITED_CHUNKS:` é o marcador no output do LLM. Se ausente, `cited_excerpts = []` com warning. Se chunk_id fora do range, filtrado silenciosamente.
- **AD-PA-07** — `pyproject.toml` deve incluir `pdf_analysis*` em `packages.find` e `pdf_analysis/tests` em `pytest.ini_options.testpaths`.
- **AD-PA-08** — `chunk_text` deve ter `assert size > overlap` para prevenir loop infinito.

---

## Requirements

### PDF-01 — Chunking do texto

O agente deve dividir `extracted_text` em chunks de até `size` caracteres com sobreposição de `overlap` caracteres entre chunks consecutivos.

**Critério:** `chunk_text(text, size=1000, overlap=100)` deve retornar uma lista de strings onde cada chunk tem no máximo `size` chars e o texto avança `size - overlap` chars por iteração.

---

### PDF-02 — Envio ao LLM com instrução de citação

O agente deve enviar chunks numerados ao LLM com a instrução de listar os IDs dos chunks usados no formato `CITED_CHUNKS: 0,3,7` no final da resposta.

---

### PDF-03 — Parsing de cited_excerpts

O agente deve extrair os IDs de chunks citados da resposta do LLM, validar que estão dentro do range `[0, len(chunks))`, e construir `cited_excerpts: list[PdfCitedExcerpt]` com o texto de cada chunk citado.

**Critério:** IDs fora do range são silenciosamente ignorados. Tag `CITED_CHUNKS:` ausente retorna `cited_excerpts = []` sem erro.

---

### PDF-04 — Fallback para citações ausentes

Quando `cited_excerpts` estiver vazio após o parsing, o agente deve incluir `warning: "Citações não disponíveis — resposta baseada no documento completo."` no output.

---

### PDF-05 — Truncagem de documentos grandes

Para documentos com mais de 100 chunks (~100k chars), o agente deve processar apenas os primeiros 100 chunks e incluir `warning: "Documento truncado a 100 chunks. Últimas seções não analisadas."` no output.

**Nota:** Na prática, o backend já limita `extracted_text` a 30k chars (≈34 chunks). `MAX_CHUNKS = 100` é um safety net.

---

### PDF-06 — Tratamento de PDF sem texto

Quando o attachment não tem `extracted_text` (PDF escaneado, OCR falhou, ou texto vazio), o coordinator deve retornar `{"success": False, "message": "Nenhum PDF encontrado ou texto não extraído."}`.

---

### PDF-07 — Registro no chat agent

`analyze_pdf` deve estar em `CHAT_TOOL_DEFINITIONS` e `TOOL_USE_GUIDANCE` em `agents/shared/tool_definitions.py` para que o LLM saiba quando e como usar a tool.

---

### PDF-08 — Serialização camelCase

Todos os campos do output devem serializar em camelCase via `AliasedModel` (`cited_excerpts` → `citedExcerpts`, `document_name` → `documentName`, etc.).

---

## Out of Scope

| Feature | Razão |
|---------|-------|
| Endpoint FastAPI direto (`/agents/pdf-analysis/run`) | Coordinator-only é suficiente para esta iteração |
| Multi-PDF comparison (targets: list[]) | Abordagem C descartada na sessão de design — futuro |
| Número de página exato nas citações | Requer PDF parsing com coordenadas, fora do scope |
| RAG completo com pgvector | Infra nova não planejada; chunks manuais demonstram o conceito |
| Frontend card visual para `cited_excerpts` | Exibição inline no texto da mensagem — melhoria futura |
| Backend truncation flag (`truncated: bool`) | Requer mudança no schema de attachments — ver TODOS.md |

---

## Acceptance Criteria

### AC-01: Resposta com citações (caminho feliz)

WHEN o usuário faz upload de um PDF com texto extraído e envia uma pergunta  
THEN o sistema SHALL retornar uma resposta com `success: true`, `message` com a resposta do LLM, e `citedExcerpts` com pelo menos 1 item contendo `chunkId` e `text`

### AC-02: PDF sem texto extraído

WHEN o attachment de PDF tem `extracted_text = null` ou `extracted_text = ""`  
THEN o coordinator SHALL retornar `success: false` com mensagem explicando que o texto não foi extraído

### AC-03: LLM não cita chunks (fallback)

WHEN o LLM retorna uma resposta sem a linha `CITED_CHUNKS:`  
THEN o sistema SHALL retornar `success: true` com `citedExcerpts: []` e `warning` explicando a ausência de citações

### AC-04: Chunk IDs fora do range

WHEN o LLM retorna `CITED_CHUNKS:` com IDs além do total de chunks  
THEN o sistema SHALL filtrar silenciosamente os IDs inválidos e retornar apenas os válidos

### AC-05: Tool disponível no chat

WHEN o usuário menciona um PDF e faz uma pergunta sobre seu conteúdo  
THEN o chat agent LLM SHALL identificar que deve chamar `analyze_pdf` e passar a pergunta como `user_question`

### AC-06: Serialização camelCase

WHEN o coordinator retorna o resultado de `analyze_pdf`  
THEN o JSON SHALL ter `citedExcerpts`, `documentName`, `totalChunks`, `chunksCited` (não snake_case)

---

## Requirement Traceability

| Requirement ID | Descrição | Fase | Status |
|---|---|---|---|
| PDF-01 | chunk_text — divisão com overlap | Design → T2 | Pending |
| PDF-02 | LLM prompt com chunks numerados + instrução CITED_CHUNKS | Design → T2 | Pending |
| PDF-03 | parse_cited_chunks — extração e validação de IDs | Design → T2 | Pending |
| PDF-04 | Fallback: cited_excerpts vazio → warning | Design → T2 | Pending |
| PDF-05 | Truncagem de documentos > 100 chunks | Design → T2 | Pending |
| PDF-06 | Coordinator: PDF sem texto → erro claro | Design → T3 | Pending |
| PDF-07 | tool_definitions.py: CHAT_TOOL_DEFINITIONS + TOOL_USE_GUIDANCE | Design → T4 | Pending |
| PDF-08 | Serialização camelCase via AliasedModel | Design → T1 | Pending |

**Coverage:** 8 total, 8 mapeados para tasks, 0 sem mapeamento ✅

---

## Success Criteria

- [ ] Usuário faz upload de PDF e pergunta algo → recebe resposta + `citedExcerpts` com trechos reais
- [ ] PDFs de até 30k chars (limite real do backend) funcionam sem truncagem
- [ ] `cited_excerpts` tem pelo menos 1 item para PDFs com conteúdo e LLM cooperativo
- [ ] 14 testes passam (5 em `test_contracts.py`, 7 em `test_service.py`, 2 no coordinator)
- [ ] `pyproject.toml` inclui `pdf_analysis*` e pytest descobre os testes automaticamente
