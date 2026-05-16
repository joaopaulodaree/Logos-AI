# Spec: Agent Bugs Fix

**Feature ID:** agent-bugs-fix  
**Date:** 2026-05-15  
**Scope:** Large — 4 bugs, múltiplos arquivos Python e TypeScript  
**Status:** Ready to implement

---

## Contexto

Com a conclusão de T6–T8 (AD-019), o agente central de chat foi migrado para Python (`agents/chat/agent.py`). O TypeScript virou proxy fino. Após testes em produção, 3 dos 6 agentes especialistas não funcionam corretamente:

- **web_search** e **get_weather** funcionam ✅
- **open_browser** não funciona ❌
- **image_search** retorna HTTP 422 e trava todos os prompts futuros ❌
- **generate_plot** não funciona ❌

---

## Requisitos

| ID | Descrição |
|----|-----------|
| R-01 | Messages com imagens não devem retornar 422 do Python chat agent |
| R-02 | Após um erro de image_search, prompts futuros não devem ser afetados |
| R-03 | image_search deve receber base64 da imagem para análise visual |
| R-04 | generate_plot deve usar o conteúdo enriquecido da mensagem como prompt (inclui texto de attachments) |
| R-05 | generate_plot deve funcionar quando o usuário pede gráfico referenciando attachment com CSV/TSV |
| R-06 | open_browser deve retornar conteúdo extraído da página, não apenas validação de URL |
| R-07 | Todos os 84 testes Python existentes devem continuar passando após os fixes |

---

## Bug Analysis

### BUG-01: HTTP 422 ao enviar mensagem com imagem → trava o chat

**Causa raiz:** `ChatEnrichedMessage.content` em Python é tipado como `str`. Quando o usuário atach a uma imagem, o TypeScript (`enrichMessagesWithAttachments`) serializa o conteúdo como array OpenAI:
```json
[{"type": "text", "text": "..."}, {"type": "image_url", "image_url": {"url": "data:image/png;base64,..."}}]
```
FastAPI/Pydantic rejeita o array → 422. O frontend mantém o histórico de mensagens, então todos os prompts futuros daquele chat também retornam 422.

**Segundo problema encadeado:** O coordinator recebe `messages` da `CoordinatorContext` com `AgentMessage.content: str`. Quando o chat agent tenta montar o coordinator request com conteúdo lista, `AgentMessage.model_validate` também falha.

**Arquivos:** `agents/chat/contracts.py`, `agents/plot/contracts.py`

---

### BUG-02: image_search quebra sem dados de imagem + lookup de attachment errado

**Sub-causa A — base64 vazio:** No `coordinator/agent.py`, o roteamento de `image_search` hardcoda `base64Content=""` no `ImageSearchTarget`. Sem base64, o `_generate_image_search_plan` do `image_search/service.py` não consegue analisar a imagem via LLM.

**Sub-causa B — chave camelCase vs snake_case:** O chat agent repassa `tool_params` diretamente dos args do LLM. A tool definition usa `targetAttachmentId` (camelCase), mas o coordinator faz `tool_input.get("target_attachment_id")` (snake_case) → sempre `None` → fallback para "único attachment" ou "not found".

**Solução:** Extrair o base64 da imagem do conteúdo das mensagens (quando `content` é lista com `image_url` parts) e fixar o lookup de chave.

**Arquivos:** `agents/coordinator/agent.py`

---

### BUG-03: generate_plot falha com NO_DATA e prompt errado

**Sub-causa A — chave errada:** O LLM retorna `{"userRequest": "...", "targetAttachmentId": "..."}` como tool args. O coordinator faz `tool_input.get("prompt")` que não existe → usa `request.user_message` (só o texto puro, sem dados de attachment).

**Sub-causa B — attachments vazios:** TypeScript não envia `attachments` separadamente no `ChatEnrichedMessage` — embutiu tudo no `content` (via `enrichMessagesWithAttachments`). O coordinator recebe `context.attachments=[]` → `PlotRunRequest.attachments=[]` → `load_dataframe` não acha dados → `NO_DATA`.

**Solução:**
1. Fixar lookup de chave: `userRequest` → `prompt`
2. Extrair o conteúdo de texto enriquecido das mensagens do contexto como prompt. O TypeScript embute `<attached_files_context>` com o texto extraído dos attachments no conteúdo da mensagem — esse texto contém CSV/TSV/markdown que o `load_dataframe` consegue parsear.

**Arquivos:** `agents/coordinator/agent.py`

---

### BUG-04: open_browser só valida URL, não extrai conteúdo

**Causa raiz:** `browser/service.py` só valida o scheme HTTP(S) e o netloc da URL. Retorna `{"success": true, "message": "URL validada pelo browser specialist: ..."}`. O LLM recebe isso como resultado da tool e não tem conteúdo da página para responder ao usuário.

**Solução:** O browser specialist deve buscar o conteúdo da página via httpx (mesma lógica de `run_web_extract`) e retornar o texto extraído, ou delegar para `run_web_extract` diretamente.

**Arquivos:** `agents/browser/service.py`, `agents/browser/contracts.py`

---

## Decisões de Design

| ID | Decisão |
|----|---------|
| D-01 | `ChatEnrichedMessage.content` e `AgentMessage.content` aceitam `str \| list` — solução menos invasiva, sem alterar TypeScript |
| D-02 | base64 de imagem extraído dos `content` lists das mensagens no coordinator — evita adicionar `base64Content` ao `CoordinatorAttachment` |
| D-03 | Para generate_plot, usar conteúdo de texto da última mensagem do usuário (extraindo text part quando content é lista) como prompt — captura `<attached_files_context>` com CSV embedado |
| D-04 | browser/service.py delega para `run_web_extract` internamente, retornando `text` e `title` no `BrowserOutput` |
| D-05 | `BrowserOutput` ganha campo opcional `text: str \| None` para retornar conteúdo extraído |

---

## Out of Scope

- Mudar TypeScript para enviar attachments separadamente no `ChatEnrichedMessage`
- Adicionar `base64Content` ao `CoordinatorAttachment`
- Suporte a múltiplas imagens em `image_search` (por enquanto usa a primeira imagem encontrada)
- Playwright/headless browser (httpx é suficiente)
