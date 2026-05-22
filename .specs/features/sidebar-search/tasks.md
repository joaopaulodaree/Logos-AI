# Tasks: Busca de Mensagens no Sidebar

**Feature:** sidebar-search  
**Status:** Not started  
**Criado:** 2026-05-22  

---

## Ordem de execução

```
T1 → T2 → T3 → T4 (can run [P] with T3) → T5 → T6 → T7
```

---

## T1 — Instalar DOMPurify

**What:** Instalar `dompurify` e `@types/dompurify` no frontend.

**Where:** `frontend/`

**Depends on:** nada

**Command:**
```bash
cd frontend && npm install dompurify && npm install --save-dev @types/dompurify
```

**Done when:**
- `dompurify` aparece em `frontend/package.json` → `dependencies`
- `@types/dompurify` aparece em `devDependencies`
- `npm install` termina sem erros

**Tests:** nenhum (instalação)

**Gate:** `cd frontend && npm run build` — sem erros de TypeScript

---

## T2 — Migração de banco: coluna tsvector + GIN index

**What:** Adicionar bloco de migração idempotente em `initializeDatabase()` que cria a coluna `content_tsv` e o GIN index na tabela `messages`.

**Where:** `backend/src/database/db.ts` — após o bloco `CREATE TABLE IF NOT EXISTS messages`

**Depends on:** nada (pode rodar em paralelo com T1, mas é lógico primeiro)

**Refs spec:** SB-001, SB-002, SB-003

**Code a inserir:**
```sql
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name='messages' AND column_name='content_tsv'
  ) THEN
    ALTER TABLE messages
      ADD COLUMN content_tsv tsvector
      GENERATED ALWAYS AS (to_tsvector('portuguese', content)) STORED;
    CREATE INDEX idx_messages_content_tsv ON messages USING GIN (content_tsv);
  END IF;
END $$;
```

**Done when:**
- Bloco SQL presente em `db.ts` após o bloco de criação da tabela `messages`
- Bloco é idempotente (re-executar não causa erro)
- TypeScript compila sem erros

**Tests:**
- Teste de integração: `content_tsv` existe após `initializeDatabase()` em DB de teste
- Teste de idempotência: executar `initializeDatabase()` duas vezes não lança exceção

**Gate:** `cd backend && npm test` passa

---

## T3 — Backend: controller `searchMessages`

**What:** Implementar `searchMessages` em `chat.controller.ts` + registrar rota em `chat.routes.ts`.

**Where:**
- `backend/src/controllers/chat.controller.ts` — adicionar export `searchMessages`
- `backend/src/routes/chat.routes.ts` — adicionar `app.get('/chats/search', searchMessages)`

**Depends on:** T2 (coluna existe)

**Refs spec:** SB-004, SB-005, SB-006, SB-007, SB-008, SB-009

**Controller:**
```typescript
export async function searchMessages(request: FastifyRequest, reply: FastifyReply) {
  const userId = (request.user as { id: string }).id;
  const q = (request.query as { q?: string }).q?.trim();

  if (!q || q.length < 2) {
    return reply.send({ results: [] });
  }

  const results = await db.prepare(`
    SELECT
      c.id        AS chat_id,
      c.title     AS chat_title,
      m.id        AS message_id,
      m.role,
      ts_headline(
        'portuguese',
        m.content,
        plainto_tsquery('portuguese', ?),
        'MaxWords=15, MinWords=5, StartSel=<mark>, StopSel=</mark>, HighlightAll=false'
      ) AS snippet,
      m.created_at
    FROM messages m
    JOIN chats c ON c.id = m.chat_id
    WHERE c.user_id = ?
      AND m.content_tsv @@ plainto_tsquery('portuguese', ?)
    ORDER BY m.created_at DESC
    LIMIT 20
  `).all<{
    chat_id: string;
    chat_title: string;
    message_id: string;
    role: string;
    snippet: string;
    created_at: string;
  }>(q, userId, q);

  return reply.send({ results });
}
```

**Nota:** `db.prepare().all()` usa wrapper com `convertPlaceholders()` que transforma `?` em `$1/$2/$3` — compatível com `pg`.

**Rota:** registrar como `app.get('/chats/search', searchMessages)` dentro de `chatRoutes`, junto às demais rotas autenticadas.

**Done when:**
- `searchMessages` exportado de `chat.controller.ts`
- Rota registrada em `chat.routes.ts`
- TypeScript compila

**Tests (via TDD — escrever ANTES da implementação):**
```
describe('GET /chats/search', () => {
  it('retorna [] quando q tem 1 char')          // SB-005, SC-8
  it('retorna [] quando q está vazio')           // SB-005
  it('retorna resultados com snippet HTML')      // SB-007, SC-3
  it('não retorna mensagens de outro usuário')   // SB-006, SC-7
  it('retorna [] para query só com stop words') // SB-009
  it('retorna máximo 20 resultados')            // SB-008
})
```

**Gate:** `cd backend && npm test` — todos os testes novos passam

---

## T4 — Frontend: serviço `searchMessages` [P com T3]

**What:** Adicionar `MessageSearchResult` interface e `searchMessages()` em `chat.service.ts`.

**Where:** `frontend/src/services/chat.service.ts`

**Depends on:** nada (pode rodar em paralelo com T3)

**Refs spec:** SB-010, SB-011, SB-012

**Code:**
```typescript
export interface MessageSearchResult {
  chat_id: string;
  chat_title: string;
  snippet: string;
  created_at: string;
  // message_id e role retornados pelo backend mas não usados no frontend v1
  message_id?: string;
  role?: 'user' | 'assistant';
}

export async function searchMessages(q: string): Promise<MessageSearchResult[]> {
  const res = await fetch(`${API_BASE}/chats/search?q=${encodeURIComponent(q)}`, {
    credentials: 'include',
  });
  if (!res.ok) return [];
  const data = await res.json() as { results: MessageSearchResult[] };
  return data.results;
}
```

**Done when:**
- Interface e função exportadas de `chat.service.ts`
- TypeScript compila sem erros

**Tests (TDD):**
```
describe('searchMessages', () => {
  it('retorna array de resultados em sucesso')
  it('retorna [] em erro HTTP (não propaga)')  // SB-011
  it('encoda q corretamente na URL')
})
```

**Gate:** `cd frontend && npm test` — testes novos passam

---

## T5 — i18n: adicionar 8 chaves

**What:** Adicionar as 4 novas chaves ao objeto pt-BR e ao objeto en em `i18n.ts`.

**Where:** `frontend/src/i18n.ts`

**Depends on:** nada (pode ser feito a qualquer momento antes de T6)

**Refs spec:** SB-023, SB-024

**pt-BR:**
```typescript
'sidebar.searchPlaceholder': 'Buscar mensagens...',
'sidebar.searching': 'Buscando...',
'sidebar.noResults': 'Nenhum resultado encontrado.',
'sidebar.searchError': 'Erro ao buscar. Tente novamente.',
```

**en:**
```typescript
'sidebar.searchPlaceholder': 'Search messages...',
'sidebar.searching': 'Searching...',
'sidebar.noResults': 'No results found.',
'sidebar.searchError': 'Search failed. Please try again.',
```

**Também:** adicionar as 4 chaves ao union type `TranslationKey` (ou equivalente) na linha onde os tipos de chaves são declarados.

**Done when:**
- 8 traduções presentes
- Tipo `TranslationKey` (ou similar) inclui as 4 novas chaves
- `cd frontend && npm run build` sem erros de tipo

**Tests:** nenhum teste adicional (strings estáticas — cobertura via TypeScript)

**Gate:** `cd frontend && npx tsc --noEmit` sem erros

---

## T6 — Frontend: Sidebar.tsx — search UI

**What:** Adicionar estado de busca, debounce com cleanup, campo de busca no JSX e painel de resultados.

**Where:** `frontend/src/components/layout/Sidebar.tsx`

**Depends on:** T1 (DOMPurify), T4 (searchMessages), T5 (i18n keys)

**Refs spec:** SB-013 a SB-022

**Mudanças em `Sidebar.tsx`:**

1. Imports:
   - `import DOMPurify from 'dompurify'`
   - `import { searchMessages, type MessageSearchResult } from '../../services/chat.service'`
   - `Search, X` de `lucide-react`
   - `useRef` de `react`

2. Estado:
   ```typescript
   const [searchQuery, setSearchQuery] = useState('');
   const [searchResults, setSearchResults] = useState<MessageSearchResult[]>([]);
   const [isSearching, setIsSearching] = useState(false);
   const [searchError, setSearchError] = useState(false);
   const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
   ```

3. useEffect cleanup:
   ```typescript
   useEffect(() => () => {
     if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
   }, []);
   ```

4. `handleSearchChange(value: string)` — debounce 300ms com estados loading/error

5. JSX campo de busca — entre `sidebar-header` e `sidebar-content` (se sidebar aberto)

6. JSX painel de resultados — substitui `sidebar-content` quando `searchQuery.trim()` não vazio

**Snippet sanitization:**
```typescript
dangerouslySetInnerHTML={{
  __html: DOMPurify.sanitize(result.snippet, { ALLOWED_TAGS: ['mark'] })
}}
```

**Done when:**
- Campo de busca renderiza entre header e lista de chats
- Debounce 300ms funcionando
- Estados: loading, error, empty, results — todos renderizados corretamente
- Clicar resultado chama `openChat` e limpa `searchQuery`
- Limpar campo restaura lista original

**Tests (TDD):**
```
describe('Sidebar search', () => {
  it('renderiza campo de busca quando sidebar aberto')       // SC-1
  it('debounce: não chama searchMessages antes de 300ms')    // SC-2
  it('debounce: chama searchMessages após 300ms')            // SC-2
  it('mostra loading enquanto busca')                        // SB-017
  it('mostra "Nenhum resultado" quando lista vazia')         // SB-017
  it('mostra resultados com snippet sanitizado')             // SC-3, SB-019
  it('clicar resultado chama openChat e limpa query')        // SC-4, SB-020
  it('limpar campo restaura lista de chats')                 // SC-5, SB-022
  it('mostra erro quando searchMessages rejeita')            // SB-017
  it('cancela timer no unmount')                             // SB-015
})
```

**Gate:** `cd frontend && npm test` — todos os testes novos passam sem regressões

---

## T7 — CSS: estilos de busca

**What:** Adicionar classes `.sidebar-search`, `.search-result-item`, etc. em `Sidebar.css`.

**Where:** `frontend/src/components/layout/Sidebar.css`

**Depends on:** T6 (as classes são referenciadas em Sidebar.tsx)

**Refs spec:** (design doc, seção 6)

**Done when:**
- Todas as classes referenciadas em T6 estão no CSS
- Sem erros de build

**Tests:** inspeção visual (não há testes de CSS unitários no projeto)

**Gate:** `cd frontend && npm run build` sem warnings sobre classes ausentes

---

## Checklist de Conclusão

- [ ] T1 — DOMPurify instalado
- [ ] T2 — Migração de banco aplicada e idempotente
- [ ] T3 — Endpoint `/chats/search` funcionando com testes passando
- [ ] T4 — `searchMessages()` no serviço com testes passando
- [ ] T5 — 8 chaves i18n adicionadas (pt-BR + en)
- [ ] T6 — Sidebar.tsx com busca funcionando, 10 testes passando
- [ ] T7 — CSS completo
- [ ] `cd backend && npm test` — todos passam, sem regressões
- [ ] `cd frontend && npm test` — todos passam, sem regressões
- [ ] `cd frontend && npm run build` — sem erros
