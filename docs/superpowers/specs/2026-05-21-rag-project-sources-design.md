# RAG sobre Fontes do Projeto

**Data:** 2026-05-21
**Branch:** feature/rag-project-sources
**Status:** Aprovado — pronto para implementação

## Problema

Hoje o TypeScript injeta o `extractedText` completo de todas as fontes do projeto no system prompt (`projectContext`). Com arquivos grandes ou muitas fontes, isso estoura o contexto do LLM e injeta conteúdo irrelevante em toda mensagem.

## Objetivo

Permitir que o chat consulte fontes do projeto sob demanda, via tool call. O LLM decide quais fontes ler com base na conversa — e pode ler múltiplas fontes em sequência. Além disso, o usuário pode configurar instruções específicas sobre como o modelo deve usar as fontes.

## Casos de uso suportados

- "Gere um gráfico de barras baseado nas informações do arquivo vendas.csv"
- "Baseado no arquivo regras.txt do projeto, me fale sobre a política de reembolso"
- "Siga as regras da empresa anexadas ao projeto e redija este e-mail"
- Leitura de múltiplas fontes em uma mesma resposta

---

## Arquitetura

### Fluxo do chat com fontes

```
Usuário: "Gere gráfico do arquivo vendas.csv"
  → TypeScript monta agentRequest:
      projectContext = metadados das fontes + source_instructions
      projectSources = [{id, name, mimeType, extractedText}, ...]
  → Python chat agent monta system prompt com lista de fontes
  → LLM vê: fontes disponíveis (nomes + ids), instruções de uso
  → LLM chama: read_project_source("abc")
  → Coordinator resolve: busca extractedText em projectSources (in-memory)
  → LLM chama: generate_plot com os dados do CSV
  → Usuário vê o gráfico
```

O conteúdo das fontes viaja no payload da request mas **fica fora do contexto do LLM** até o tool call. O LLM pode chamar `read_project_source` múltiplas vezes — uma por fonte.

---

## Componentes e mudanças

### 1. Banco de dados

**Nova coluna em `projects`:**
```sql
ALTER TABLE projects ADD COLUMN IF NOT EXISTS source_instructions TEXT;
```

Nullable. Vazia por padrão.

### 2. Backend TypeScript

**`projects.repository.ts`**
- `getProjectContextForChat` passa a retornar também `source_instructions`
- Nova função `updateProjectInstructions(projectId, userId, instructions)` — PATCH simples

**`chat.controller.ts`**
- `projectContext` (string) passa a conter apenas **metadados** das fontes (id, nome, tipo, tamanho, status) + `source_instructions`
- Novo campo `projectSources` no `agentRequest`: array de `{id, name, mimeType, extractedText}` com o conteúdo completo de cada fonte

**Novo endpoint:**
```
PATCH /projects/:projectId/instructions
Body: { instructions: string }
```

**`projects.routes.ts`:** registrar o novo endpoint.

### 3. Python agent

**`chat/contracts.py`**
- Novo modelo `ProjectSource(id, name, mime_type, extracted_text)` em `ChatContext`
- Novo campo `project_sources: list[ProjectSource]` em `ChatContext`

**`shared/tool_definitions.py`**
- Adicionar definição da tool `read_project_source`:
  ```json
  {
    "name": "read_project_source",
    "description": "Lê o conteúdo completo de uma fonte do projeto pelo seu ID. Use quando o usuário pedir para analisar, referenciar ou usar um arquivo do projeto.",
    "parameters": {
      "source_id": { "type": "string", "description": "ID da fonte a ser lida" }
    }
  }
  ```

**`coordinator/contracts.py`**
- Adicionar `project_sources: list[ProjectSource]` em `CoordinatorContext` para que o handler da tool tenha acesso ao conteúdo das fontes

**`coordinator/agent.py`**
- Implementar handler de `read_project_source`:
  - Recebe `source_id` e a lista `project_sources` de `CoordinatorContext`
  - Retorna `extractedText` da fonte correspondente
  - Retorna erro descritivo se `source_id` não encontrado ou fonte sem texto extraído

**`chat/agent.py`**
- `_build_model_messages`: quando há `project_sources`, injeta system prompt com lista de fontes (metadados) e instrução de uso da tool
- `_MAX_TOOL_CALLS_PER_NAME`: `read_project_source` excluída desse contador — o LLM pode chamá-la uma vez por fonte sem limite artificial

**System prompt gerado (exemplo):**
```
Projeto ativo: Marketing Q1

Instruções do projeto: Sempre cite o número da página ao referenciar documentos.

Fontes disponíveis:
- vendas.csv (id: abc-123, tipo: text/csv, 42 KB)
- regras.txt (id: xyz-456, tipo: text/plain, 8 KB)

Use a tool read_project_source para ler o conteúdo de qualquer fonte antes de responder sobre ela. Você pode chamar a tool múltiplas vezes para ler fontes diferentes.
```

### 4. Frontend

**Painel lateral do projeto (componente de fontes existente):**
- Adicionar seção "Instruções de uso" abaixo da lista de fontes
- Visível apenas quando há pelo menos uma fonte no projeto
- Textarea com placeholder descritivo
- Botão "Salvar" — faz `PATCH /projects/:projectId/instructions`
- Carrega o valor existente ao montar o componente

### 5. Limpeza SQLite

- Remover `convertPlaceholders` de `db.ts`
- Migrar todos os `?` para `$1`, `$2`... em todos os arquivos que usam `db.prepare()`
- Manter o wrapper `db.prepare().get/all/run` — apenas os placeholders mudam

---

## Testes

- **Unit (Python):** `read_project_source` com source_id válido, inválido, lista vazia
- **Unit (Python):** montagem do system prompt com e sem fontes, com e sem instructions
- **Unit (Python):** múltiplos tool calls para fontes diferentes
- **Unit (TypeScript):** `updateProjectInstructions` — salva e retorna correto
- **Unit (TypeScript):** `getProjectContextForChat` inclui `source_instructions`
- **Integration:** upload de fonte → PATCH instructions → chat lê a fonte corretamente

---

## Fora de escopo

- Embeddings, pgvector ou full-text search (arquitetura de retrieval pode evoluir depois)
- Paginação ou limite de fontes por projeto
- Preview de conteúdo da fonte no frontend
- Suporte a fontes sem `extractedText` (arquivos binários sem OCR) — retorna mensagem de erro descritiva
