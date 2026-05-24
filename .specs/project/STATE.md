# State

**Last Updated:** 2026-05-23  
**Current Work:** Chart Comparison (AD-037) — spec + tasks criados, branch `feat/chart-comparison`. Próximo passo: implementar T1 (contracts.py) seguindo TDD.

---

## Recent Decisions (Last 60 days)

### AD-037: Estender plot_analysis para suportar targets: list[PlotAnalysisTarget] (2026-05-23)

**Decision:** Estender `plot_analysis` para aceitar múltiplas imagens (`targets: list[PlotAnalysisTarget]`) em vez de criar um novo agente `chart_comparison`. Quando `len(targets) > 1`, usa modo comparação: envia todas as imagens no mesmo prompt de visão, retorna `chart_type = "comparison"`. `PlotAnalysisOutput` não muda. Backward compat garantido (1 target = comportamento atual).
**Reason:** LLM de visão já suporta múltiplas `image_url` nativamente. Criar um módulo novo duplicaria ~80% do código. Menor diff, menor risco, demonstra refactoring intencional para o TCC.
**Trade-off:** Análise individual por imagem ("analise cada um separadamente") fica fora do escopo — escopo futuro.
**Impact:** 5 arquivos modificados (`contracts.py`, `service.py`, `app.py`, `coordinator/agent.py`, `chat/agent.py`). Nenhum arquivo novo. ≥7 novos testes.

---

### AD-037b: Planning Cards — pre-flight intent classification com gpt-4o-mini (2026-05-22)

**Decision:** `POST /chat/classify-intent` chamado antes do SSE stream. `gpt-4o-mini` com timeout 5s e graceful degradation (erro → `isPlanning=false`). Frontend: `PlanningCard.tsx` com checkbox + inline edit (título, Enter/Escape/blur). Estado efêmero no `ChatWindow`. Prop drilling: `ChatWindow` → `ChatMessage` → `PlanningCard`. Plano aprovado injetado como `system` context em `_build_model_messages()`. Cap: 8 steps. i18n apenas pt-BR no v1.
**Reason:** Usuário quer controle sobre as etapas antes da geração, não depois. Abordagem pre-flight evita qualquer mudança no protocolo SSE existente.
**Trade-off:** +1 chamada de API (~500ms) quando intent é planejamento. Providers locais (Ollama) sem internet retornam `isPlanning=false` por graceful degradation. Estado efêmero: reload antes de confirmar perde a proposta.
**Impact:** 5 arquivos novos, 6 modificados. Ver `.specs/features/planning-cards/`.

---

### AD-036: Preview de arquivo client-side no ChatInput via hook `useFilePreview` (2026-05-22)

**Decision:** Hook `useFilePreview(attachments: PendingAttachment[]): Map<string, PreviewData>` que gera preview client-side antes do envio. CSV: `file.text()` + `split(/\r?\n/)` + split por vírgula, máx 5 linhas de dados, cap 2MB. Imagem (png/jpg/jpeg): `URL.createObjectURL`. Stale-closure guard via flag `cancelled`. Cleanup via `revokeObjectURL`. Integrado em `ChatInput.tsx` como `AttachmentPreview` component; chips com preview ganham layout em coluna.
**Reason:** Usuário não conseguia confirmar o conteúdo do arquivo antes de enviar — especialmente crítico para CSVs onde o nome não revela os dados. Zero dependência nova (split nativo suficiente para dados de TCC controlados).
**Trade-off:** Split nativo quebra em CSVs com vírgulas dentro de campos entre aspas. Mitigação futura: trocar por `papaparse` em ~10 linhas. Encoding ISO-8859-1 (Excel PT-BR) não suportado — `file.text()` assume UTF-8.
**Impact:** 2 novos arquivos (`useFilePreview.ts`, `useFilePreview.test.ts`), 2 modificados (`ChatInput.tsx`, `ChatInput.css`). 9 testes unitários. Nenhuma nova dependência.

### AD-035: Busca de mensagens no sidebar via tsvector + GIN + ts_headline() (2026-05-22)

**Decision:** Campo de busca always-visible no sidebar. PostgreSQL full-text search com `content_tsv tsvector GENERATED ALWAYS AS (to_tsvector('portuguese', content)) STORED` + GIN index. Endpoint `GET /chats/search?q=` retorna até 20 resultados com snippet gerado por `ts_headline()`. Frontend: debounce 300ms, DOMPurify para sanitização do snippet HTML, painel de resultados substitui lista de chats quando ativo.
**Reason:** ILIKE seria mais simples, mas tsvector + ts_headline() elimina extração manual de snippet, é mais performático em escala, e demonstra conhecimento avançado de PostgreSQL na defesa do TCC.
**Trade-off:** Tokenizador `'portuguese'` com stemming — buscas em inglês ou termos técnicos podem ter recall reduzido. Aceitável para conteúdo predominantemente pt-BR.
**Impact:** `db.ts` (migração), `chat.controller.ts`, `chat.routes.ts`, `chat.service.ts`, `Sidebar.tsx`, `Sidebar.css`, `i18n.ts`. Nova dep: `dompurify`.

---

### AD-034: Plot agent suporta múltiplas séries em todos os tipos de gráfico (2026-05-19)

**Decision:** `planner.py` agora popula `spec.series` com todas as colunas numéricas relevantes (mencionadas via match parcial por tokens ≥ 4 chars, ou todas disponíveis como fallback). `renderer.py` itera sobre `spec.series` para renderizar múltiplas linhas/barras/pontos/histogramas. Pie/donut com múltiplas séries retorna erro `UNSUPPORTED_DATA`. Bar multi-série usa grouped (lado a lado). Histogram usa sobreposição com `alpha=0.6`.
**Reason:** O agente gerava silenciosamente apenas uma série mesmo quando o usuário pedia comparação. O campo `spec.series` já existia no contrato mas era ignorado pelo renderer e hardcodado como `[y]` no planner.
**Trade-off:** Match parcial por tokens pode causar false positives quando colunas compartilham tokens longos (ex: "milhoes" em múltiplas colunas). Documentado via teste explícito — aceitável pois `_is_ambiguous` limita o caso a múltiplas dimensões x, não múltiplas numéricas.
**Impact:** `planner.py` e `renderer.py` modificados. +39 novos testes. 192/192 passando. Testes manuais pendentes.

---

### AD-033: Novo agente especialista `stock_chart_analysis` — análise de gráficos de mercado financeiro (2026-05-19)

**Decision:** Novo módulo `agents/stock_chart_analysis/` com endpoint `POST /agents/stock-chart-analysis/run`. Recebe imagem de gráfico de mercado (candlestick/OHLC) em base64, usa LLM vision para retornar análise técnica estruturada em 9 seções (overview, trend, upward/downward movements, support/resistance, volatility, patterns, risk_notes, summary). Tool `analyze_stock_chart` registrada no coordinator, no chat agent e em `shared/tool_definitions.py`.
**Reason:** O agente `plot_analysis` (AD-032) é especializado em gráficos genéricos de dados. Gráficos de mercado financeiro requerem análise técnica especializada (tendência, suporte/resistência, padrões de candle, etc.) com prompt diferente e schema de resposta diferente. Separar em tool distinta melhora precisão do roteamento pelo LLM.
**Trade-off:** Dois agents de análise de imagem. Usuário/LLM precisa distinguir tipo de gráfico. Mitigado via system hint e descriptions das tools.
**Impact:** 5 novos arquivos Python, 5 arquivos modificados, 18 novos testes. Total: 152/152 testes passando.

---

### AD-032: Novo agente especialista `plot_analysis` — análise de imagens de gráficos (2026-05-18)

**Decision:** Novo módulo `agents/plot_analysis/` com endpoint `POST /agents/plot-analysis/run`. Recebe imagem de gráfico em base64, usa LLM vision para extrair tipo, eixos, resumo, insights e data points. Tool `analyze_plot` registrada no coordinator e no chat agent.
**Reason:** O sistema já gera gráficos (`plot/`) e busca informações sobre imagens na web (`image_search/`), mas não analisa o conteúdo de dados de um gráfico existente. Usuários frequentemente têm capturas de tela de dashboards e precisam de interpretação.
**Trade-off:** Requer LLM com capacidade de visão (GPT-4o, Claude, etc.). Sem provider configurado, retorna fallback `success=false` sem crash.
**Impact:** 5 novos arquivos Python, 4 arquivos modificados, ≥10 testes novos, total Python ≥ 95.

---

### AD-001: Use Python Microsoft Agent Framework for new specialist agents (2026-05-13)

**Decision:** New specialist agents will be implemented in Python with Microsoft Agent Framework.
**Reason:** User wants migration toward a multiagent architecture and chose Python for new agents.
**Trade-off:** Adds cross-language service boundary beside the existing Node/TypeScript backend.
**Impact:** Backend needs an HTTP gateway/client for Python agents.

### AD-002: Use HTTP between TypeScript backend and Python agents (2026-05-13)

**Decision:** TypeScript backend will call the Python agent service over HTTP.
**Reason:** Backend and agents run in different languages; HTTP is simple to deploy, test and replace later.
**Trade-off:** Adds network failure modes and serialization contract work.
**Impact:** Feature spec requires structured request/response schema, timeouts and structured errors.

### AD-003: Use agent-as-tool pattern for first plot vertical slice (2026-05-13)

**Decision:** The Supervisor remains responsible for the final chat response and delegates plot generation to PlotAgent as a specialist agent/tool.
**Reason:** This matches current product behavior: one main assistant owns user conversation while tools return renderable artifacts.
**Trade-off:** This is not a full handoff workflow where specialists own the whole conversation.
**Impact:** PlotAgent receives scoped context and returns a closed artifact envelope to Supervisor/backend.

### AD-004: Persist generated PNG in conversation database for MVP (2026-05-13)

**Decision:** Plot PNG must be stored in the user's conversation data in PostgreSQL.
**Reason:** User explicitly requested persistence in the conversation database and inline display after reload.
**Trade-off:** Database payload size may grow if plots are large or frequent.
**Impact:** Spec requires size limits, artifact table or compatible persistence path, and authenticated download/display endpoint.

### AD-005: Use structured plot planning with deterministic renderer for MVP (2026-05-13)

**Decision:** PlotAgent will infer a structured `PlotSpec`; Python renderer will generate PNG with `pandas` and `matplotlib`.
**Reason:** This keeps the multiagent behavior real while making PNG generation testable and safer than arbitrary code execution.
**Trade-off:** Less flexible than free-form model-generated Python plotting code.
**Impact:** Tasks include planner, renderer and contracts instead of a dynamic code sandbox.

### AD-006: Store plot output in dedicated `plot_artifacts` table (2026-05-13)

**Decision:** Use a dedicated PostgreSQL table for generated plot PNGs.
**Reason:** Generated plots are conversation-owned artifacts, not user uploads, and need a private inline display endpoint.
**Trade-off:** Adds one table and repository instead of reusing attachments directly.
**Impact:** Backend tasks include schema, repository and authenticated image endpoint.

### AD-007: Inter-agent communication defaults to MAF orchestration, not direct specialist HTTP mesh (2026-05-14)

**Decision:** Specialist-to-specialist collaboration will be modeled through Microsoft Agent Framework orchestration/workflows. Direct HTTP calls between specialists are not the default path.
**Reason:** Reduces coupling and keeps retries/timeouts/tracing centralized.
**Trade-off:** Adds orchestration layer complexity early.
**Impact:** Agent gateway contract can stay stable while specialist internals evolve.

### AD-014: Remover implementações TypeScript legadas — tools delegam sempre ao Python (2026-05-14)

**Decision:** As implementações TypeScript de `web_search/extract` (Brave/Tavily), `get_weather` (Open-Meteo), `open_browser` (package `open`) e `image_search` (OpenAI vision + web TypeScript) foram completamente removidas. As tools e o image-search service agora delegam diretamente aos agentes Python sem flags de feature (`AGENT_*_ENABLED`) nem lógica de fallback legado.
**Reason:** Feature flags com default `false` tornavam os agentes Python inativos por padrão; o agente principal de chat usava a implementação TypeScript mais antiga e performava pior em buscas. Com a migração completa confirmada (40/40 testes Python passando, paridade funcional verificada), manter dois caminhos paralelos só adicionava complexidade.
**Trade-off:** Sem fallback TypeScript — se o serviço Python (`uvicorn app:app --port 8000`) não estiver rodando, as tools retornam erro claro em vez de degradação silenciosa.
**Impact:** `weather.tools.ts`, `browser.tools.ts`, `web.tools.ts` e `image-search.service.ts` drasticamente simplificados. Testes `web-tools-wave1.test.ts` atualizados.

### AD-013: Reorganizar agents/ em pacotes por especialista — Opção A (2026-05-15)

**Decision:** Cada especialista Python tem sua própria pasta package dentro de `agents/`: `web/`, `weather/`, `browser/`, `image_search/`, `plot/`, `shared/`. Um único `app.py` no topo agrega todas as rotas. `pythonpath = ["."]` no `pyproject.toml`.
**Reason:** `plot_service/` era um monolito com todos os especialistas misturados, violando o princípio de responsabilidade única e dificultando navegação e evolução independente.
**Trade-off:** Opção A (single app, pacotes separados) vs Opção B (serviços separados). A escolhida é mais simples de operar (um processo, uma porta) mantendo separação de responsabilidade.
**Impact:** `plot_service/` deletado. Entry point uvicorn: `app:app`. Imports atualizados de `from plot_service.X` para `from X` (novo pythonpath).

### AD-015: Configs de AI provider armazenadas por usuário no banco (2026-05-15)

**Decision:** API key, modelo e URL base de cada provider são guardados em `user_ai_configs` (uma linha por usuário+provider). Esses valores sobrescrevem as variáveis de ambiente na cadeia de chamada ao LLM.
**Reason:** Múltiplos usuários precisam de chaves/modelos distintos sem ter de editar o `.env` do servidor. O padrão espelha a tabela `connectors` já existente.
**Trade-off:** API keys ficam em texto plano no PostgreSQL (sem criptografia adicional além da segurança do banco).
**Impact:** `ai-provider.config.ts` recebe `UserAiConfigOverride`; `chat.controller` busca a config antes de iniciar o stream; todos os caminhos de chamada ao LLM (incluindo `repair-tool-args`) propagam o override.

### AD-016: Validação de provider em `updateUserSettings` aceita qualquer nome válido (2026-05-15)

**Decision:** Removida a verificação `getAvailableAiProviders().includes(provider)` em `updateUserSettings`. Agora qualquer valor válido ('groq' | 'openrouter' | 'ollama') é aceito.
**Reason:** A verificação bloqueava usuários de selecionar um provider que não tivesse env var configurada no servidor — mas agora o usuário pode suprir a API key via `user_ai_configs`. O erro real ocorre no momento do chat, com mensagem clara, se as credenciais não estiverem disponíveis.
**Trade-off:** Usuário pode salvar um provider sem credenciais configuradas e só descobre o problema ao enviar uma mensagem.
**Impact:** Fluxo de configuração da aba "Modelos" funciona para todos os 3 providers sem depender de env vars do servidor.

### AD-017: Coordinator Agent como ponto de entrada unificado para tools Python (2026-05-15)

**Decision:** Novo módulo `agents/coordinator/` com endpoint `/agents/coordinator/run` que aceita `CoordinatorRunRequest` padronizado para todas as tools. Coordinator usa LLM para interpretar intenção do usuário, formatar inputs para os especialistas, e propagar `ai_provider` + `ai_config` do usuário.
**Reason:** Tools individuais falhavam: `generate_plot` → NO_DATA (dados não chegavam formatados), `web_search` → sem resultados (sem API key + sem fallback), `ai_provider` do usuário não propagava ao Python.
**Trade-off:** Adiciona uma chamada LLM extra por invocação de tool (latência ~100-500ms). Mitigado por `tool_params` que permite bypass do LLM quando o TypeScript já tem dados formatados.
**Impact:** TypeScript tools passam a chamar `/agents/coordinator/run` em vez de endpoints individuais. Endpoints especialistas permanecem inalterados (retrocompatível).

### AD-019: Agente central de chat migrado para Python — TypeScript vira proxy fino (2026-05-15)

**Decision:** O agente central de chat (`streamAgentReplyWithTools` em `ai.service.ts`) é migrado para Python em `agents/chat/agent.py`. Usa `AsyncOpenAI` diretamente com loop de streaming, idêntico ao TypeScript atual. TypeScript (`chat.controller.ts`) vira proxy fino: valida auth, faz DB reads, monta `ChatAgentRunRequest`, encaminha para `/agents/chat/run` e proxy-stream a resposta SSE — interceptando `TOOL_CALL_RESULT` de `generate_plot` para chamar `persistPlotArtifact`.
**Reason:** Toda lógica de IA fica em Python (coordinator + especialistas + agente central), eliminando a divisão de responsabilidade de IA entre TypeScript e Python. Mesmo padrão de framework em toda a cadeia.
**Trade-off:** TypeScript continua necessário para auth (JWT) e persistência (BD). Python não tem acesso ao banco. `generate_dashboard` e Metabase permanecem no TypeScript (AD-009).
**Impact:** `streamAgentReplyWithTools` removida do TypeScript. Novo `agents/chat/`. Novo `backend/src/services/chat-proxy.service.ts`. `modelTools` TypeScript reduzido às tools remanescentes.

### AD-031: Migração das tools Metabase para Python — config via ChatAgentRunRequest (2026-05-18)

**Decision:** As 7 tools Metabase (`search_metabase`, `list_dashboards`, `list_cards`, `list_databases`, `get_dashboard`, `get_card`, `preview_metabase_query`) foram portadas para `agents/metabase/service.py`. A config Metabase (siteUrl, apiKey, secretKey) é resolvida pelo backend TypeScript antes de chamar `/agents/chat/run` e propagada como `metabaseConfig` no `ChatAgentRunRequest` → `CoordinatorContext` → `metabase/service.py`.
**Reason:** As tools Metabase estavam em TypeScript mas eram código morto — o fluxo de chat migrou para Python (AD-019) sem incluí-las. Manter código morto confunde leitores e dificulta a escrita do TCC. A migração completa elimina a divisão de responsabilidade de IA entre TypeScript e Python.
**Trade-off:** A config Metabase (incluindo `secretKey` para embed) trafega no body HTTP TypeScript→Python. Sem encriptação adicional além do TLS.
**Impact:** `dashboard.tools.ts` e `metabase.service.ts` deletados. Arquivos órfãos de web/weather/browser/image TypeScript também deletados. `tools/index.ts` contém apenas `generate_dashboard` e `generate_plot`. 85/85 testes Python passando.

### AD-020: Precedência de credenciais de IA — env por padrão, override só com valor real (2026-05-15)

**Decision:** O chat/coordinator devem usar credenciais do `.env` por padrão. Configuração de usuário (`user_ai_configs`) só é enviada/aplicada quando pelo menos um campo está preenchido com valor não vazio.
**Reason:** Erro 401 ("Missing Authentication header") ocorria porque o serviço Python não carregava `.env` no bootstrap, recebia overrides vazios do banco/UI, ou podia usar uma chave salva no provider errado.
**Trade-off:** Adiciona sanitização extra e bootstrap de env no serviço Python.
**Impact:** `agents/app.py` carrega `.env` (agents/raiz/backend); `chat.controller.ts` não força fallback de provider por disponibilidade de env; `user-ai-config.service.ts` normaliza strings vazias para `null`; `chat/agent.py` sanitiza override antes de resolver provider.

### AD-021: Validar compatibilidade de API key por provider (2026-05-15)

**Decision:** Chaves salvas por usuário precisam ser compatíveis com o provider selecionado: OpenRouter começa com `sk-or-`; Groq começa com `gsk_`; Ollama aceita qualquer valor não vazio.
**Reason:** A configuração `user_ai_configs` para `openrouter` estava com uma chave Groq (`gsk_...`), então o runtime enviava a chave errada para `https://openrouter.ai/api/v1` e recebia 401. A `OPENROUTER_API_KEY` correta do `.env` autenticava diretamente com status 200.
**Trade-off:** A validação usa prefixos conhecidos dos providers, o que é simples e suficiente para impedir a troca acidental vista no projeto.
**Impact:** `settings.controller.ts` bloqueia salvamento incompatível; `ai-provider.config.ts` e `shared/ai_provider_config.py` ignoram override incompatível quando existe fallback válido no `.env`; teste `backend/tests/ai-provider-config.test.ts` cobre o caso.

### AD-027: _extract_text_from_content helper no chat agent (2026-05-16)

**Decision:** Função `_extract_text_from_content(content: str | list) -> str` adicionada em `agents/chat/agent.py` para normalizar content antes de `.strip()` e antes de passar para campos `str`.
**Reason:** Após AD-023, `content` pode ser lista. `_should_disable_tools_for_message` e montagem do `CoordinatorRunRequest` falhavam com AttributeError ou ValidationError.
**Impact:** Fixes R-08 da wave 2 de agent-bugs-fix.

### AD-028: TOOL_CALL_RESULT não envia messageId sintético (2026-05-16)

**Decision:** O evento `TOOL_CALL_RESULT` do agente Python não inclui `messageId`.
**Reason:** O ID sintético `"tool-{tool_call_id}"` não existe na tabela `messages` do banco. `assertMessageBelongsToChat` lançava exceção → proxy TypeScript enviava frame bruto com `png_base64` → frontend não reconhecia → nenhum gráfico exibido.
**Impact:** Fixes R-09 — generate_plot agora exibe o gráfico.

### AD-029: Column matching case-insensitive no plot agent (2026-05-16)

**Decision:** `_run_llm_plot_task` normaliza nomes de coluna via `columns_lower = {c.lower(): c for c in columns}` antes de validar `spec.x`/`spec.y`. Erros de mismatch usam `recoverable=False`.
**Reason:** LLM retornava `"date"` quando CSV tinha `"Date"` → PlotPlanningError(recoverable=True) → loop infinito no chat.
**Impact:** Fixes R-10 — generate_plot com CSV converge sem loop.

### AD-030: Strip image_url de mensagens não-recentes em _build_model_messages (2026-05-16)

**Decision:** `_build_model_messages` identifica a última mensagem do usuário (`last_user_idx`) e filtra partes `image_url` de todas as outras mensagens.
**Reason:** Após AD-023, imagens acumulavam no histórico e eram enviadas ao LLM em cada chamada, poluindo contexto e aumentando custo/latência.
**Impact:** Fixes R-11 — contexto limpo para o LLM em mensagens subsequentes.

### AD-022: Omitir schemas de tools em mensagens conversacionais simples (2026-05-15)

**Decision:** Para saudações e mensagens curtas sem intenção clara de ferramenta, o chat agent Python não envia `tools` nem `tool_choice` ao modelo.
**Reason:** Ollama continuava chamando `web_search` para "oi" quando recebia o schema das tools, mesmo com tentativa de bloquear tool choice.
**Trade-off:** Mensagens curtas como perguntas vagas podem não acionar tools automaticamente; o usuário ainda pode pedir explicitamente "pesquise", "clima", "gráfico", URL etc.
**Impact:** `agents/chat/agent.py` tem gate de intenção por mensagem; testes verificam que `tools` não é enviado para "oi".

### AD-018: DuckDuckGo descartado — web_search requer API key explícita (2026-05-15)

**Decision:** DuckDuckGo como fallback gratuito de busca web foi removido do escopo do Coordinator Agent. `web_search` requer `BRAVE_SEARCH_API_KEY` ou `TAVILY_API_KEY` configurada; sem chave, retorna erro explícito.
**Reason:** Usuário optou por não adicionar dependência extra (`duckduckgo-search`). Web search sem API key é tratado como requisito de configuração, não como fallback silencioso.
**Trade-off:** Sem API key configurada, `web_search` falha com erro claro em vez de degradar graciosamente.
**Impact:** Nenhuma alteração em `web/service.py` para DuckDuckGo. Usuários precisam configurar BRAVE_SEARCH_API_KEY ou TAVILY_API_KEY no `.env` do serviço Python para usar busca web.

### AD-023: Tipos de content aceitam str | list em ChatEnrichedMessage e AgentMessage (2026-05-15)

**Decision:** `ChatEnrichedMessage.content` e `AgentMessage.content` passam de `str` para `str | list`.
**Reason:** TypeScript `enrichMessagesWithAttachments` serializa imagens como array de partes OpenAI. Python rejeitava com 422 e travava o chat para todos os prompts futuros.
**Trade-off:** A mudança não afeta testes existentes. OpenAI API aceita ambos os formatos nativamente.
**Impact:** Fixes BUG-01 do agent-bugs-fix.

### AD-024: Coordinator extrai base64 de imagem diretamente das mensagens (2026-05-15)

**Decision:** Para `image_search`, o coordinator percorre as mensagens em ordem reversa e extrai o primeiro `data:...;base64,` encontrado em `image_url` parts do content.
**Reason:** `CoordinatorAttachment` não tem `base64Content`. TypeScript embute a imagem no content da mensagem. Adicionar campo ao contrato seria mais invasivo.
**Trade-off:** Suporta apenas a primeira imagem encontrada nas mensagens (MVP suficiente). Se o usuário tiver múltiplas imagens em mensagens diferentes, usa a mais recente.
**Impact:** Fixes BUG-02 do agent-bugs-fix.

### AD-025: generate_plot usa conteúdo enriquecido da mensagem como prompt (2026-05-15)

**Decision:** Coordinator extrai o texto da última mensagem do usuário (incluindo `<attached_files_context>`) como prompt para o PlotRunRequest, em vez de usar apenas `request.user_message`.
**Reason:** TypeScript embute o texto extraído dos attachments (CSV/TSV) dentro do content da mensagem via `enrichMessagesWithAttachments`. `PlotRunRequest.attachments=[]` porque TypeScript não envia attachments separados. `load_dataframe` parseia CSV/TSV diretamente do `prompt`.
**Trade-off:** Prompt pode ficar grande se o attachment tiver muito texto. Limites existentes em `load_dataframe` protegem.
**Impact:** Fixes BUG-03 do agent-bugs-fix.

### AD-026: browser/service.py delega para run_web_extract (2026-05-15)

**Decision:** `run_browser_operation` passa a ser async e chama `run_web_extract` internamente, retornando o conteúdo textual da página no novo campo `BrowserOutput.text`.
**Reason:** Validar a URL sem buscar conteúdo era inútil — o LLM não tinha dados para responder ao usuário.
**Trade-off:** Adiciona latência de HTTP fetch. `browser/service.py` vira wrapper de `web_extract`.
**Impact:** Fixes BUG-04 do agent-bugs-fix.

### AD-008: Centralize Python environment/dependency files at `agents/` level (2026-05-14)

**Decision:** `.venv`, `requirements.txt` and `pyproject.toml` move from `agents/plot_service` to `agents/`.
**Reason:** Future multiagent setup needs one shared Python runtime/dependency management base.
**Trade-off:** Agent-local setup commands change; docs need updates.
**Impact:** Agent subfolders keep code/tests/env-sensitive files, while runtime/tooling is shared.

### AD-009: Exclude Metabase tools from current migration waves (2026-05-14)

**Decision:** Metabase toolset is excluded from current multiagent migration waves, alongside `generate_dashboard`.
**Reason:** User prioritized migration focus on non-Metabase tools first.
**Trade-off:** Metabase remains in legacy TypeScript path for now.
**Impact:** Wave plan now covers web/image/browser/weather only.

### AD-010: Enable incremental backend fallback flags for web specialist rollout (2026-05-14)

**Decision:** Web specialist routing uses flags (`AGENT_WEB_ENABLED`, `AGENT_WEB_FALLBACK_LEGACY`) and image-search web delegation uses separate flags (`AGENT_IMAGE_WEB_DELEGATION_ENABLED`, `AGENT_IMAGE_WEB_FALLBACK_LEGACY`).
**Reason:** Allows progressive rollout and fast rollback per flow without impacting other tools.
**Trade-off:** More env configuration complexity.
**Impact:** Wave 1 can go live guarded; Wave 2 can be enabled independently.

### AD-011: image_search_service usa LLM vision com fallback determinístico (2026-05-14)

**Decision:** `image_search_service.py` chama LLM com imagem em base64 (mesma lógica do TypeScript — `generateImageSearchPlan`) para gerar `visualSummary`, `hypotheses` e `queries`. Sem API key configurada, usa fallback determinístico por nome de arquivo.
**Reason:** O TypeScript usa `chat.completions.create` com modelo de visão. A paridade foi implementada via `AsyncOpenAI` com o mesmo prompt e estrutura JSON.
**Trade-off:** Requer API key configurada (`GROQ_API_KEY`, `OPENROUTER_API_KEY` ou `AI_API_KEY`). Fallback funciona sem chave mas sem análise visual real.
**Impact:** Wave 2 (image_search) agora tem paridade funcional completa com o TypeScript.

### AD-012: Plot agent usa LLM via MAF plot_agent quando API key disponível (2026-05-14)

**Decision:** `create_plot_agent_composition()` cria `OpenAIChatClient` automaticamente a partir das env vars (via `try_get_ai_provider_config`). Quando cliente disponível, `plot_runner` usa `_make_llm_runner(plot_agent)` — envia task context + schema das colunas ao `plot_agent.run()` e parseia o `PlotSpec` JSON retornado. Sem API key, usa `_run_deterministic_plot_task`.
**Reason:** Ativação progressiva: testes continuam passando sem env vars (modo determinístico); em produção com API key o MAF PlotAgent é invocado de verdade.
**Trade-off:** LLM pode retornar nomes de colunas inválidos — validação de coluna explícita adicionada antes de renderizar.
**Impact:** Modo determinístico preservado como fallback; LLM via MAF é o caminho padrão com API key.

---

## Paridade das Tools Python vs TypeScript (atualizado 2026-05-18)

| Tool | TypeScript (removido) | Python | Status |
|------|----------------------|--------|--------|
| `web_search` + `web_extract` | ~~`web.tools.ts` + arquivos órfãos~~ | `web/service.py` | ✅ Arquivos TS deletados |
| `get_weather` | ~~`weather.tools.ts` + arquivos órfãos~~ | `weather/service.py` | ✅ Arquivos TS deletados |
| `open_browser` | ~~`browser.tools.ts` + arquivos órfãos~~ | `browser/service.py` | ✅ Arquivos TS deletados |
| `image_search` | ~~`image-search.service.ts` + arquivos órfãos~~ | `image_search/service.py` | ✅ Arquivos TS deletados |
| `generate_plot` | `generate-plot.tool.ts` (permanece — DB/artefato) | `plot/agent.py` | ✅ Delega ao Python, persiste PNG no BD |
| `search_metabase` | ~~`dashboard.tools.ts`~~ | `metabase/service.py` | ✅ Migrado para Python (AD-031) |
| `list_dashboards` | ~~`dashboard.tools.ts`~~ | `metabase/service.py` | ✅ Migrado para Python (AD-031) |
| `list_cards` | ~~`dashboard.tools.ts`~~ | `metabase/service.py` | ✅ Migrado para Python (AD-031) |
| `list_databases` | ~~`dashboard.tools.ts`~~ | `metabase/service.py` | ✅ Migrado para Python (AD-031) |
| `get_dashboard` | ~~`dashboard.tools.ts`~~ | `metabase/service.py` | ✅ Migrado para Python (AD-031) |
| `get_card` | ~~`dashboard.tools.ts`~~ | `metabase/service.py` | ✅ Migrado para Python (AD-031) |
| `preview_metabase_query` | ~~`dashboard.tools.ts`~~ | `metabase/service.py` | ✅ Migrado para Python (AD-031) |
| `generate_dashboard` | `generate-dashboard.tool.ts` (permanece — deferred) | — | ⏳ Deferred |

**Status dos testes Python:** 85/85 passando (2026-05-18, pós-migração Metabase).
**Status do backend TypeScript:** `npm run build` passando (2026-05-18).
**Status frontend:** `npm run build` passando (2026-05-15).

---

## Active Blockers

### B-001: Backend gate has unrelated generate-dashboard PDF failure (2026-05-13)

**Context:** While implementing plot-agent-tool T1, `cd backend && npm test` ran the new plot schema tests successfully but failed `backend/tests/generate-dashboard.test.ts`.
**Failure:** `PDF export keeps real data lines instead of summary-only markdown-like output` expected `/Brasil|Argentina|Chile|Mexico/` but extracted text was empty.
**Impact:** T1-specific tests pass, but the task gate cannot be fully green until the existing PDF export test is fixed.

---

## Lessons Learned

### L-002: image_search LLM vision implementada com fallback gracioso (2026-05-14)

**Context:** `image-search.service.ts` usa visão LLM para analisar imagem. Python port agora faz o mesmo via `AsyncOpenAI` com mesmo prompt/schema. Fallback determinístico ativado automaticamente se nenhuma API key está configurada.
**Problem:** Resolvido — `_generate_image_search_plan()` em `image_search_service.py` é fiel ao TypeScript `generateImageSearchPlan`.
**Solution:** `try_get_ai_provider_config()` tenta criar config a partir de env vars; se falhar (sem chave), `_fallback_plan()` é usado. Testes continuam passando em ambos os casos.
**Prevents:** N/A — resolvido.

### L-003: getAiClient e getAiModel devem sempre receber provider e userConfig juntos (2026-05-15)

**Context:** `getAiModelForProvider(context?.aiProvider)` estava correto, mas `getAiClient()` era chamado sem argumentos. O client (baseURL + apiKey) não mudava ao trocar de provider.
**Problem:** Erros "modelo não encontrado" ao usar Groq ou OpenRouter, porque o HTTP client ainda apontava para o endpoint Ollama padrão.
**Solution:** Qualquer chamada a `getAiClient` deve receber `(preferredProvider, userConfig)`. Idem para `repairToolArgs`. Se um dos dois for omitido, o comportamento será incorreto mesmo que o outro esteja certo.
**Prevents:** Recorrência do bug de provider — sempre passe ambos os parâmetros em conjunto.

### L-004: OpenRouter 401 pode ser chave de outro provider salva no banco (2026-05-15)

**Context:** OpenRouter continuava retornando erro de autenticação mesmo com `.env` correto e autenticação direta funcionando.
**Problem:** A linha `user_ai_configs(provider='openrouter')` tinha uma chave Groq (`gsk_...`). Como a config do usuário tem prioridade, o runtime ignorava `OPENROUTER_API_KEY`.
**Solution:** Limpar a chave errada no banco, validar prefixo no salvamento e ignorar override incompatível quando há fallback `.env`.
**Prevents:** Diagnóstico falso de problema em URL/header OpenRouter quando a causa é estado salvo incorreto.

### L-005: Alguns endpoints OpenAI-compatible ignoram `tool_choice="none"` se `tools` é enviado (2026-05-15)

**Context:** Ollama pesquisava "oi" na internet mesmo após tentar bloquear tools.
**Problem:** Enviar o schema completo de tools ainda influenciava o modelo local.
**Solution:** Para mensagens conversacionais simples, omitir completamente `tools` e `tool_choice`.
**Prevents:** Chamadas de tools indesejadas em saudações, small talk e mensagens curtas sem intenção operacional.

### L-001: Current frontend persists renderable tool results inside assistant message markers (2026-05-13)

**Context:** Existing generated dashboard, weather, web and Metabase results are parsed from AG-UI tool results and persisted as hidden `<!--LOGOS_TOOL_RESULT:...-->` markers in assistant message content.
**Problem:** New plot artifacts must survive reload and render inline without disrupting normal Markdown content.
**Solution:** Reuse the same persisted tool-result pattern or define a compatible artifact type rendered by `ChatMessage`.
**Prevents:** Losing plot UI after refresh or storing only plain assistant text.

---

## Quick Tasks Completed

| # | Description | Date | Commit | Status |
| --- | --- | --- | --- | --- |
| 1 | Bug: `getAiClient()` sem provider em `ai.service.ts` — client HTTP sempre apontava para o provider padrão do `.env` mesmo quando outro provider estava selecionado. Fix: passar `context?.aiProvider` e `context?.userAiConfig` à chamada. | 2026-05-15 | — | ✅ |
| 2 | Feature: User AI Provider & Model Settings — tabela `user_ai_configs`, endpoints CRUD, aba "Modelos" na UI. Configs por usuário sobrescrevem env vars. | 2026-05-15 | — | ✅ |
| 3 | Runtime hardening: validar chaves por provider, limpar OpenRouter com chave Groq salva, omitir tools para mensagens simples no Ollama e ajustar UX do input do chat. | 2026-05-15 | `81e6806` | ✅ |

---

## Deferred Ideas

- [x] Migrate all existing TypeScript tools to Python specialist agents — concluído (2026-05-18, inclui Metabase via AD-031 e limpeza total de código TS órfão).
- [ ] Adicionar testes de integração end-to-end cobrindo o caminho backend → agente Python para cada tool.
- [ ] Add external object storage for generated artifacts if database storage becomes too heavy.
- [ ] Add full Microsoft Agent Framework handoff workflow for domains where specialist agents should own multi-turn conversation state.

---

## Todos

- [x] After spec approval, create design for Python agent service, backend gateway, database artifact model and frontend inline renderer.
- [ ] Verify exact Microsoft Agent Framework Python APIs during implementation against official docs and installed package.
- [x] Plan tools multiagent migration feature (`spec/design/tasks`) with AG-UI and MAF guidance.
- [x] Move Python runtime dependency files from `agents/plot_service` to `agents/`.
- [x] Finalize T6 incremental execution plan excluding Metabase tools.
- [x] Wave 2 (image_search): análise visual via LLM implementada em `image_search_service.py` — paridade com TypeScript completa.
- [x] Plot agent LLM ativado: `create_plot_agent_composition` usa `OpenAIChatClient` automaticamente quando API key disponível; `_make_llm_runner(plot_agent)` delega planejamento ao MAF PlotAgent.
- [x] Remover implementações TypeScript legadas das tools (weather, browser, web, image-search) — todas delegam diretamente ao Python.
- [x] T1: `UserAiConfigOverride` em `shared/ai_provider_config.py` + override em `plot/agent.py` e `image_search/service.py`.
- [x] T2: `agents/coordinator/contracts.py` — modelos Pydantic com aliases camelCase (CoordinatorRunRequest, CoordinatorContext, CoordinatorAttachment, CoordinatorAiConfig, CoordinatorRunResponse).
- [x] T3: `agents/coordinator/agent.py` — `run_coordinator()` com LLM formatter (AsyncOpenAI) + roteamento para 6 especialistas + fallback determinístico.
- [x] T4: Endpoint `POST /agents/coordinator/run` em `app.py`.
- [x] T5: `agents/chat/contracts.py` — AgUiEventType (10 valores), ChatAgentRunRequest, ChatContext, ChatEnrichedMessage.
- [x] T6: `agents/chat/agent.py` — loop de streaming AG-UI com AsyncOpenAI.
- [x] T7: Endpoint `POST /agents/chat/run` SSE em `app.py`.
- [x] T8: TypeScript proxy fino — `streamAgUiChatReply` delega ao Python, intercepta `generate_plot` para `persistPlotArtifact`.
- [x] T9: Atualizar STATE.md final + MEMORY.md após T8. (`MEMORY.md` não existe no repositório atual.)
- [x] T10: Garantir fallback de credenciais por `.env` e aplicar override do usuário apenas quando configurado.
- [x] T11: Hardening pós-UAT — validar prefixo de API key por provider, impedir web_search desnecessário no Ollama e commitar polish de input do chat.

## Preferences

**Model Guidance Shown:** never
