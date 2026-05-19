# Plano operacional para continuação do TCC

Este arquivo registra o plano de continuidade da escrita do TCC da aplicação Logos AI. O arquivo principal atual do documento é `docs/live.main.tex`; não existe `docs/main.tex`. O PDF atual é `docs/main.pdf`, e `docs/exemplo.pdf` e `docs/Template-Trabalhos-Academicos-UFLA-main/` servem como referência formal do template UFLA.

A documentação de arquitetura detalhada (diagramas, schema, rotas, componentes) está em `docs/arquitetura.md`.

## Estado do documento

O texto já possui todos os cinco capítulos completos: introdução, fundamentação teórica, desenvolvimento da solução, resultados e discussão, e conclusão. A versão cita PostgreSQL via `pg` e `DATABASE_URL` corretamente. O backend usa Groq como provedor padrão (modelo configurável por variáveis de ambiente), API compatível com OpenAI.

## Estado da aplicação (auditado em 2026-05-16)

A **Logos AI** é uma aplicação web full-stack de chat conversacional com IA. Arquitetura cliente-servidor:

### Frontend
- React 18 + TypeScript + Vite
- Páginas: `LoginPage`, `ChatPage`, `SettingsPage`, `GenerateDashboardReplayPage`
- Contextos: `AuthContext` (JWT, usuário), `ChatContext` (chats, projetos)
- Componentes de chat: `ChatWindow`, `ChatInput`, `ChatMessage`, `Sidebar`
- Cards especializados: `WeatherCard`, `DashboardCard` (Metabase embed), `MetabaseQueryCard`, `GeneratedArtifactsCard` (chart/table/kpi/error), `PlotImageCard`, `WebSourcesCard`
- Serviços: `chat.service.ts`, `auth.service.ts`, `settings.service.ts`, `connectors.service.ts`, `projects.service.ts`, `account.service.ts`
- Cliente de streaming: `streamAgUiChatReply()` — SSE reader loop com handlers `onChunk`, `onToolResult`, `onStatus`, `onDone`, `onError`

### Backend
- Node.js + Fastify + TypeScript
- Plugins: `@fastify/jwt`, `@fastify/cors`, `@fastify/multipart`
- Validação de entrada: Zod
- Autenticação: JWT + bcryptjs (hash de senhas)
- Grupos de rotas: `/auth`, `/chats`, `/settings`, `/connectors`, `/projects`, `/health`
- Serviço de IA: `streamAgentReplyWithTools()` — streaming com OpenAI SDK (compatível), ciclo de tool calling, reparo automático de argumentos
- Geração de título: `generateChatTitle()` — chamada não-streaming ao modelo

### Banco de dados (PostgreSQL — 12 tabelas)
`users`, `projects`, `chats`, `project_sources`, `messages`, `attachments`, `message_attachments`, `generated_dashboard_artifacts`, `plot_artifacts`, `user_settings`, `connectors`, `user_ai_configs`

**Relacionamentos principais:**
- `users` é âncora central → CASCADE DELETE para todas as entidades vinculadas
- `chats.project_id` → `projects.id` (ON DELETE SET NULL)
- `messages` e `attachments` → `chats` (CASCADE)
- `message_attachments` — tabela de junção N:M entre `messages` e `attachments`
- `user_settings` — 1:1 com `users`
- `user_ai_configs` — UNIQUE (user_id, provider)
- `connectors` — UNIQUE (user_id, provider, name)

### Ferramentas do agente (registradas em `backend/src/tools/index.ts`)
`generate_dashboard`, `generate_plot`, `web_search`, `web_extract`, `image_search`, `search_metabase`, `list_databases`, `list_dashboards`, `list_cards`, `get_dashboard`, `get_card`, `preview_metabase_query`

### Provedores de IA suportados
- **Groq** (padrão) — API compatível OpenAI
- **OpenRouter** — via AI_BASE_URL
- **Ollama** — local via AI_BASE_URL
- Seleção por: body da requisição → config do usuário (`user_ai_configs`) → variáveis de ambiente

### Protocolo de streaming (AG-UI)
Endpoint: `POST /chats/:chatId/ag-ui`
Eventos SSE emitidos: `RUN_STARTED`, `TEXT_MESSAGE_START`, `TEXT_MESSAGE_CONTENT` (delta chunks), `TOOL_CALL_START`, `TOOL_CALL_ARGS`, `TOOL_CALL_END`, `TOOL_CALL_RESULT`, `RUN_FINISHED`, `RUN_ERROR`

## Capítulos esperados

A estrutura textual final deve seguir:

```latex
\chapter{INTRODUÇÃO}\label{sec:introducao}
\chapter{FUNDAMENTAÇÃO TEÓRICA}\label{sec:fundamentacao}
\chapter{DESENVOLVIMENTO DA SOLUÇÃO}\label{sec:desenvolvimento}
\chapter{RESULTADOS E DISCUSSÃO}\label{sec:resultados}
\chapter{CONCLUSÃO}\label{sec:conclusao}
```

## Regras de escrita

Escrever em português acadêmico, claro e direto. Não usar tom publicitário. Não afirmar avaliação com usuários, deploy em produção, métricas quantitativas ou testes automatizados extensivos. Usar "validação funcional" para testes manuais de fluxo. Usar "modelo compatível com API OpenAI" ao descrever a integração, citando Groq apenas como provedor padrão configurado. Diferenciar implementação realizada de trabalhos futuros.

## Pendências do texto

- [ ] Seção de arquitetura no cap. DESENVOLVIMENTO ainda não tem figuras — os diagramas de `docs/arquitetura.md` podem ser exportados como imagens e incluídos como `\figura` no LaTeX
- [ ] A seção sobre banco de dados menciona as tabelas principais mas pode ser expandida com o schema completo (12 tabelas auditadas)
- [ ] O projeto usa `projects` e `project_sources` (fontes permanentes vinculadas a projetos), mas o texto atual não menciona essa funcionalidade — avaliar se deve ser incluída
- [ ] O texto menciona ferramentas de clima e navegação, mas o código tem `web_search`, `web_extract`, `image_search`, `generate_dashboard`, `generate_plot` — revisar e alinhar
- [ ] `user_ai_configs` permite configuração de provedor por usuário (Groq/OpenRouter/Ollama), não mencionado no texto atual

## Validação

Após editar, compilar LaTeX, verificar referências/citações indefinidas, garantir que `docs/main.pdf` reflita a versão mais recente e confirmar que o banco antigo não aparece mais no texto final. Conferir também a presença coerente de PostgreSQL, AG-UI, Metabase e conectores.
