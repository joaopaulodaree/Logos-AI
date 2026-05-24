# Roadmap

**Current Milestone:** Agent Migration Foundation
**Status:** In Progress
**Last Completed:** Planning Cards flow (2026-05-22)

---

## Chart Comparison

**Goal:** Estender `plot_analysis` para comparar múltiplos gráficos numa única chamada de visão LLM.  
**Status:** READY TO IMPLEMENT (spec + tasks criados 2026-05-23)  
**Branch:** `feat/chart-comparison`  
**Design:** `~/.gstack/projects/joaopaulodaree-TCC/joaopaulodare-main-design-20260523-102450.md`  
**Spec:** `.specs/features/chart-comparison/spec.md`  
**Tasks:** `.specs/features/chart-comparison/tasks.md`  
**Decision:** AD-037

### Features

**chart-comparison** - READY

- `PlotAnalysisInput.targets: list[PlotAnalysisTarget]` (min 1)
- Modo comparação quando N > 1: prompt especializado, todas as imagens no mesmo prompt de visão
- `chart_type = "comparison"`, schema de output inalterado (zero mudança no frontend)
- Backward compat: 1 target = comportamento atual
- `chat/agent.py`: `_extract_all_images_from_messages` retorna todas as imagens
- `coordinator/agent.py`: constrói `targets` a partir de `tool_input["images"]` list

---

## File Preview before Send

**Goal:** Mostrar preview de CSV (tabela com primeiras 5 linhas) e imagem (thumbnail 80×80px) no staging box do ChatInput antes do envio.  
**Status:** IMPLEMENTED — inspeção visual manual em andamento (2026-05-22)  
**Design:** `~/.gstack/projects/joaopaulodaree-TCC/joaopaulodare-main-design-20260522-113225.md`  
**Spec:** `.specs/features/file-preview/spec.md`  
**Tasks:** `.specs/features/file-preview/tasks.md`  
**Decision:** AD-036

### Features

**file-preview** - IMPLEMENTED

- Hook `useFilePreview`: parse CSV client-side (split nativo, cap 2MB), blob URL para imagens, cleanup via `revokeObjectURL`, stale-closure guard
- `AttachmentPreview` component: tabela scrollável para CSV, `<img>` 80×80px para imagens
- Chips com preview em layout coluna; chips sem preview inalterados
- 9 testes unitários — 9/9 passando

---

## Sidebar Search

**Goal:** Campo de busca no sidebar para encontrar mensagens antigas por palavras-chave, com snippet do trecho encontrado e navegação direta ao chat.  
**Status:** READY TO IMPLEMENT (spec + tasks criados 2026-05-22)  
**Design:** `~/.gstack/projects/joaopaulodaree-TCC/joaopaulodare-main-design-20260522-102631.md`  
**Spec:** `.specs/features/sidebar-search/spec.md`  
**Tasks:** `.specs/features/sidebar-search/tasks.md`

### Features

**sidebar-search** - READY

- Migração PostgreSQL: `content_tsv tsvector GENERATED ALWAYS` + GIN index
- Endpoint `GET /chats/search?q=` com `ts_headline()` para snippet automático
- Frontend: campo de busca always-visible, debounce 300ms, painel de resultados com snippet HTML sanitizado
- i18n: 4 novas chaves pt-BR + en

---

## Plot Analysis Agent

**Goal:** Analisar imagens de gráficos/plots enviadas pelo usuário usando visão LLM, retornando tipo, eixos, resumo, insights e data points de forma estruturada.  
**Status:** IN PROGRESS (spec gerada 2026-05-18)

### Features

**plot-analysis-agent** - IN PROGRESS

- Novo especialista Python `plot_analysis/` com `contracts.py` + `service.py`.
- Endpoint `POST /agents/plot-analysis/run`.
- Tool `analyze_plot` registrada no coordinator e no chat agent.
- Fallback gracioso sem LLM (retorna `success=false` com mensagem clara).
- ≥10 testes unitários e de integração mockada.

---

## Multiagent Plot Vertical Slice

**Goal:** Prove the target architecture with one real Python Microsoft Agent Framework specialist that generates a PNG plot and returns it inline to the existing chat.
**Target:** Feature accepted when a user can ask for a plot from pasted or attached data, see PNG inline, reload the chat, and still see the plot.

### Features

**Plot-agent-tool** - IN PROGRESS

- Add Python Microsoft Agent Framework service with Supervisor and PlotAgent roles.
- Expose HTTP boundary between TypeScript backend and Python agent service.
- Accept mixed data sources: latest prompt text plus eligible chat attachments.
- Auto-detect common plot types from prompt and data.
- Generate one PNG plot and persist it in the conversation database.
- Render PNG inline in the React chat history.
- Return structured errors and clarification prompts when data is missing or ambiguous.

---

## Agent Migration Foundation

**Goal:** Create repeatable contracts and infrastructure so future tools can move from TypeScript/Mastra to Python specialist agents.

### Features

**Agent Gateway Contract** - PLANNED

- Define shared request/response envelopes for agent calls.
- Normalize auth context, chat context, attachments and artifacts across agents.
- Add consistent timeout, retry and structured error behavior.

**Specialist Tool Migration** - PLANNED

- Migrate additional tools one at a time after plot-agent validation.
- Keep Supervisor responsible for final chat rendering and user-facing language.
- Preserve existing frontend artifact rendering patterns where possible.

**Coordinator Agent + Python Chat Agent** - COMPLETED (2026-05-15)

- Add `/agents/coordinator/run` as the unified Python entrypoint for migrated tools.
- Migrate the central chat loop to `agents/chat/agent.py` with AG-UI SSE streaming.
- Keep TypeScript backend responsible for auth, DB context, project sources and artifact persistence.
- Load agent `.env` files at Python service bootstrap.
- Apply user AI config only when values are non-empty and provider-compatible.
- Omit tool schemas entirely for low-intent conversational messages so local Ollama models do not call tools unnecessarily.

**Agents Specialist Restructure** - COMPLETED

- Reorganizar `agents/plot_service/` (monolito) em pacotes por especialista.
- Cada especialista tem sua pasta: `web/`, `weather/`, `browser/`, `image_search/`, `plot/`, `shared/`.
- Single FastAPI `app.py` no topo agrega todas as rotas.
- 40/40 testes passando na nova estrutura.

**Tools Multiagent Migration** - COMPLETED

- Plan migration of remaining non-Metabase TypeScript tools to specialist agents.
- Keep `generate_dashboard` out of this migration cycle (deferred).
- Keep Metabase tools out of this migration cycle (deferred).
- Define inter-agent communication through Microsoft Agent Framework orchestration.
- Use AG-UI integration only for tools requiring interactive state/approval/progress UX.
- Centralize Python runtime/dependencies in `agents/` and keep agent subfolders focused on code.

**Wave Status (2026-05-14 — migração TypeScript removida):**
- Wave 1 (`web_search` + `web_extract`): ✅ Completa + **TypeScript removido** — tool delega diretamente ao Python sem flags.
- Wave 2 (`image_search`): ✅ Completa + **TypeScript removido** — `image-search.service.ts` simplificado para só resolver target no BD e delegar ao Python.
- Wave 3 (`browser_tool`): ✅ Completa + **TypeScript removido** — stub Python (valida URL) é o único caminho.
- Wave 4 (`get_weather`): ✅ Completa + **TypeScript removido** — tool delega diretamente ao Python.
- Plot agent: ✅ LLM via MAF `OpenAIChatClient` ativo quando API key configurada; fallback determinístico sem chave.
- **`generate_dashboard` / Metabase tools:** permanecem em TypeScript (excluídos da migração — AD-009).

---

## Platform & UX Foundation

**Goal:** Tornar o Logos AI mais configurável e utilizável por múltiplos usuários com ambientes distintos.

### Features

**User AI Provider & Model Settings** - COMPLETED (2026-05-15)

- Bug fix: `getAiClient()` passava sem provider — client HTTP sempre apontava para o provider do `.env` mesmo quando outro estava selecionado. Corrigido propagando `preferredProvider` e `userAiConfig` em toda a cadeia.
- Nova tabela `user_ai_configs` (per-user, per-provider): `api_key`, `model`, `base_url`.
- Config do usuário tem prioridade sobre variáveis de ambiente. Fallback para env vars quando config do usuário não está presente.
- Novos endpoints: `GET /settings/ai/configs`, `PUT /settings/ai/configs/:provider`, `DELETE /settings/ai/configs/:provider`.
- Nova aba **"Modelos"** nas configurações: seletor de provider ativo (radio cards), campos de API key, modelo e URL base. Salvar grava simultaneamente o provider ativo e as credenciais do provider.
- Validação de provider em `updateUserSettings` liberada para aceitar qualquer provider válido, independente de env vars.
- Hardening posterior: chave OpenRouter precisa usar prefixo `sk-or-`; chave Groq precisa usar prefixo `gsk_`. Chave incompatível salva no banco é ignorada em runtime quando existe fallback válido no `.env`.

**Chat Input UX Polish** - COMPLETED (2026-05-15)

- Reorganizar o input do chat para textarea principal com rodapé de ações.
- Agrupar anexo e seletor de provider à esquerda; botão enviar/parar à direita.
- Melhorar dimensões responsivas e reduzir sobreposição entre textarea, provider e botão de envio.

---

## Future Considerations

- Use object storage if PNG/database payload size becomes a problem.
- Add richer plot editing or regenerate-with-changes flow.
- Add Microsoft Agent Framework workflow checkpointing if multi-turn specialist work needs resumability.
- Add OpenTelemetry spans across backend gateway and Python agent service.
