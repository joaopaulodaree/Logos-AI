# Design: Migração das Tools Metabase para Python

**Feature:** metabase-python-migration  
**Data:** 2026-05-18

---

## Fluxo completo após a migração

```
Frontend
  → POST /chats/:chatId/ag-ui (TypeScript)
       resolve metabaseConfig(userId) do banco
       → POST /agents/chat/run (Python)
            ChatAgentRunRequest.context.metabase_config
            → stream_chat_reply() — LLM chama tool Metabase
            → _build_coordinator_request() passa metabase_config em CoordinatorContext
            → run_coordinator() roteia para agents/metabase/service.py
            ← resultado serializado como TOOL_CALL_RESULT
```

---

## Novos arquivos Python

### `agents/metabase/__init__.py`
Arquivo vazio — torna o diretório um package.

### `agents/metabase/contracts.py`

```python
class MetabaseConfig(AliasedModel):
    site_url: str | None = Field(default=None, alias="siteUrl")
    api_key: str | None = Field(default=None, alias="apiKey")
    secret_key: str | None = Field(default=None, alias="secretKey")

# Output models espelham os outputs TypeScript:
class MetabaseSearchOutput(AliasedModel):
    kind: Literal["metabase_search"]
    status: Literal["ready", "setup_required"]
    results: list[dict]
    message: str

class MetabaseDashboardListOutput(AliasedModel):
    kind: Literal["metabase_dashboard_list"]
    status: Literal["ready", "setup_required"]
    dashboards: list[dict]
    message: str

class MetabaseDashboardOutput(AliasedModel):
    kind: Literal["metabase_dashboard"]
    status: Literal["ready", "setup_required"]
    dashboard_id: int = Field(alias="dashboardId")
    title: str
    description: str | None = None
    url: str | None = None
    height: int = 560
    message: str

class MetabaseCardListOutput(AliasedModel):
    kind: Literal["metabase_card_list"]
    status: Literal["ready", "setup_required"]
    cards: list[dict]
    message: str

class MetabaseCardOutput(AliasedModel):
    kind: Literal["metabase_card"]
    status: Literal["ready", "setup_required"]
    card_id: int = Field(alias="cardId")
    card: dict | None = None
    message: str

class MetabaseDatabaseListOutput(AliasedModel):
    kind: Literal["metabase_database_list"]
    status: Literal["ready", "setup_required"]
    databases: list[dict]
    message: str

class MetabaseQueryPreviewOutput(AliasedModel):
    kind: Literal["metabase_query_preview"]
    status: Literal["ready", "setup_required"]
    rows: list[dict] | None = None
    result: dict | None = None
    message: str
```

### `agents/metabase/service.py`

Funções async com `httpx.AsyncClient`. Porta fiel do `metabase.service.ts`:

```python
async def _metabase_request(path, config, method="GET", query=None, body=None) -> Any:
    """Faz requisição ao Metabase com X-API-Key header. Lança ValueError se config inválida."""

async def run_metabase_search(query: str, config: MetabaseConfig) -> MetabaseSearchOutput: ...
async def run_list_dashboards(config: MetabaseConfig) -> MetabaseDashboardListOutput: ...
async def run_get_dashboard(dashboard_id: int, filters: dict | None, config: MetabaseConfig) -> MetabaseDashboardOutput: ...
async def run_list_cards(config: MetabaseConfig) -> MetabaseCardListOutput: ...
async def run_get_card(card_id: int, config: MetabaseConfig) -> MetabaseCardOutput: ...
async def run_list_databases(config: MetabaseConfig) -> MetabaseDatabaseListOutput: ...
async def run_preview_query(database_id: int, sql: str, config: MetabaseConfig) -> MetabaseQueryPreviewOutput: ...

def _generate_embed_url(dashboard_id: int, filters: dict, config: MetabaseConfig) -> str | None:
    """Gera JWT assinado com HMAC-HS256 usando stdlib hmac + hashlib."""
```

**Detalhes da geração do embed URL:**
```python
import hmac, hashlib, base64, json, time

def _b64url(data: bytes | str) -> str:
    if isinstance(data, str):
        data = data.encode()
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()

def _sign_jwt(payload: dict, secret: str) -> str:
    header = _b64url(json.dumps({"alg": "HS256", "typ": "JWT"}))
    body = _b64url(json.dumps(payload))
    signing_input = f"{header}.{body}"
    sig = hmac.new(secret.encode(), signing_input.encode(), hashlib.sha256).digest()
    return f"{signing_input}.{_b64url(sig)}"
```

---

## Arquivos Python modificados

### `agents/metabase/contracts.py` → também importado por:

### `agents/coordinator/contracts.py`

Adições:
```python
from metabase.contracts import MetabaseConfig  # novo import

CoordinatorTool = Literal[
    "generate_plot", "web_search", "web_extract",
    "image_search", "get_weather", "open_browser",
    # novos:
    "search_metabase", "list_databases", "list_dashboards",
    "list_cards", "get_dashboard", "get_card", "preview_metabase_query",
]

class CoordinatorContext(AliasedModel):
    ...
    metabase_config: MetabaseConfig | None = Field(default=None, alias="metabaseConfig")  # novo
```

### `agents/coordinator/agent.py`

No bloco `run_coordinator()`, adicionar roteamento após `open_browser`:

```python
elif tool in ("search_metabase", "list_databases", "list_dashboards",
              "list_cards", "get_dashboard", "get_card", "preview_metabase_query"):
    from metabase.service import (run_metabase_search, run_list_dashboards,
        run_get_dashboard, run_list_cards, run_get_card,
        run_list_databases, run_preview_query)
    from metabase.contracts import MetabaseConfig

    mb_config = MetabaseConfig.model_validate(
        request.context.metabase_config.model_dump(by_alias=True)
    ) if request.context.metabase_config else MetabaseConfig()

    if tool == "search_metabase":
        result = await run_metabase_search(tool_input.get("query", ""), mb_config)
    elif tool == "list_dashboards":
        result = await run_list_dashboards(mb_config)
    elif tool == "list_cards":
        result = await run_list_cards(mb_config)
    elif tool == "list_databases":
        result = await run_list_databases(mb_config)
    elif tool == "get_dashboard":
        result = await run_get_dashboard(
            int(tool_input.get("dashboardId", 0)),
            tool_input.get("filters"),
            mb_config,
        )
    elif tool == "get_card":
        result = await run_get_card(int(tool_input.get("cardId", 0)), mb_config)
    elif tool == "preview_metabase_query":
        result = await run_preview_query(
            int(tool_input.get("databaseId", 0)),
            tool_input.get("sql", ""),
            mb_config,
        )
    return result.model_dump(by_alias=True, exclude_none=True)
```

Nota: as tools Metabase não precisam de extração LLM — os params já chegam formatados pelo LLM do chat agent. O Coordinator usa `tool_params` diretamente (path `if request.tool_params is not None`).

### `agents/chat/contracts.py`

```python
from metabase.contracts import MetabaseConfig

class ChatContext(AliasedModel):
    ...
    metabase_config: MetabaseConfig | None = Field(default=None, alias="metabaseConfig")  # novo
```

### `agents/chat/agent.py` — `_build_coordinator_request()`

Adicionar `metabaseConfig` no dict passado a `CoordinatorContext.model_validate`:
```python
"metabaseConfig": request.context.metabase_config.model_dump(by_alias=True) if request.context.metabase_config else None,
```

### `agents/shared/tool_definitions.py`

Adicionar 7 definições ao `CHAT_TOOL_DEFINITIONS` e regras Metabase ao `TOOL_USE_GUIDANCE`.

Adicionar hints Metabase ao `_TOOL_INTENT_HINTS` em `chat/agent.py`:
`"metabase"`, `"dashboard"`, `"card"`, `"query"`, `"banco de dados"`, `"database"`

---

## Arquivos TypeScript modificados

### `backend/src/controllers/chat.controller.ts`

Na função `streamAgUiChatReply`, antes de montar `agentRequest`:
```typescript
const metabaseConfig = await resolveMetabaseConnectorConfig(user.id);
// Incluir no body:
metabaseConfig: metabaseConfig.source !== 'missing' ? {
  siteUrl: metabaseConfig.siteUrl,
  apiKey: metabaseConfig.apiKey,
  secretKey: metabaseConfig.secretKey,
} : undefined,
```

### `backend/src/services/chat-agent-gateway.ts`

Adicionar `metabaseConfig?: { siteUrl?: string; apiKey?: string; secretKey?: string }` ao tipo da requisição e repassá-lo no body.

### `backend/src/tools/index.ts`

Remover imports de `dashboard.tools.ts` e entradas Metabase de `staticTools`. Manter `generateDashboardTool` e `generatePlotTool`.

---

## Arquivos TypeScript removidos

| Arquivo | Razão |
|---|---|
| `backend/src/tools/dashboard.tools.ts` | Inteiro são tools Metabase — migradas para Python |
| `backend/src/services/metabase.service.ts` | Lógica portada para `metabase/service.py` |
| `backend/src/tools/web.tools.ts` | Órfão desde AD-014 |
| `backend/src/tools/web.schemas.ts` | Idem |
| `backend/src/tools/web-agent.schema.ts` | Idem |
| `backend/src/tools/weather.tools.ts` | Idem |
| `backend/src/tools/weather-agent.schema.ts` | Idem |
| `backend/src/tools/browser.tools.ts` | Idem |
| `backend/src/tools/browser-agent.schema.ts` | Idem |
| `backend/src/tools/image-search.tool.ts` | Idem |
| `backend/src/tools/image-agent.schema.ts` | Idem |
| `backend/src/services/web-agent.client.ts` | Idem |
| `backend/src/services/weather-agent.client.ts` | Idem |
| `backend/src/services/browser-agent.client.ts` | Idem |
| `backend/src/services/image-agent.client.ts` | Idem |
| `backend/src/services/image-search.service.ts` | Idem |

`agent-gateway.ts` — verificar se tem outros importadores antes de deletar.

---

## Endpoint do especialista (`agents/app.py`)

```python
@app.post("/agents/metabase/run")
async def metabase_run(request: MetabaseRunRequest):
    ...
```

`MetabaseRunRequest` contém: `tool`, `tool_params`, `metabase_config`.

---

## Estratégia de testes

- `agents/metabase/tests/test_service.py` — mock `httpx.AsyncClient` para simular respostas Metabase. Testar: sucesso de cada operação, config ausente retorna `setup_required`, embed URL gerado corretamente.
- `agents/metabase/tests/test_contracts.py` — serialização camelCase/snake_case de MetabaseConfig e outputs.
- `agents/coordinator/tests/test_agent.py` — adicionar casos: `search_metabase` com config presente, `get_dashboard` com config ausente retorna setup_required.
- Gate: `cd agents && .venv/bin/pytest --tb=short -q` — todos passando.
