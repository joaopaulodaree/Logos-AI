# Logos AI

**Vision:** Aplicacao web academica para chat conversacional com IA, arquivos e visualizacoes, evoluindo de um agente central com tools locais para uma arquitetura multiagente especializada.
**For:** Usuarios que precisam conversar com IA sobre dados, arquivos e fontes conectadas dentro de um historico persistente.
**Solves:** Reduz friccao para analisar dados e gerar artefatos visuais no chat, preservando contexto, anexos e resultados por conversa.

## Goals

- Permitir que usuarios obtenham respostas e artefatos visuais diretamente no chat, com historico persistente por usuario e conversa.
- Migrar gradualmente tools do backend TypeScript/Mastra para agentes especializados em Python usando Microsoft Agent Framework.
- Manter o Supervisor como ponto unico de conversa com o usuario final, delegando processamento a agentes especialistas.
- Fazer a primeira migracao multiagente com uma tool de plot que retorna PNG inline no chat.
- Permitir selecao robusta de provider/modelo por usuario, com fallback seguro para `.env` e validacao de credenciais por provider.

## Tech Stack

**Core:**

- Backend: Fastify + TypeScript/Node.js.
- Frontend: React + TypeScript + Vite.
- Database: PostgreSQL.
- Current AI/tooling: OpenAI-compatible chat completions, AG-UI stream events, Mastra dependencies ainda presentes.
- Target agent runtime: Python + Microsoft Agent Framework.
- Python runtime layout: shared dependency/runtime base at `agents/`, with per-agent code under `agents/<agent_name>/`.

**Key dependencies:**

- Backend: `fastify`, `openai`, `pg`, `zod`, `@ag-ui/*`.
- Frontend: `react`, `react-markdown`, `lucide-react`.
- Target Python service: `agent-framework`, FastAPI or equivalent ASGI server, plotting/data libraries to be selected in design.

## Scope

**v1 includes:**

- Authenticated chat with persisted messages and attachments.
- Upload and processing of text, tabular and image attachments.
- Existing TypeScript tools for web, image search, Metabase and generated dashboards.
- New Python plot-agent vertical slice using Microsoft Agent Framework.
- Configuracao por usuario de provider/modelo/API key, incluindo Groq, OpenRouter e Ollama.
- Chat agent Python com controle conservador de tools para evitar chamadas desnecessarias em mensagens conversacionais simples.

**Explicitly out of scope:**

- Full migration of every existing tool to Python agents.
- Replacing the current frontend chat architecture.
- External object storage for generated plot images in the initial plot-agent feature.
- Complex dashboard generation in the plot-agent feature; this feature produces a single PNG plot.

## Constraints

- Python agents must interoperate with the existing TypeScript backend.
- The final PNG must be displayed inline in chat, not only downloadable.
- Plot artifacts must be persisted in the authenticated user's chat data.
- The first implementation should be faithful to the future multiagent architecture, not only a mock.
- Credenciais salvas por usuario nao podem sobrescrever o `.env` quando vazias ou incompatíveis com o provider selecionado.
