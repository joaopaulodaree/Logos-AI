# Documentação de Arquitetura — Logos AI

> Referência técnica para uso na redação do TCC (seção DESENVOLVIMENTO DA SOLUÇÃO).
> Última atualização: 2026-05-16

---

## 1. Visão Geral

A Logos AI é uma aplicação web full-stack organizada em **quatro camadas principais**:

- **Frontend** — React 18 + TypeScript + Vite, rodando no navegador
- **Backend** — Node.js + Fastify + TypeScript, exposto como API HTTP/REST + SSE
- **Serviço de Agentes Python** — FastAPI + Python, responsável por todo o streaming AG-UI e execução de ferramentas
- **Banco de dados** — PostgreSQL (via biblioteca `pg`), com 12 tabelas relacionais

Serviços externos:
- Provedor de IA compatível com API OpenAI (Groq por padrão, OpenRouter ou Ollama via variáveis de ambiente) — consumido pelo **Serviço de Agentes Python** e pelo backend (apenas para geração de título)
- Open-Meteo (previsão do tempo) — consumido pelo **Serviço de Agentes Python**
- Brave Search / Tavily (busca web) — consumido pelo **Serviço de Agentes Python**
- Metabase (REST API para dashboards e queries) — consumido pelo **Serviço de Agentes Python** (especialista `metabase/`)

---

## 2. Arquitetura Geral (Camadas)

```
┌─────────────────────────────────────────────────────────────────┐
│  BROWSER                                                        │
│  Requisições HTTP/HTTPS · SSE (text/event-stream)              │
│  Fetch API · localStorage (auth_token)                          │
└───────────────────────┬─────────────────────────────────────────┘
                        │ HTTP REST + SSE stream
┌───────────────────────▼─────────────────────────────────────────┐
│  FRONTEND (React + TypeScript + Vite)                           │
│                                                                 │
│  Pages: LoginPage, ChatPage, SettingsPage, ReplayPage           │
│  Contexts: AuthContext (JWT/user), ChatContext (chats/projects) │
│  Components: ChatWindow, ChatInput, ChatMessage, Sidebar        │
│              WeatherCard, DashboardCard, PlotImageCard          │
│              GeneratedVisualization cards, WebSourcesCard       │
│  Services: chat.service.ts, auth.service.ts,                    │
│            settings.service.ts, connectors.service.ts           │
│  AG-UI Client: streamAgUiChatReply() — SSE reader loop          │
└───────────────────────┬─────────────────────────────────────────┘
                        │ HTTP REST
┌───────────────────────▼─────────────────────────────────────────┐
│  BACKEND (Node.js + Fastify + TypeScript)                       │
│                                                                 │
│  Rotas: /auth/* · /account/* · /chats/* · /settings/*          │
│         /connectors/* · /projects/* · /health                  │
│  Controllers: auth, account, chat, settings, connectors,        │
│               projects                                          │
│  AI Service: generateChatTitle() (único uso direto de IA)       │
│  Ferramentas Node.js (registradas, não chamadas no fluxo        │
│  principal de chat — mantidas para geração de artefatos):       │
│    generate_dashboard, generate_plot                            │
│  Proxy de Chat: chat-proxy.service.ts intercepta stream         │
│                 para persistir plot_artifacts no PostgreSQL     │
│  Segurança: JWT (@fastify/jwt) · bcryptjs · Zod · CORS          │
└────┬──────────┬──────────┬──────────────────────────────────────┘
     │          │          │
     ▼          ▼          │ HTTP POST (proxy streaming SSE)
PostgreSQL  Provedor IA   │ CHAT_AGENT_BASE_URL/agents/chat/run
(dados)     (só título)   │
                          ▼
┌─────────────────────────────────────────────────────────────────┐
│  SERVIÇO DE AGENTES PYTHON (FastAPI, porta 8001)                │
│                                                                 │
│  Agentes: chat · coordinator · plot · web ·                     │
│           browser · weather · image_search · metabase           │
│                                                                 │
│  Chat Agent: implementa protocolo AG-UI, chama Coordinator      │
│  Coordinator: roteia chamadas de ferramentas para especialistas  │
│  Ferramentas ativas no Chat Agent:                              │
│    generate_plot, web_search, web_extract, get_weather,         │
│    search_metabase, list_dashboards, list_cards, list_databases, │
│    get_dashboard, get_card, preview_metabase_query              │
│  Ferramentas via Coordinator (rota direta):                     │
│    image_search, open_browser                                   │
└────┬──────────┬──────────┬──────────┬──────────────────────────┘
     ▼          ▼          ▼          ▼
Provedor IA  Open-Meteo  Brave Search  Metabase REST API
                         / Tavily
```

---

## 3. Rotas HTTP do Backend

### Autenticação (`/auth`)

| Método | Rota            | Descrição                         | Auth |
|--------|-----------------|-----------------------------------|------|
| POST   | /auth/register  | Cadastro de usuário               | —    |
| POST   | /auth/login     | Login, retorna JWT                | —    |
| GET    | /auth/me        | Retorna dados do usuário logado   | JWT  |

### Conta (`/account`)

| Método | Rota              | Descrição                    | Auth |
|--------|-------------------|------------------------------|------|
| PATCH  | /account/password | Altera senha do usuário      | JWT  |
| DELETE | /account          | Remove conta e todos os dados| JWT  |

### Chats e Mensagens (`/chats`)

| Método | Rota                                                     | Descrição                                      | Auth |
|--------|----------------------------------------------------------|------------------------------------------------|------|
| GET    | /chats                                                   | Lista chats do usuário                         | JWT  |
| POST   | /chats                                                   | Cria novo chat                                 | JWT  |
| PATCH  | /chats/:chatId                                           | Atualiza título do chat                        | JWT  |
| POST   | /chats/:chatId/title/suggest                             | Gera título automático via IA                  | JWT  |
| DELETE | /chats/:chatId                                           | Remove chat e suas mensagens                   | JWT  |
| GET    | /chats/:chatId/messages                                  | Lista mensagens do chat                        | JWT  |
| POST   | /chats/:chatId/messages                                  | Persiste mensagem (user ou assistant)          | JWT  |
| PATCH  | /chats/:chatId/messages/:messageId                       | Atualiza mensagem (conteúdo / deleteAfter)     | JWT  |
| POST   | /chats/:chatId/ag-ui                                     | **Endpoint de streaming AG-UI** (proxy Python) | JWT  |
| POST   | /chats/:chatId/attachments                               | Upload de arquivos (multipart)                 | JWT  |
| GET    | /chats/:chatId/attachments/:attachmentId                 | Download de anexo                              | JWT  |
| POST   | /chats/:chatId/generated-dashboard-artifacts             | Persiste artefato de dashboard gerado          | JWT  |
| GET    | /chats/:chatId/generated-dashboard-artifacts/:id/exports/:fmt | Download de export (pdf/xlsx)          | JWT  |
| GET    | /chats/:chatId/plot-artifacts/:artifactId/image          | Retorna imagem PNG de gráfico gerado           | JWT  |

### Configurações (`/settings`)

| Método | Rota                          | Descrição                                  | Auth |
|--------|-------------------------------|--------------------------------------------|------|
| GET    | /settings                     | Retorna configurações do usuário           | JWT  |
| PATCH  | /settings                     | Atualiza theme, language, ai_provider      | JWT  |
| GET    | /settings/ai/providers        | Lista provedores de IA disponíveis         | JWT  |
| GET    | /settings/ai/configs          | Lista configs de IA por provedor           | JWT  |
| PUT    | /settings/ai/configs/:provider| Salva config de IA (api_key, model, url)   | JWT  |
| DELETE | /settings/ai/configs/:provider| Remove config de IA de um provedor         | JWT  |

### Conectores (`/connectors`)

| Método | Rota                      | Descrição                              | Auth |
|--------|---------------------------|----------------------------------------|------|
| GET    | /connectors               | Lista conectores do usuário            | JWT  |
| GET    | /connectors/metabase      | Retorna configuração Metabase do usuário | JWT |
| PUT    | /connectors/metabase      | Salva/atualiza config Metabase         | JWT  |
| DELETE | /connectors/metabase      | Remove conector Metabase               | JWT  |

### Projetos (`/projects`)

| Método | Rota                                         | Descrição                                | Auth |
|--------|----------------------------------------------|------------------------------------------|------|
| GET    | /projects                                    | Lista projetos do usuário                | JWT  |
| POST   | /projects                                    | Cria novo projeto                        | JWT  |
| DELETE | /projects/:projectId                         | Remove projeto (cascata em chats/fontes) | JWT  |
| GET    | /projects/:projectId/sources                 | Lista fontes do projeto                  | JWT  |
| POST   | /projects/:projectId/sources                 | Upload de fonte (multipart)              | JWT  |
| GET    | /projects/:projectId/sources/:sourceId       | Download de fonte                        | JWT  |
| DELETE | /projects/:projectId/sources/:sourceId       | Remove fonte do projeto                  | JWT  |

### Outros

| Método | Rota    | Descrição          |
|--------|---------|--------------------|
| GET    | /health | Health check       |

---

## 4. Schema do Banco de Dados (PostgreSQL)

### Tabelas e relacionamentos

```
users (âncora central)
├── 1:N → projects (ON DELETE CASCADE)
├── 1:N → chats (ON DELETE CASCADE)
├── 1:1 → user_settings (ON DELETE CASCADE)
├── 1:N → user_ai_configs (UNIQUE por provider)
├── 1:N → connectors (UNIQUE por provider+name)
├── 1:N → attachments (ON DELETE CASCADE)
└── 1:N → [via chats] generated_dashboard_artifacts, plot_artifacts

projects
├── 1:N → project_sources (ON DELETE CASCADE)
└── 1:N → chats.project_id (ON DELETE SET NULL)

chats
├── 1:N → messages (ON DELETE CASCADE)
├── 1:N → attachments (ON DELETE CASCADE)
├── 1:N → generated_dashboard_artifacts (ON DELETE CASCADE)
└── 1:N → plot_artifacts (ON DELETE CASCADE)

messages
└── N:M → attachments via message_attachments
```

### Definição das tabelas

**users**
```sql
id TEXT PK
name TEXT UNIQUE
email TEXT UNIQUE
password_hash TEXT
created_at TIMESTAMPTZ
```

**projects**
```sql
id TEXT PK
user_id TEXT FK→users
name TEXT
created_at TIMESTAMPTZ
updated_at TIMESTAMPTZ
```

**chats**
```sql
id TEXT PK
user_id TEXT FK→users
project_id TEXT FK→projects (nullable, ON DELETE SET NULL)
title TEXT DEFAULT 'Novo chat'
created_at TIMESTAMPTZ
updated_at TIMESTAMPTZ
```

**messages**
```sql
id TEXT PK
chat_id TEXT FK→chats
role TEXT CHECK('user'|'assistant')
content TEXT
created_at TIMESTAMPTZ
```

**attachments**
```sql
id TEXT PK
chat_id TEXT FK→chats
user_id TEXT FK→users
original_name TEXT
mime_type TEXT
extension TEXT
size_bytes INTEGER
storage_kind TEXT DEFAULT 'db'
content BYTEA
extracted_text TEXT
processing_status TEXT CHECK('ready'|'error'|'unsupported')
processing_error TEXT
created_at TIMESTAMPTZ
```

**message_attachments** (tabela de junção N:M)
```sql
message_id TEXT FK→messages
attachment_id TEXT FK→attachments
position INTEGER
PRIMARY KEY (message_id, attachment_id)
```

**generated_dashboard_artifacts**
```sql
id TEXT PK
chat_id TEXT FK→chats
user_id TEXT FK→users
message_id TEXT FK→messages (nullable)
tool_call_id TEXT
format TEXT CHECK('pdf'|'xlsx')
scope TEXT CHECK('block'|'dashboard'|'dataset')
source_artifact_id TEXT
target_block_ids JSONB
file_name TEXT
payload JSONB
created_at TIMESTAMPTZ
expires_at TIMESTAMPTZ
```

**plot_artifacts**
```sql
id TEXT PK
chat_id TEXT FK→chats
user_id TEXT FK→users
message_id TEXT FK→messages (nullable)
tool_call_id TEXT
mime_type TEXT CHECK('image/png')
file_name TEXT
size_bytes INTEGER
width INTEGER
height INTEGER
content BYTEA
metadata JSONB
created_at TIMESTAMPTZ
```

**user_settings**
```sql
user_id TEXT PK FK→users (1:1)
theme TEXT DEFAULT 'dark'
language TEXT DEFAULT 'pt-BR'
ai_provider TEXT DEFAULT 'groq'
instructions TEXT
updated_at TIMESTAMPTZ
```

**connectors**
```sql
id TEXT PK
user_id TEXT FK→users
provider TEXT
name TEXT
config TEXT (JSON serializado — inclui siteUrl, apiKey para Metabase)
status TEXT CHECK('connected'|'disconnected'|'error')
created_at TIMESTAMPTZ
updated_at TIMESTAMPTZ
UNIQUE (user_id, provider, name)
```

**user_ai_configs**
```sql
id TEXT PK
user_id TEXT FK→users
provider TEXT CHECK('groq'|'openrouter'|'ollama')
api_key TEXT
model TEXT
base_url TEXT
created_at TIMESTAMPTZ
updated_at TIMESTAMPTZ
UNIQUE (user_id, provider)
```

**project_sources**
```sql
id TEXT PK
project_id TEXT FK→projects
user_id TEXT FK→users
original_name TEXT
mime_type TEXT
extension TEXT
size_bytes INTEGER
storage_kind TEXT DEFAULT 'db'
content BYTEA
extracted_text TEXT
processing_status TEXT CHECK('ready'|'error'|'unsupported')
processing_error TEXT
created_at TIMESTAMPTZ
```

---

## 5. Fluxo de Streaming AG-UI

O endpoint `POST /chats/:chatId/ag-ui` implementa o protocolo AG-UI sobre SSE (Server-Sent Events, `text/event-stream`). O backend Node.js atua como **proxy**: valida o JWT, enriquece o contexto (anexos, fontes de projeto, configurações de IA do usuário) e encaminha a requisição ao **Serviço de Agentes Python** (`CHAT_AGENT_BASE_URL/agents/chat/run`). O protocolo AG-UI é inteiramente implementado no Python Chat Agent.

### Sequência de eventos

```
Frontend          Backend (Fastify)     Python Chat Agent        Coordinator / Especialista
   │                    │                      │                          │
   │── POST /ag-ui ───▶ │                      │                          │
   │                    │ JWT verify + Zod      │                          │
   │                    │ enrichMessages        │                          │
   │                    │ getUserAiConfig       │                          │
   │                    │── POST /agents/chat/run ──────────────────────▶ │
   │◀── RUN_STARTED ──────────────────────── │                          │
   │                    │                      │── chat.completions ──▶ LLM
   │◀── TEXT_MESSAGE_START ────────────────── │                          │
   │◀── TEXT_MESSAGE_CONTENT (delta) ──────── │◀────── delta chunks ─── LLM
   │                    │                      │                          │
   │◀── TOOL_CALL_START ───────────────────── │ (tool selecionado pelo LLM)
   │◀── TOOL_CALL_ARGS ────────────────────── │                          │
   │◀── TOOL_CALL_END ─────────────────────── │                          │
   │                    │                      │── run_coordinator() ────▶│
   │                    │                      │◀── resultado JSON ──────│
   │◀── TOOL_CALL_RESULT ──────────────────── │                          │
   │                    │                      │── nova rodada LLM ──────▶
   │◀── TEXT_MESSAGE_CONTENT ────────────────  │◀── resposta final ────── LLM
   │◀── TEXT_MESSAGE_END ────────────────────  │                          │
   │◀── RUN_FINISHED ──────────────────────── │                          │
   │                    │                      │                          │
   │   [Backend intercepta eventos TOOL_CALL_RESULT com png_base64      ]
   │   [para persistir plot_artifacts no PostgreSQL antes de repassar   ]
   │                    │                      │                          │
   │── PATCH /messages/:id ────────────────▶  │ (frontend persiste resp)
```

### Responsabilidade do chat-proxy.service.ts

O `chat-proxy.service.ts` do backend intercepta cada evento SSE recebido do Python Agent. Quando detecta um `TOOL_CALL_RESULT` com `png_base64` (resultado de `generate_plot`), salva o PNG no banco como `plot_artifact`, substitui o `png_base64` por um endpoint de imagem (`/chats/:id/plot-artifacts/:id/image`) e só então repassa o evento ao frontend.

### Formato dos eventos SSE

```
data: {"type":"TEXT_MESSAGE_CONTENT","messageId":"...","delta":"texto parcial..."}

data: {"type":"TOOL_CALL_START","toolCallId":"call_xyz","toolCallName":"get_weather","parentMessageId":"..."}

data: {"type":"TOOL_CALL_RESULT","toolCallId":"call_xyz","role":"tool","content":"{\"temperature\":22}"}

data: {"type":"RUN_FINISHED","threadId":"...","runId":"..."}

data: {"type":"RUN_ERROR","message":"Descrição do erro"}
```

### Processamento no frontend

O cliente AG-UI (`streamAgUiChatReply`) abre um `ReadableStream` via Fetch, decodifica chunks UTF-8, separa eventos por `\n\n` e despacha para handlers:

- `onChunk(delta)` — atualiza texto parcial na interface
- `onToolResult({ name, content })` — interpreta resultado para renderizar cards
- `onStatus({ type, label })` — exibe indicador de progresso
- `onDone()` — dispara persistência da resposta no backend
- `onError(message)` — apresenta feedback de falha

---

## 6. Serviço de Agentes Python

O diretório `agents/` contém um serviço FastAPI independente que roda na porta **8001** (configurável via `PLOT_AGENT_PORT`). É containerizado via `agents/Dockerfile`.

### Endpoints do Serviço

| Método | Rota                     | Agente        | Descrição                                              |
|--------|--------------------------|---------------|--------------------------------------------------------|
| POST   | /agents/chat/run         | Chat Agent    | Streaming AG-UI completo com tool calling (SSE)        |
| POST   | /agents/coordinator/run  | Coordinator   | Roteia uma chamada de ferramenta para o especialista   |
| POST   | /agents/plot/run         | Plot Agent    | Gera gráfico PNG estático a partir de dados tabulares  |
| POST   | /agents/web/run          | Web Agent     | Busca web (`search`) ou extração de URL (`extract`)    |
| POST   | /agents/image-search/run | Image Search  | Identifica imagem via busca web contextual             |
| POST   | /agents/browser/run      | Browser Agent | Extrai conteúdo de uma URL pública                     |
| POST   | /agents/weather/run      | Weather Agent | Retorna dados meteorológicos atuais via Open-Meteo     |
| POST   | /agents/metabase/run     | Metabase      | Executa operações Metabase (search, dashboards, cards, SQL) |
| GET    | /health                  | —             | Health check                                           |

### Arquitetura interna

```
agents/
├── app.py                  ← FastAPI: registra todos os endpoints
├── chat/
│   ├── agent.py            ← stream_chat_reply(): loop AG-UI + tool calling
│   └── contracts.py        ← ChatAgentRunRequest, AgUiEventType, ChatContext (metabaseConfig)
├── coordinator/
│   ├── agent.py            ← run_coordinator(): roteia para especialista
│   └── contracts.py        ← CoordinatorRunRequest, CoordinatorContext (metabaseConfig)
├── plot/
│   ├── agent.py            ← run_plot_request()
│   ├── planner.py          ← decide tipo de gráfico e colunas
│   ├── renderer.py         ← gera PNG com matplotlib
│   └── data_loader.py      ← carrega CSV/TSV/markdown dos attachments
├── web/
│   └── service.py          ← run_web_search(), run_web_extract() via httpx
├── browser/
│   └── service.py          ← run_browser_operation() — extração de URL
├── weather/
│   └── service.py          ← run_weather_operation() via Open-Meteo
├── image_search/
│   └── service.py          ← run_image_search_agent() — usa LLM + web
├── metabase/
│   ├── contracts.py        ← MetabaseConfig, MetabaseRunRequest e 7 output models
│   └── service.py          ← 7 operações Metabase via httpx + geração de embed URL (HMAC-HS256)
└── shared/
    ├── ai_provider_config.py ← resolve config de provedor (groq/openrouter/ollama/openai)
    └── tool_definitions.py   ← CHAT_TOOL_DEFINITIONS com 11 tools + TOOL_USE_GUIDANCE
```

### Chat Agent — Ferramentas ativas

O `chat/agent.py` expõe ao LLM **11 ferramentas**. Todas são executadas internamente via `run_coordinator()`:

| Ferramenta              | Especialista    | Descrição                                           |
|-------------------------|-----------------|-----------------------------------------------------|
| `generate_plot`         | Plot Agent      | Gera gráfico PNG a partir de dados no chat          |
| `web_search`            | Web Agent       | Busca na web via Brave ou Tavily                    |
| `web_extract`           | Web Agent       | Extrai conteúdo de uma URL pública                  |
| `get_weather`           | Weather Agent   | Retorna clima atual para uma localização            |
| `search_metabase`       | Metabase Agent  | Busca itens Metabase por nome                       |
| `list_dashboards`       | Metabase Agent  | Lista dashboards visíveis pela API key              |
| `list_cards`            | Metabase Agent  | Lista cards/questions visíveis pela API key         |
| `list_databases`        | Metabase Agent  | Lista bancos de dados disponíveis no Metabase       |
| `get_dashboard`         | Metabase Agent  | Retorna dashboard embeddable por id                 |
| `get_card`              | Metabase Agent  | Retorna card/question por id                        |
| `preview_metabase_query`| Metabase Agent  | Executa SQL no Metabase e retorna linhas            |

O Coordinator também suporta `image_search` e `open_browser` (acessíveis diretamente via `POST /agents/coordinator/run`), mas não são expostos como ferramentas do LLM no Chat Agent.

A config Metabase (siteUrl, apiKey, secretKey) é resolvida pelo backend TypeScript antes de chamar `/agents/chat/run` e propagada como `metabaseConfig` no `ChatAgentRunRequest` → `CoordinatorContext`.

---

## 7. Ferramentas do Backend Node.js

As ferramentas abaixo estão registradas em `backend/src/tools/index.ts`. No fluxo principal de chat, o agente Python é responsável por todas as tools de IA; estas ferramentas TypeScript **não são chamadas diretamente pelo endpoint `/ag-ui`**.

| Ferramenta           | Descrição                                                   | Resultado visual         |
|----------------------|-------------------------------------------------------------|--------------------------|
| `generate_dashboard` | Gera dashboard interativo (charts, tabelas, KPIs) a partir de dados tabulares | `GeneratedArtifactsCard` |
| `generate_plot`      | Gera gráfico PNG estático via Serviço de Agentes Python     | `PlotImageCard`          |

> As tools Metabase foram migradas para o Serviço de Agentes Python (`agents/metabase/`) em 2026-05-18 (AD-031). As tools `web_search`, `web_extract`, `get_weather`, `open_browser` e `image_search` foram migradas anteriormente (AD-014, AD-019). O agente de chat Python é a única origem de chamadas de ferramentas no fluxo principal.

---

## 8. Componentes do Frontend

### Árvore de Roteamento

```
App.tsx (React Router)
├── /login          → LoginPage
├── /replay/generate-dashboard → GenerateDashboardReplayPage
├── / (PrivateRoute → ChatProvider)
│   └── ChatPage
│       ├── MainLayout
│       │   ├── Sidebar
│       │   │   ├── Lista de projetos
│       │   │   └── Lista de chats
│       │   └── ChatWindow
│       │       ├── ChatMessage[] (loop)
│       │       │   ├── Markdown renderer (react-markdown + GFM)
│       │       │   ├── KaTeX (expressões matemáticas)
│       │       │   ├── WeatherCard
│       │       │   ├── DashboardCard (iframe Metabase)
│       │       │   ├── MetabaseQueryCard
│       │       │   ├── GeneratedArtifactsCard
│       │       │   │   ├── GeneratedChartCard
│       │       │   │   ├── GeneratedTableCard
│       │       │   │   ├── GeneratedKpiCard
│       │       │   │   └── DashboardFilterBar
│       │       │   ├── PlotImageCard
│       │       │   ├── WebSourcesCard
│       │       │   └── AttachmentList
│       │       └── ChatInput
│       │           └── AttachmentList (preview antes de envio)
│       └── ProjectSourcesPanel (aba de fontes)
└── /settings (PrivateRoute → ChatProvider)
    └── SettingsPage
        ├── Aba: Preferências (theme, language, ai_provider)
        ├── Aba: Instruções (system prompt personalizado)
        ├── Aba: Conectores (Metabase siteUrl + apiKey)
        └── Aba: Provedores de IA (api_key, model, base_url por provider)
```

### Contextos de Estado

**AuthContext**
- Estado: `user`, `isAuthenticated`, `settings` (language, theme)
- Ações: `login()`, `logout()`, `updateSettings()`
- Persiste `auth_token` no `localStorage`

**ChatContext**
- Estado: `chats[]`, `projects[]`, `currentChatId`, `currentProjectId`, `currentWorkspaceTab`
- Ações: `createNewChat()`, `selectChat()`, `removeChat()`, `createProject()`, `removeProject()`, `syncChat()`
- Carrega dados ao autenticar; limpa ao deslogar

---

## 9. Configuração de Provedores de IA

Ambos o Backend Node.js e o Serviço de Agentes Python suportam os mesmos três provedores configuráveis:

| Provedor    | Base URL padrão                        | Variável de modelo          |
|-------------|----------------------------------------|-----------------------------|
| groq        | https://api.groq.com/openai/v1         | `GROQ_MODEL`                |
| openrouter  | https://openrouter.ai/api/v1           | `OPENROUTER_MODEL`          |
| ollama      | http://localhost:11434/v1              | `OLLAMA_MODEL`              |

A seleção do provedor no fluxo de chat é feita por:
1. Preferência enviada pelo frontend na requisição (`aiProvider` no body do `/ag-ui`)
2. Configuração por usuário em `user_ai_configs` (carregada pelo backend e repassada ao Python Agent)
3. Variáveis de ambiente globais do servidor (`AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` no backend; `GROQ_API_KEY` / `OPENROUTER_API_KEY` / `OLLAMA_API_KEY` no serviço Python)

---

## 10. Segurança

| Mecanismo       | Detalhe                                                                 |
|-----------------|-------------------------------------------------------------------------|
| JWT             | `@fastify/jwt` · validado em todas as rotas protegidas                  |
| Hash de senha   | `bcryptjs` · password_hash armazenado, senha nunca em texto claro       |
| Validação       | `zod` em bodies e parâmetros de entrada (Node.js); `pydantic` (Python)  |
| CORS            | `@fastify/cors` · origin configurável por variável `CORS_ORIGIN`        |
| Credenciais IA  | API keys nunca expostas ao frontend · residem no servidor               |
| Isolamento      | Queries sempre filtram por `user_id` autenticado                        |
| Uploads         | `@fastify/multipart` · limite de tamanho por arquivo                    |

---

## 11. Variáveis de Ambiente

### Backend Node.js (`backend/.env`)

| Variável                 | Descrição                                                      |
|--------------------------|----------------------------------------------------------------|
| `DATABASE_URL`           | Connection string PostgreSQL                                   |
| `JWT_SECRET`             | Segredo para assinar tokens JWT                                |
| `AI_API_KEY`             | Chave do provedor de IA padrão (para generateChatTitle)        |
| `AI_BASE_URL`            | URL base da API de IA (compatível com OpenAI)                  |
| `AI_MODEL`               | Modelo padrão a ser usado                                      |
| `CORS_ORIGIN`            | Origin permitida para CORS (ex: `http://localhost:5173`)       |
| `PORT`                   | Porta do servidor backend (padrão: 3001)                       |
| `METABASE_SITE_URL`      | URL base do Metabase (fallback global)                         |
| `METABASE_API_KEY`       | API key do Metabase (fallback global)                          |
| `DATABASE_SSL`           | `true` para ativar SSL na conexão com PostgreSQL               |
| `CHAT_AGENT_BASE_URL`    | URL base do Serviço de Agentes Python (padrão: `http://localhost:8001`) |
| `CHAT_AGENT_TIMEOUT_MS`  | Timeout do proxy para o Python Agent (padrão: 120000)          |

### Frontend (`frontend/.env`)

| Variável      | Descrição                    |
|---------------|------------------------------|
| `VITE_API_URL`| URL base do backend Node.js  |

### Serviço de Agentes Python (`agents/.env`)

| Variável                  | Descrição                                                      |
|---------------------------|----------------------------------------------------------------|
| `PLOT_AGENT_HOST`         | Host de escuta (padrão: `0.0.0.0`)                             |
| `PLOT_AGENT_PORT`         | Porta do serviço (padrão: 8001 no Dockerfile)                  |
| `OPENAI_API_KEY`          | Chave para provedor OpenAI-compatível                          |
| `OPENAI_BASE_URL`         | URL base OpenAI (padrão: `https://api.openai.com/v1`)          |
| `OPENAI_MODEL`            | Modelo OpenAI a usar                                           |
| `GROQ_API_KEY`            | Chave para Groq                                                |
| `GROQ_BASE_URL`           | URL base Groq                                                  |
| `GROQ_MODEL`              | Modelo Groq a usar                                             |
| `OPENROUTER_API_KEY`      | Chave para OpenRouter                                          |
| `OPENROUTER_BASE_URL`     | URL base OpenRouter                                            |
| `OPENROUTER_MODEL`        | Modelo OpenRouter a usar                                       |
| `OLLAMA_API_KEY`          | Chave para Ollama (padrão: `ollama`)                           |
| `OLLAMA_BASE_URL`         | URL base Ollama (padrão: `http://127.0.0.1:11434/v1`)          |
| `OLLAMA_MODEL`            | Modelo Ollama a usar                                           |
| `WEB_SEARCH_PROVIDER`     | `brave` ou `tavily`                                            |
| `BRAVE_SEARCH_API_KEY`    | Chave da API Brave Search                                      |
| `TAVILY_API_KEY`          | Chave da API Tavily                                            |
| `WEB_FETCH_TIMEOUT_MS`    | Timeout para extração de URL (padrão: 10000)                   |
| `WEB_EXTRACT_MAX_CHARS`   | Máximo de caracteres extraídos por URL (padrão: 12000)         |

---

## 12. Notas para o TCC

- O diagrama da Seção 2 pode ser reproduzido como figura no LaTeX (usar tikz ou incluir imagem exportada).
- O schema da Seção 4 serve como base para a tabela de banco de dados no capítulo de desenvolvimento.
- O fluxo AG-UI da Seção 5 fundamenta a discussão sobre streaming e protocolo de eventos.
- A Seção 6 descreve a arquitetura multiagente Python, relevante para o capítulo de agentes especializados.
- A tabela de ferramentas da Seção 7 sustenta a seção sobre ferramentas disponíveis (histórico Node.js).
- A árvore de componentes da Seção 8 ilustra a modularidade do frontend discutida na metodologia.
