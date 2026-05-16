# Coordinator Agent — Especificação

## Problema

As ferramentas Python multiagente não estão funcionando corretamente em produção:

1. **`generate_plot` → `NO_DATA`**: o `data_loader.py` exige que o campo `prompt` da `PlotRunRequest` contenha dados tabulares (CSV/markdown/JSON) ou que haja attachments com `processing_status=ready` e `extractedText` preenchido. O agente central envia `userRequest` como linguagem natural (ex.: "cria um gráfico de vendas") sem incluir os dados inline — os dados ficam no contexto da conversa mas não chegam formatados ao especialista Python.

2. **`web_search` / `web_extract` → sem resultados**: nenhuma API key de busca (Brave/Tavily) está configurada no `.env` do serviço Python. A tool retorna `success: false` silenciosamente.

3. **`ai_provider` não propagado**: especialistas Python (`plot/agent.py`, `image_search/service.py`) leem API key e modelo apenas de env vars via `try_get_ai_provider_config()`. O campo `ai_provider` que vem na requisição é ignorado — a configuração por usuário (salva em `user_ai_configs` no BD) nunca chega ao Python.

4. **Interface não padronizada**: cada especialista Python tem contrato de entrada diferente. O agente central TypeScript precisa saber o contrato de cada especialista, acoplando-os desnecessariamente.

5. **Agente central em framework diferente**: toda a lógica de IA do chat está em TypeScript (`ai.service.ts` com `AsyncOpenAI` + loop manual), enquanto os especialistas Python usam `agent-framework`. Isso divide a responsabilidade de IA entre dois runtimes sem ganho claro.

## Objetivo

1. Implementar um **Coordinator Agent** em Python que expõe contrato padronizado para todas as tools e usa LLM para interpretar/formatar inputs dos especialistas.
2. Migrar o **agente central de chat** para Python/`agent-framework`, tornando o TypeScript backend um proxy fino de autenticação e persistência.

## Fora de Escopo

- Ferramentas Metabase e `generate_dashboard` (AD-009) — permanecem no TypeScript
- Mudanças no frontend
- Sessões multi-turno dentro do coordinator
- Substituição dos endpoints especialistas existentes (somente adição de novos)

## Requisitos

### COORD-01: Módulo `agents/coordinator/`

Criar novo pacote Python `agents/coordinator/` com:
- `contracts.py` — modelos Pydantic de request/response padronizados
- `agent.py` — lógica do coordinator com chamada LLM e roteamento
- `__init__.py`
- `tests/` — testes unitários com LLM mockado

### COORD-02: Contrato `CoordinatorRunRequest`

```
CoordinatorRunRequest:
  request_id: str (UUID)
  tool: enum("generate_plot" | "web_search" | "web_extract" |
             "image_search" | "get_weather" | "open_browser")
  user_message: str (≤4000 chars) — intenção original do usuário
  context:
    chat_id: str
    user_id: str
    locale: str = "pt-BR"
    messages: list[AgentMessage]  — histórico da conversa
    attachments: list[CoordinatorAttachment]  — dados de attachments disponíveis
  ai_provider: str | None — provider configurado pelo usuário
  ai_config: CoordinatorAiConfig | None:
    api_key: str | None
    model: str | None
    base_url: str | None
  tool_params: dict | None — params pré-computados (bypass do passo LLM)
```

`CoordinatorAttachment` espelha `PlotAttachmentContext` para reuso.

### COORD-03: Endpoint `/agents/coordinator/run`

- Método: `POST`
- Request: `CoordinatorRunRequest`
- Response: resposta nativa do especialista invocado (pass-through)
- Adicionado em `app.py`

### COORD-04: Coordinator usa LLM para formatar inputs por ferramenta

| Tool | O que o LLM faz |
|------|-----------------|
| `generate_plot` | Extrai dados tabulares de `context.attachments[].extractedText` ou `context.messages`, formata como markdown table ou CSV no campo `prompt` da `PlotRunRequest`. Determina intenção de gráfico a partir de `user_message`. |
| `web_search` | Formula query de busca otimizada a partir de `user_message` + contexto da conversa. |
| `web_extract` | Extrai a URL-alvo de `user_message` ou contexto (sem LLM — regex). |
| `image_search` | Identifica attachment de imagem referenciado em `user_message`. |
| `get_weather` | Extrai localização de `user_message` (sem LLM — regex antes de chamar LLM se necessário). |
| `open_browser` | Extrai URL de `user_message` (sem LLM — regex). |

Quando `tool_params` estiver preenchido, o passo LLM é pulado e os params são usados diretamente.

### COORD-05: Propagação de `ai_provider` e configuração de usuário

Estender `shared/ai_provider_config.py` com:
- `UserAiConfigOverride` dataclass: `api_key`, `model`, `base_url` (todos opcionais)
- `get_ai_provider_config_with_override(preferred_provider, override)` → usa override onde disponível, env var como fallback
- `try_get_ai_provider_config_with_override(preferred_provider, override)` → versão que retorna `None` em vez de exceção
- Todos os especialistas que chamam LLM (`plot/agent.py`, `image_search/service.py`) recebem e usam `preferred_provider` + `override`
- Regra de precedência obrigatória:
  1. Configuração do usuário (`user_ai_configs`) quando possuir valor não vazio
  2. Variáveis de ambiente do serviço (fallback padrão)
  3. Nunca sobrescrever env com string vazia vinda do banco/UI
- Regra de compatibilidade obrigatória:
  - OpenRouter aceita chave salva com prefixo `sk-or-`
  - Groq aceita chave salva com prefixo `gsk_`
  - Override incompatível não pode sobrescrever fallback válido do `.env`
- Serviço Python de agentes deve carregar `.env` local/projeto no bootstrap para que as chaves padrão (`GROQ_API_KEY`, `OPENROUTER_API_KEY`, etc.) funcionem sem configuração manual na UI

### COORD-06: Retrocompatibilidade dos endpoints especialistas

Os endpoints `/agents/plot/run`, `/agents/web/run`, `/agents/image-search/run`, `/agents/browser/run`, `/agents/weather/run` **não são alterados**. Todos os 40 testes Python existentes devem continuar passando.

### COORD-07: Agente central de chat em Python com streaming AG-UI

Criar módulo `agents/chat/` com:
- `contracts.py` — `ChatAgentRunRequest`, `AgUiEvent` types
- `agent.py` — loop de streaming AG-UI usando `AsyncOpenAI` diretamente (mesmo padrão de `ai.service.ts`):
  - Tool definitions definidas como `FunctionTool` do `agent-framework` para consistência
  - Loop while com `chat.completions.create(stream=True)`
  - Tool calls despachadas para `run_coordinator()` internamente
  - Emite eventos AG-UI: `RUN_STARTED`, `TEXT_MESSAGE_START/CONTENT/END`, `TOOL_CALL_START/ARGS/END/RESULT`, `RUN_FINISHED/ERROR`
- Endpoint `POST /agents/chat/run` retorna `StreamingResponse` SSE

O agente central Python recebe o mesmo `TOOL_USE_GUIDANCE` e `system prompt` que o TypeScript envia atualmente.

### COORD-08: TypeScript se torna proxy fino de autenticação e persistência

`streamAgUiChatReply` em `chat.controller.ts` é simplificado para:
1. Verificar JWT e buscar usuário
2. Buscar `userSettings`, `projectContext` e enriched messages (operações de BD)
3. Montar `ChatAgentRunRequest` com todo o contexto
4. Chamar `POST /agents/chat/run` do serviço Python e proxy-stream SSE para o frontend
5. Interceptar evento `TOOL_CALL_RESULT` para `generate_plot` → chamar `persistPlotArtifact` internamente → reemitir evento com `artifactId` em vez de PNG base64

A lógica de `streamAgentReplyWithTools` em `ai.service.ts` é removida após a migração.

### COORD-09: Testes

**Python:**
- `coordinator/tests/`: teste unitário por tipo de tool (LLM mockado), teste de integração do endpoint
- `chat/tests/`: teste do loop de streaming (mock do `AsyncOpenAI`), verificação dos eventos AG-UI emitidos

**TypeScript:**
- Testes do proxy SSE em `chat.controller` verificam que auth + enriquecimento de contexto funcionam
- Testes de interceptação e persistência de artefato de plot

## Critérios de Sucesso

- [ ] `POST /agents/coordinator/run` com `tool=generate_plot` + `context.attachments` contendo CSV → retorna `status=ready` com PNG base64
- [ ] `POST /agents/coordinator/run` com `ai_config.api_key` → especialista Python usa essa key em vez da env var
- [ ] Sem `ai_config` do usuário (ou com campos vazios), chat/coordinator usam credenciais do `.env` por padrão
- [ ] Com `ai_config` preenchido pelo usuário, override é aplicado somente nos campos configurados
- [ ] Chave salva incompatível com provider não sobrescreve chave válida do `.env` e é bloqueada ao salvar pela API de settings
- [ ] `POST /agents/chat/run` com histórico de conversa → stream SSE com eventos AG-UI válidos
- [ ] Mensagem conversacional simples (ex.: "oi") não envia schema de tools ao modelo local e não dispara `web_search`
- [ ] Chat com pedido de gráfico + CSV anexado → gráfico gerado sem erro NO_DATA (ponta a ponta)
- [ ] Chat com pedido de busca web → retorna resultados (requer API key Brave/Tavily configurada)
- [ ] Todos os 40 testes Python existentes continuam passando
- [ ] Testes TypeScript do backend passam
- [ ] `streamAgentReplyWithTools` removida do TypeScript sem quebrar funcionalidades existentes
