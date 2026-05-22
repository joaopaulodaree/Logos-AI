# RAG sobre Fontes do Projeto — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir que o chat consulte fontes do projeto sob demanda via tool `read_project_source`, com campo de instruções configurável no painel de fontes.

**Architecture:** O TypeScript envia apenas metadados das fontes no `projectContext` (string) e o conteúdo completo em um novo campo `projectSources` no payload. O agente Python expõe a tool `read_project_source(source_id)`, resolvida diretamente no `chat/agent.py` sem passar pelo coordinator — o LLM chama a tool quantas vezes precisar, uma por fonte.

**Tech Stack:** TypeScript/Fastify (backend), Python/FastAPI (agents), React (frontend), PostgreSQL.

---

## Mapa de arquivos

| Arquivo | Ação |
|---|---|
| `backend/src/database/db.ts` | Adicionar migration `source_instructions`; depois remover `convertPlaceholders` |
| `backend/src/services/projects.repository.ts` | Atualizar `getProjectContextForChat`; adicionar `updateProjectInstructions` |
| `backend/src/routes/projects.routes.ts` | Registrar `PATCH /projects/:projectId/instructions` |
| `backend/src/controllers/projects.controller.ts` | Adicionar handler `patchProjectInstructions` |
| `backend/src/controllers/chat.controller.ts` | Separar metadados de conteúdo; adicionar `projectSources` no payload |
| `backend/tests/project-instructions.test.ts` | Testes novos |
| `agents/chat/contracts.py` | Adicionar `ProjectSource`; novo campo `project_sources` em `ChatContext` |
| `agents/shared/tool_definitions.py` | Adicionar definição de `read_project_source` + guidance atualizado |
| `agents/chat/agent.py` | Atualizar `_build_model_messages`; handler direto de `read_project_source` |
| `agents/chat/tests/test_agent.py` | Testes novos |
| `frontend/src/services/projects.service.ts` | Adicionar `updateProjectInstructions`; campo `sourceInstructions` em `Project` |
| `frontend/src/components/chat/ProjectSourcesPanel.tsx` | Textarea de instruções |

---

## Task 1: Migração do banco de dados

**Files:**
- Modify: `backend/src/database/db.ts`

- [ ] **Step 1: Adicionar `source_instructions` ao `initializeDatabase`**

No bloco final de `ALTER TABLE` em `backend/src/database/db.ts`, após o último `await db.query(...)`, adicionar:

```typescript
await db.query(`
  ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS source_instructions TEXT;
`);
```

- [ ] **Step 2: Reiniciar o servidor e verificar**

```bash
cd backend && npm run dev
```

Esperado: `✅ PostgreSQL database initialized` sem erros.

- [ ] **Step 3: Confirmar coluna no banco**

```bash
psql $DATABASE_URL -c "\d projects"
```

Esperado: coluna `source_instructions | text` visível.

- [ ] **Step 4: Commit**

```bash
git add backend/src/database/db.ts
git commit -m "feat(db): add source_instructions column to projects"
```

---

## Task 2: Repository — `getProjectContextForChat` e `updateProjectInstructions`

**Files:**
- Modify: `backend/src/services/projects.repository.ts`
- Create: `backend/tests/project-instructions.test.ts`

- [ ] **Step 1: Escrever os testes que devem falhar**

Criar `backend/tests/project-instructions.test.ts`:

```typescript
import test from 'node:test';
import assert from 'node:assert/strict';

import { db } from '../src/database/db.js';
import {
  getProjectContextForChat,
  updateProjectInstructions,
} from '../src/services/projects.repository.js';

const originalPrepare = db.prepare;
const originalQuery = db.query;

function installStub(
  overrides: {
    project?: { id: string; name: string } | undefined;
    sources?: Array<{ id: string; extracted_text: string | null; original_name: string }>;
    sourceInstructions?: string | null;
    updatedRows?: number;
  }
) {
  db.prepare = ((sql: string) => ({
    async get(..._params: unknown[]) {
      if (sql.includes('FROM chats') && sql.includes('projects')) {
        return overrides.project
          ? { id: overrides.project.id, name: overrides.project.name, source_instructions: overrides.sourceInstructions ?? null }
          : undefined;
      }
      if (sql.includes('UPDATE projects') && sql.includes('source_instructions')) {
        return overrides.updatedRows !== 0 ? { id: 'proj-1' } : undefined;
      }
      return undefined;
    },
    async all(..._params: unknown[]) {
      if (sql.includes('FROM project_sources')) {
        return overrides.sources ?? [];
      }
      return [];
    },
    async run(..._params: unknown[]) {},
  })) as typeof db.prepare;
}

function restoreStub() {
  db.prepare = originalPrepare;
  db.query = originalQuery;
}

test('getProjectContextForChat retorna null quando projeto não existe', async () => {
  installStub({ project: undefined });
  try {
    const result = await getProjectContextForChat('chat-1', 'user-1');
    assert.strictEqual(result, null);
  } finally {
    restoreStub();
  }
});

test('getProjectContextForChat retorna source_instructions quando preenchido', async () => {
  installStub({
    project: { id: 'proj-1', name: 'Meu Projeto' },
    sources: [],
    sourceInstructions: 'Sempre cite o arquivo.',
  });
  try {
    const result = await getProjectContextForChat('chat-1', 'user-1');
    assert.ok(result);
    assert.strictEqual(result.sourceInstructions, 'Sempre cite o arquivo.');
  } finally {
    restoreStub();
  }
});

test('getProjectContextForChat retorna sourceInstructions null quando não configurado', async () => {
  installStub({
    project: { id: 'proj-1', name: 'Meu Projeto' },
    sources: [],
    sourceInstructions: null,
  });
  try {
    const result = await getProjectContextForChat('chat-1', 'user-1');
    assert.ok(result);
    assert.strictEqual(result.sourceInstructions, undefined);
  } finally {
    restoreStub();
  }
});

test('updateProjectInstructions retorna true quando projeto existe', async () => {
  installStub({ updatedRows: 1 });
  try {
    const result = await updateProjectInstructions('proj-1', 'user-1', 'Nova instrução');
    assert.strictEqual(result, true);
  } finally {
    restoreStub();
  }
});

test('updateProjectInstructions retorna false quando projeto não existe', async () => {
  installStub({ updatedRows: 0 });
  try {
    const result = await updateProjectInstructions('proj-nao-existe', 'user-1', 'texto');
    assert.strictEqual(result, false);
  } finally {
    restoreStub();
  }
});
```

- [ ] **Step 2: Rodar e verificar que falham**

```bash
cd backend && npm test -- --test-name-pattern "getProjectContextForChat|updateProjectInstructions" 2>&1 | tail -20
```

Esperado: erro de importação — `updateProjectInstructions` não existe.

- [ ] **Step 3: Atualizar `getProjectContextForChat` e adicionar `updateProjectInstructions`**

Em `backend/src/services/projects.repository.ts`, atualizar o tipo de retorno de `getProjectContextForChat`:

```typescript
export async function getProjectContextForChat(chatId: string, userId: string) {
  const project = await db
    .prepare(
      `SELECT projects.id, projects.name, projects.source_instructions
       FROM chats
       INNER JOIN projects ON projects.id = chats.project_id
       WHERE chats.id = $1
         AND chats.user_id = $2
         AND projects.user_id = $2`
    )
    .get<{ id: string; name: string; source_instructions: string | null }>(chatId, userId);

  if (!project) {
    return null;
  }

  const rows = await db
    .prepare(
      `SELECT
        id,
        project_id,
        user_id,
        original_name,
        mime_type,
        extension,
        size_bytes,
        storage_kind,
        content,
        extracted_text,
        processing_status,
        processing_error,
        created_at
      FROM project_sources
      WHERE project_id = $1
        AND user_id = $2
      ORDER BY created_at ASC`
    )
    .all<ProjectSourceRow>(project.id, userId);

  return {
    project: { id: project.id, name: project.name },
    sourceInstructions: project.source_instructions ?? undefined,
    sources: rows.map(toProjectSourceRecord),
  };
}

export async function updateProjectInstructions(
  projectId: string,
  userId: string,
  instructions: string
): Promise<boolean> {
  const row = await db
    .prepare(
      `UPDATE projects
       SET source_instructions = $1, updated_at = $2
       WHERE id = $3
         AND user_id = $4
       RETURNING id`
    )
    .get<{ id: string }>(instructions, new Date().toISOString(), projectId, userId);

  return Boolean(row);
}
```

**Atenção:** o `?` já foi trocado por `$N` nesta task. Manter essa convenção em todas as queries desta função.

- [ ] **Step 4: Rodar os testes**

```bash
cd backend && npm test -- --test-name-pattern "getProjectContextForChat|updateProjectInstructions" 2>&1 | tail -20
```

Esperado: `5 pass, 0 fail`.

- [ ] **Step 5: Commit**

```bash
git add backend/src/services/projects.repository.ts backend/tests/project-instructions.test.ts
git commit -m "feat(backend): getProjectContextForChat retorna sourceInstructions; add updateProjectInstructions"
```

---

## Task 3: Endpoint PATCH `/projects/:projectId/instructions`

**Files:**
- Modify: `backend/src/routes/projects.routes.ts`
- Modify: `backend/src/controllers/projects.controller.ts`

- [ ] **Step 1: Adicionar handler no controller**

Em `backend/src/controllers/projects.controller.ts`, adicionar ao final:

```typescript
export async function patchProjectInstructions(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const { projectId } = request.params as { projectId: string };

  const parsed = z
    .object({ instructions: z.string().max(4000) })
    .safeParse(request.body);

  if (!parsed.success) {
    return reply.status(400).send({ error: parsed.error.issues[0].message });
  }

  const updated = await updateProjectInstructions(projectId, user.id, parsed.data.instructions);

  if (!updated) {
    return reply.status(404).send({ error: 'Projeto não encontrado.' });
  }

  return reply.send({ success: true });
}
```

Adicionar `updateProjectInstructions` ao import no topo do controller:

```typescript
import {
  createProject,
  createProjectSource,
  deleteProject,
  deleteProjectSource,
  getProjectSourceForDownload,
  listProjects,
  listProjectSources,
  projectBelongsToUser,
  updateProjectInstructions,
} from '../services/projects.repository.js';
```

- [ ] **Step 2: Registrar a rota**

Em `backend/src/routes/projects.routes.ts`:

```typescript
import { FastifyInstance } from 'fastify';
import {
  downloadProjectSource,
  getProjects,
  getProjectSources,
  patchProjectInstructions,
  postProject,
  removeProject,
  removeProjectSource,
  uploadProjectSources,
} from '../controllers/projects.controller.js';

export async function projectRoutes(app: FastifyInstance) {
  app.get('/projects', getProjects);
  app.post('/projects', postProject);
  app.delete('/projects/:projectId', removeProject);
  app.get('/projects/:projectId/sources', getProjectSources);
  app.post('/projects/:projectId/sources', uploadProjectSources);
  app.get('/projects/:projectId/sources/:sourceId', downloadProjectSource);
  app.delete('/projects/:projectId/sources/:sourceId', removeProjectSource);
  app.patch('/projects/:projectId/instructions', patchProjectInstructions);
}
```

- [ ] **Step 3: Testar manualmente o endpoint**

```bash
curl -s -X PATCH http://localhost:3001/projects/PROJ_ID/instructions \
  -H "Authorization: Bearer TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"instructions": "Sempre cite o arquivo de origem."}' | jq .
```

Esperado: `{"success": true}`.

- [ ] **Step 4: Commit**

```bash
git add backend/src/routes/projects.routes.ts backend/src/controllers/projects.controller.ts
git commit -m "feat(backend): PATCH /projects/:projectId/instructions"
```

---

## Task 4: `chat.controller.ts` — separar metadados de conteúdo das fontes

**Files:**
- Modify: `backend/src/controllers/chat.controller.ts`

- [ ] **Step 1: Atualizar a montagem do `projectContext` e adicionar `projectSources`**

Localizar o bloco `projectContext: projectContext ? [...]` em `chat.controller.ts` (ao redor da linha 806) e substituir por:

```typescript
projectContext: projectContext
  ? [
      `Projeto ativo: ${projectContext.project.name}`,
      projectContext.sourceInstructions
        ? `Instruções do projeto: ${projectContext.sourceInstructions}`
        : '',
      '<project_sources_list>',
      ...projectContext.sources.map((source) =>
        [
          `[Fonte]`,
          `id: ${source.id}`,
          `nome: ${source.originalName}`,
          `tipo: ${source.mimeType}`,
          `tamanho: ${source.sizeBytes} bytes`,
          `status: ${source.processingStatus}`,
        ].join('\n')
      ),
      '</project_sources_list>',
      'Use a tool read_project_source(source_id) para ler o conteúdo de qualquer fonte. Você pode chamá-la múltiplas vezes.',
    ]
      .filter(Boolean)
      .join('\n\n')
  : undefined,
projectSources: projectContext
  ? projectContext.sources.map((source) => ({
      id: source.id,
      name: source.originalName,
      mimeType: source.mimeType,
      extractedText: source.extractedText ?? null,
    }))
  : undefined,
```

- [ ] **Step 2: Verificar TypeScript compila**

```bash
cd backend && npm run build 2>&1 | tail -20
```

Esperado: sem erros de tipo.

- [ ] **Step 3: Commit**

```bash
git add backend/src/controllers/chat.controller.ts
git commit -m "feat(backend): enviar projectSources separado dos metadados no payload do chat"
```

---

## Task 5: Contratos Python — `ProjectSource` e `project_sources` em `ChatContext`

**Files:**
- Modify: `agents/chat/contracts.py`

- [ ] **Step 1: Escrever teste que deve falhar**

Em `agents/chat/tests/test_contracts.py` (criar se não existir):

```python
from __future__ import annotations

from chat.contracts import ChatAgentRunRequest, ChatContext


def test_chat_context_accepts_project_sources():
    ctx = ChatContext.model_validate({
        "chatId": "c1",
        "userId": "u1",
        "projectSources": [
            {
                "id": "src-1",
                "name": "vendas.csv",
                "mimeType": "text/csv",
                "extractedText": "col1,col2\n1,2",
            }
        ],
    })
    assert len(ctx.project_sources) == 1
    assert ctx.project_sources[0].id == "src-1"
    assert ctx.project_sources[0].extracted_text == "col1,col2\n1,2"


def test_chat_context_project_sources_defaults_to_empty():
    ctx = ChatContext.model_validate({"chatId": "c1", "userId": "u1"})
    assert ctx.project_sources == []
```

- [ ] **Step 2: Rodar e verificar que falham**

```bash
cd agents && python -m pytest chat/tests/test_contracts.py -v 2>&1 | tail -15
```

Esperado: `AttributeError` ou `ValidationError` — campo não existe.

- [ ] **Step 3: Adicionar `ProjectSource` e campo em `ChatContext`**

Em `agents/chat/contracts.py`:

```python
from __future__ import annotations

from enum import Enum
from typing import Literal

from pydantic import Field

from coordinator.contracts import CoordinatorAiConfig, CoordinatorAttachment
from metabase.contracts import MetabaseConfig
from plot.contracts import AliasedModel


class AgUiEventType(str, Enum):
    RUN_STARTED = "RUN_STARTED"
    TEXT_MESSAGE_START = "TEXT_MESSAGE_START"
    TEXT_MESSAGE_CONTENT = "TEXT_MESSAGE_CONTENT"
    TEXT_MESSAGE_END = "TEXT_MESSAGE_END"
    TOOL_CALL_START = "TOOL_CALL_START"
    TOOL_CALL_ARGS = "TOOL_CALL_ARGS"
    TOOL_CALL_END = "TOOL_CALL_END"
    TOOL_CALL_RESULT = "TOOL_CALL_RESULT"
    RUN_FINISHED = "RUN_FINISHED"
    RUN_ERROR = "RUN_ERROR"


class ChatEnrichedMessage(AliasedModel):
    id: str | None = None
    role: Literal["system", "user", "assistant", "tool"]
    content: str | list
    attachments: list[CoordinatorAttachment] = Field(default_factory=list)


class ProjectSource(AliasedModel):
    id: str
    name: str
    mime_type: str = Field(alias="mimeType")
    extracted_text: str | None = Field(default=None, alias="extractedText")


class ChatContext(AliasedModel):
    chat_id: str = Field(alias="chatId")
    user_id: str = Field(alias="userId")
    locale: str = "pt-BR"
    project_context: str | None = Field(default=None, alias="projectContext")
    project_sources: list[ProjectSource] = Field(default_factory=list, alias="projectSources")
    user_instructions: str | None = Field(default=None, alias="userInstructions")
    enable_web_search: bool = Field(default=False, alias="enableWebSearch")
    tavily_api_key: str | None = Field(default=None, alias="tavilyApiKey")
    metabase_config: MetabaseConfig | None = Field(default=None, alias="metabaseConfig")
    messages: list[ChatEnrichedMessage] = Field(default_factory=list)


class ChatAgentRunRequest(AliasedModel):
    request_id: str = Field(alias="requestId")
    thread_id: str = Field(alias="threadId")
    run_id: str = Field(alias="runId")
    context: ChatContext
    ai_provider: str | None = Field(default=None, alias="aiProvider")
    ai_config: CoordinatorAiConfig | None = Field(default=None, alias="aiConfig")
```

- [ ] **Step 4: Rodar os testes**

```bash
cd agents && python -m pytest chat/tests/test_contracts.py -v 2>&1 | tail -10
```

Esperado: `2 passed`.

- [ ] **Step 5: Commit**

```bash
git add agents/chat/contracts.py agents/chat/tests/test_contracts.py
git commit -m "feat(python): ProjectSource e project_sources em ChatContext"
```

---

## Task 6: Tool definition `read_project_source` e system prompt

**Files:**
- Modify: `agents/shared/tool_definitions.py`
- Modify: `agents/chat/agent.py`
- Modify: `agents/chat/tests/test_agent.py`

- [ ] **Step 1: Escrever testes que devem falhar**

Adicionar ao final de `agents/chat/tests/test_agent.py`:

```python
from chat.contracts import ChatContext, ProjectSource


def _request_with_sources(content: str = "leia o arquivo") -> ChatAgentRunRequest:
    return ChatAgentRunRequest.model_validate(
        {
            "requestId": "r1",
            "threadId": "t1",
            "runId": "run1",
            "context": {
                "chatId": "c1",
                "userId": "u1",
                "projectContext": "Projeto ativo: Teste\n<project_sources_list>\n[Fonte]\nid: src-1\nnome: dados.csv\n</project_sources_list>",
                "projectSources": [
                    {"id": "src-1", "name": "dados.csv", "mimeType": "text/csv", "extractedText": "col1,col2\n1,2\n3,4"}
                ],
                "messages": [{"role": "user", "content": content}],
            },
            "aiProvider": "openrouter",
            "aiConfig": {"apiKey": "sk-or-v1-test", "baseUrl": "https://example.com/v1", "model": "m1"},
        }
    )


def test_build_model_messages_includes_project_context_when_sources_present():
    request = _request_with_sources()
    messages = _build_model_messages(request)
    system_messages = [m for m in messages if m["role"] == "system"]
    combined = " ".join(m["content"] for m in system_messages)
    assert "project_sources_list" in combined or "Projeto ativo" in combined


def test_read_project_source_returns_content_for_valid_id():
    request = _request_with_sources()

    tool_call_chunks = [
        _tool_chunk("tc1", "read_project_source", '{"source_id": "src-1"}'),
        _tool_chunk("tc1", "", ""),
    ]

    async def fake_stream_first():
        for chunk in tool_call_chunks:
            yield chunk

    async def fake_stream_second():
        yield _text_chunk("O arquivo contém 2 linhas de dados.")

    call_count = 0

    async def fake_create(**_kwargs):
        nonlocal call_count
        call_count += 1
        if call_count == 1:
            return fake_stream_first()
        return fake_stream_second()

    client = AsyncMock()
    client.chat.completions.create = fake_create

    with patch("chat.agent.AsyncOpenAI", return_value=client):
        events = asyncio.run(_collect_events(request))

    tool_result_events = [e for e in events if e["type"] == "TOOL_CALL_RESULT"]
    assert len(tool_result_events) == 1
    result_content = tool_result_events[0].get("content", "")
    assert "col1" in result_content or "dados.csv" in result_content


def test_read_project_source_returns_error_for_invalid_id():
    request = _request_with_sources()

    tool_call_chunks = [
        _tool_chunk("tc2", "read_project_source", '{"source_id": "nao-existe"}'),
        _tool_chunk("tc2", "", ""),
    ]

    async def fake_stream_first():
        for chunk in tool_call_chunks:
            yield chunk

    async def fake_stream_second():
        yield _text_chunk("Não encontrei a fonte.")

    call_count = 0

    async def fake_create(**_kwargs):
        nonlocal call_count
        call_count += 1
        if call_count == 1:
            return fake_stream_first()
        return fake_stream_second()

    client = AsyncMock()
    client.chat.completions.create = fake_create

    with patch("chat.agent.AsyncOpenAI", return_value=client):
        events = asyncio.run(_collect_events(request))

    tool_result_events = [e for e in events if e["type"] == "TOOL_CALL_RESULT"]
    assert len(tool_result_events) == 1
    result_content = tool_result_events[0].get("content", "")
    assert "não encontrada" in result_content.lower() or "not found" in result_content.lower() or "error" in result_content.lower()
```

- [ ] **Step 2: Rodar e verificar que falham**

```bash
cd agents && python -m pytest chat/tests/test_agent.py -v -k "read_project_source or project_context" 2>&1 | tail -20
```

Esperado: `FAILED` — função não implementada ainda.

- [ ] **Step 3: Adicionar `read_project_source` ao `tool_definitions.py`**

Em `agents/shared/tool_definitions.py`, adicionar à lista `CHAT_TOOL_DEFINITIONS` e ao `TOOL_USE_GUIDANCE`:

No `TOOL_USE_GUIDANCE`, adicionar ao final da string (antes do fechamento das aspas):

```python
TOOL_USE_GUIDANCE = (
    # ... conteúdo existente ...
    "- read_project_source: use quando o usuário pedir para analisar, referenciar ou usar um arquivo do projeto. "
    "Você pode chamar esta tool múltiplas vezes para ler fontes diferentes. "
    "Sempre leia a fonte antes de responder sobre ela.\n"
    "Só chame read_project_source se há fontes de projeto disponíveis no contexto."
)
```

Na lista `CHAT_TOOL_DEFINITIONS`, adicionar:

```python
{
    "type": "function",
    "function": {
        "name": "read_project_source",
        "description": (
            "Lê o conteúdo completo de uma fonte do projeto pelo seu ID. "
            "Use quando o usuário pedir para analisar, referenciar ou usar um arquivo do projeto. "
            "Você pode chamar esta tool múltiplas vezes para ler fontes diferentes."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "source_id": {
                    "type": "string",
                    "description": "ID da fonte a ser lida (campo 'id' listado nas fontes do projeto)",
                }
            },
            "required": ["source_id"],
        },
    },
},
```

- [ ] **Step 4: Adicionar handling de `read_project_source` em `chat/agent.py`**

Adicionar constante logo após `_MAX_TOOL_CALLS_PER_NAME`:

```python
_UNLIMITED_TOOLS = {"read_project_source"}
```

No loop de tool calls em `stream_chat_reply` (ao redor da linha 435), localizar:

```python
if tool_call_counts[tool_name] > _MAX_TOOL_CALLS_PER_NAME:
```

E substituir por:

```python
if tool_call_counts[tool_name] > _MAX_TOOL_CALLS_PER_NAME and tool_name not in _UNLIMITED_TOOLS:
```

Antes do bloco que chama `_build_coordinator_request` (dentro do loop `for tool_call in completed_tool_calls`), adicionar o handler direto:

```python
if tool_name == "read_project_source":
    source_id = parsed_args.get("source_id", "")
    source = next(
        (s for s in request.context.project_sources if s.id == source_id),
        None,
    )
    if source is None:
        tool_result = {"error": f"Fonte '{source_id}' não encontrada no projeto."}
    elif not source.extracted_text:
        tool_result = {"error": f"Fonte '{source.name}' não possui texto extraído (formato não suportado)."}
    else:
        tool_result = {"source_name": source.name, "mime_type": source.mime_type, "content": source.extracted_text}
    tool_result_str = json.dumps(tool_result, ensure_ascii=False)
    yield _sse_event(
        AgUiEventType.TOOL_CALL_RESULT.value,
        toolCallId=tool_call["id"],
        content=tool_result_str,
    )
    model_messages.append({
        "role": "tool",
        "tool_call_id": tool_call["id"],
        "content": tool_result_str,
    })
    continue
```

Este bloco deve vir ANTES da chamada ao coordinator, com `continue` para pular o restante do loop.

- [ ] **Step 5: Rodar todos os testes do chat**

```bash
cd agents && python -m pytest chat/tests/ -v 2>&1 | tail -20
```

Esperado: todos passando.

- [ ] **Step 6: Rodar suite completa**

```bash
cd agents && python -m pytest 2>&1 | tail -10
```

Esperado: sem regressões.

- [ ] **Step 7: Commit**

```bash
git add agents/shared/tool_definitions.py agents/chat/agent.py agents/chat/tests/test_agent.py
git commit -m "feat(python): tool read_project_source — handler direto no chat agent"
```

---

## Task 7: Frontend — `updateProjectInstructions` e textarea no painel

**Files:**
- Modify: `frontend/src/services/projects.service.ts`
- Modify: `frontend/src/components/chat/ProjectSourcesPanel.tsx`

- [ ] **Step 1: Adicionar campo e função ao service**

Em `frontend/src/services/projects.service.ts`:

Atualizar a interface `Project` para incluir `sourceInstructions`:

```typescript
export interface Project {
  id: string;
  userId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  chatCount?: number;
  sourceCount?: number;
  sourceInstructions?: string;
}
```

Adicionar função ao final do arquivo:

```typescript
export async function updateProjectInstructions(
  projectId: string,
  instructions: string
): Promise<{ success: boolean }> {
  return apiFetch<{ success: boolean }>(`/projects/${projectId}/instructions`, {
    method: 'PATCH',
    body: JSON.stringify({ instructions }),
  });
}
```

- [ ] **Step 2: Garantir que `listProjects` retorna `source_instructions`**

Em `backend/src/services/projects.repository.ts`, verificar que a query `listProjects` inclui `source_instructions`:

```typescript
// Na query de listProjects, o SELECT já inclui todos os campos de projects.
// Adicionar source_instructions ao toProjectRecord:
function toProjectRecord(row: ProjectRow): ProjectRecord {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    createdAt: formatDate(row.created_at),
    updatedAt: formatDate(row.updated_at),
    chatCount: row.chat_count === undefined ? undefined : Number(row.chat_count),
    sourceCount: row.source_count === undefined ? undefined : Number(row.source_count),
    sourceInstructions: row.source_instructions ?? undefined,
  };
}
```

Atualizar `ProjectRow` para incluir o campo:

```typescript
type ProjectRow = {
  id: string;
  user_id: string;
  name: string;
  created_at: string | Date;
  updated_at: string | Date;
  chat_count?: string | number;
  source_count?: string | number;
  source_instructions?: string | null;
};
```

Atualizar `ProjectRecord` para incluir o campo:

```typescript
export type ProjectRecord = {
  id: string;
  userId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  chatCount?: number;
  sourceCount?: number;
  sourceInstructions?: string;
};
```

- [ ] **Step 3: Adicionar textarea de instruções ao `ProjectSourcesPanel.tsx`**

No topo do arquivo, adicionar `updateProjectInstructions` ao import:

```typescript
import {
  deleteProjectSource,
  downloadProjectSource,
  getProjectSources,
  updateProjectInstructions,
  uploadProjectSources,
  type ProjectSource,
} from '../../services/projects.service';
```

No componente `ProjectSourcesPanel`, adicionar estados e handler após os estados existentes:

```typescript
const [instructions, setInstructions] = useState('');
const [instructionsSaving, setInstructionsSaving] = useState(false);
const [instructionsFeedback, setInstructionsFeedback] = useState('');
```

No `useEffect` que carrega as fontes, após `setSources(res.sources)`, pré-popular a textarea com o valor do projeto:

```typescript
setInstructions(currentProject?.sourceInstructions ?? '');
```

Adicionar handler de salvar:

```typescript
async function handleSaveInstructions() {
  if (!currentProject) return;
  try {
    setInstructionsSaving(true);
    setInstructionsFeedback('');
    await updateProjectInstructions(currentProject.id, instructions);
    setInstructionsFeedback(t(language, 'projectSources.instructionsSaved'));
  } catch (saveError) {
    setInstructionsFeedback(saveError instanceof Error ? saveError.message : 'Erro ao salvar.');
  } finally {
    setInstructionsSaving(false);
  }
}
```

No JSX, dentro do bloco `sources.length > 0` (após `</div>` da lista de fontes), adicionar a seção de instruções:

```tsx
<div className="project-sources-instructions">
  <h3>{t(language, 'projectSources.instructionsTitle')}</h3>
  <textarea
    className="project-sources-instructions-textarea"
    value={instructions}
    onChange={(e) => setInstructions(e.target.value)}
    placeholder={t(language, 'projectSources.instructionsPlaceholder')}
    rows={4}
  />
  <div className="project-sources-instructions-footer">
    {instructionsFeedback ? (
      <span className="project-sources-feedback success">{instructionsFeedback}</span>
    ) : (
      <span />
    )}
    <button
      type="button"
      className="project-sources-save-btn"
      onClick={() => void handleSaveInstructions()}
      disabled={instructionsSaving}
    >
      {instructionsSaving ? t(language, 'projectSources.saving') : t(language, 'projectSources.save')}
    </button>
  </div>
</div>
```

- [ ] **Step 3: Adicionar chaves i18n**

Em `frontend/src/i18n.ts`, adicionar às chaves do tipo:

```typescript
| 'projectSources.instructionsTitle'
| 'projectSources.instructionsPlaceholder'
| 'projectSources.instructionsSaved'
| 'projectSources.saving'
| 'projectSources.save'
```

E nos objetos de tradução `pt` e `en`:

```typescript
// pt-BR
'projectSources.instructionsTitle': 'Instruções de uso',
'projectSources.instructionsPlaceholder': 'Ex: Sempre cite o número da página ao referenciar documentos. Siga as regras do arquivo de políticas.',
'projectSources.instructionsSaved': 'Instruções salvas.',
'projectSources.saving': 'Salvando…',
'projectSources.save': 'Salvar',

// en
'projectSources.instructionsTitle': 'Usage instructions',
'projectSources.instructionsPlaceholder': 'E.g. Always cite the page number when referencing documents. Follow the rules in the policy file.',
'projectSources.instructionsSaved': 'Instructions saved.',
'projectSources.saving': 'Saving…',
'projectSources.save': 'Save',
```

- [ ] **Step 4: Verificar TypeScript do frontend compila**

```bash
cd frontend && npm run build 2>&1 | tail -20
```

Esperado: sem erros de tipo.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/services/projects.service.ts frontend/src/components/chat/ProjectSourcesPanel.tsx frontend/src/i18n.ts
git commit -m "feat(frontend): textarea de instruções de uso no painel de fontes do projeto"
```

---

## Task 8: Limpeza do legado SQLite — migrar placeholders `?` → `$N`

**Files:**
- Modify: `backend/src/database/db.ts`
- Modify: `backend/src/services/projects.repository.ts` (parcialmente feito na Task 2)
- Modify: `backend/src/services/attachments.repository.ts`
- Modify: outros arquivos com `db.prepare`

- [ ] **Step 1: Remover `convertPlaceholders` de `db.ts`**

Em `backend/src/database/db.ts`, remover a função `convertPlaceholders`:

```typescript
// REMOVER este bloco:
function convertPlaceholders(sql: string) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}
```

E em `prepare`, trocar `convertPlaceholders(sql)` por `sql` diretamente:

```typescript
prepare(sql: string) {
  return {
    async get<T extends QueryResultRow = QueryResultRow>(...params: unknown[]) {
      const result = await getPool().query<T>(sql, params);
      return result.rows[0];
    },
    async all<T extends QueryResultRow = QueryResultRow>(...params: unknown[]) {
      const result = await getPool().query<T>(sql, params);
      return result.rows;
    },
    async run(...params: unknown[]) {
      return getPool().query(sql, params);
    },
  };
},
```

- [ ] **Step 2: Identificar todos os arquivos com `?` em queries**

```bash
grep -rn "prepare(" backend/src --include="*.ts" -l
```

- [ ] **Step 3: Migrar `attachments.repository.ts`**

Substituir todos os `?` por `$1`, `$2`, etc., em ordem de aparição em cada chamada SQL. Exemplo:

```typescript
// ANTES:
.prepare('SELECT id FROM chats WHERE id = ? AND user_id = ?')
.get<...>(chatId, userId);

// DEPOIS:
.prepare('SELECT id FROM chats WHERE id = $1 AND user_id = $2')
.get<...>(chatId, userId);
```

Fazer o mesmo para todas as queries em `attachments.repository.ts`. Atenção: cada chamada `.prepare(sql)` é independente — a contagem de `$N` começa em `$1` dentro de cada string SQL.

- [ ] **Step 4: Verificar outros arquivos que usam `db.prepare`**

```bash
grep -rn "\?" backend/src/services --include="*.ts" | grep -v "//\|Optional\|regex\|url"
```

Migrar qualquer query restante com `?` para `$N`.

- [ ] **Step 5: Rodar os testes do backend**

```bash
cd backend && npm test 2>&1 | tail -20
```

Esperado: todos passando.

- [ ] **Step 6: Verificar TypeScript compila**

```bash
cd backend && npm run build 2>&1 | tail -10
```

- [ ] **Step 7: Commit**

```bash
git add backend/src/database/db.ts backend/src/services/
git commit -m "refactor(db): remove convertPlaceholders legado SQLite; migrar queries para \$N"
```

---

## Task 9: CSS para a seção de instruções

**Files:**
- Modify: `frontend/src/components/chat/ProjectSourcesPanel.css`

- [ ] **Step 1: Adicionar estilos da seção de instruções**

Em `frontend/src/components/chat/ProjectSourcesPanel.css`, adicionar ao final:

```css
.project-sources-instructions {
  margin-top: 1.5rem;
  padding-top: 1rem;
  border-top: 1px solid var(--border-color, #333);
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.project-sources-instructions h3 {
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--text-secondary, #aaa);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  margin: 0;
}

.project-sources-instructions-textarea {
  width: 100%;
  resize: vertical;
  padding: 0.6rem 0.75rem;
  border-radius: 6px;
  border: 1px solid var(--border-color, #333);
  background: var(--input-bg, #1a1a1a);
  color: var(--text-primary, #fff);
  font-size: 0.875rem;
  font-family: inherit;
  line-height: 1.5;
  box-sizing: border-box;
}

.project-sources-instructions-textarea:focus {
  outline: none;
  border-color: var(--accent-color, #6366f1);
}

.project-sources-instructions-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.project-sources-save-btn {
  padding: 0.4rem 1rem;
  border-radius: 6px;
  border: none;
  background: var(--accent-color, #6366f1);
  color: #fff;
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
  flex-shrink: 0;
}

.project-sources-save-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
```

- [ ] **Step 2: Verificar visualmente no browser**

Iniciar o frontend e abrir um projeto com fontes. Verificar que a seção de instruções aparece abaixo da lista.

```bash
cd frontend && npm run dev
```

- [ ] **Step 3: Commit**

```bash
git add frontend/src/components/chat/ProjectSourcesPanel.css
git commit -m "style(frontend): estilos da seção de instruções de uso no painel de fontes"
```

---

## Task 10: Verificação end-to-end

- [ ] **Step 1: Subir o ambiente completo**

```bash
cd /path/to/TCC && docker-compose -f docker-compose.dev.yml up --build
```

- [ ] **Step 2: Testar fluxo completo**

1. Criar um projeto
2. Fazer upload de um arquivo CSV com dados de exemplo
3. Configurar instruções: "Ao ler dados CSV, sempre formate como tabela markdown"
4. Abrir um chat nesse projeto
5. Enviar: "Mostre os dados do arquivo CSV do projeto"
6. Verificar no Thinking Panel que `read_project_source` foi chamado
7. Verificar que a resposta inclui o conteúdo do arquivo

- [ ] **Step 3: Rodar suites completas**

```bash
cd agents && python -m pytest 2>&1 | tail -5
cd backend && npm test 2>&1 | tail -5
```

- [ ] **Step 4: Commit final de verificação (se necessário)**

```bash
git add .
git commit -m "chore: verificação end-to-end RAG sobre fontes do projeto"
```
