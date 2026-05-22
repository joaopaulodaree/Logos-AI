# Feature: Busca de Mensagens no Sidebar

**ID:** sidebar-search  
**Status:** Ready to implement  
**Branch:** feat/sidebar-search  
**Design doc:** `~/.gstack/projects/joaopaulodaree-TCC/joaopaulodare-main-design-20260522-102631.md`  
**Decision:** AD-035 (ver STATE.md)

---

## Problema

O sidebar lista conversas por título e data. Não há como localizar uma mensagem específica sem abrir cada chat manualmente.

## Solução

Campo de busca always-visible no sidebar que pesquisa o conteúdo das mensagens via PostgreSQL full-text search (`tsvector` + GIN index + `ts_headline()`), retornando resultados com snippet do trecho encontrado.

---

## Requisitos

### Backend

**SB-001** — Migração de schema: coluna `content_tsv tsvector GENERATED ALWAYS AS (to_tsvector('portuguese', content)) STORED` na tabela `messages`.

**SB-002** — GIN index `idx_messages_content_tsv` sobre `messages.content_tsv`.

**SB-003** — A migração deve ser idempotente: só executa se a coluna ainda não existe (bloco `DO $$ BEGIN ... END $$`).

**SB-004** — Endpoint `GET /chats/search?q={query}` atrás do middleware de autenticação existente.

**SB-005** — Query com `q` vazio ou `q.length < 2` retorna `{ results: [] }` sem executar SQL.

**SB-006** — O endpoint filtra por `chats.user_id = userId` da sessão autenticada — isolamento garantido por SQL, não por lógica de aplicação.

**SB-007** — Snippet gerado por `ts_headline('portuguese', m.content, plainto_tsquery('portuguese', q), 'MaxWords=15, MinWords=5, StartSel=<mark>, StopSel=</mark>, HighlightAll=false')`.

**SB-008** — Resposta: `{ results: SearchResult[] }` com até 20 itens ordenados por `m.created_at DESC`.

**SB-009** — `plainto_tsquery` com stop words retorna tsvector vazio → resultado vazio, sem crash (comportamento nativo do PostgreSQL).

### Frontend — Serviço

**SB-010** — `searchMessages(q: string): Promise<MessageSearchResult[]>` em `chat.service.ts`.

**SB-011** — `searchMessages` retorna `[]` em caso de erro HTTP (não propaga exceção).

**SB-012** — Interface `MessageSearchResult` exportada de `chat.service.ts` com campos: `chat_id`, `chat_title`, `snippet`, `created_at`. Campo `message_id` e `role` presentes no tipo mas não usados no frontend v1.

### Frontend — Sidebar

**SB-013** — Campo `<input type="search">` always-visible no sidebar, posicionado entre o `sidebar-header` e o `sidebar-content`.

**SB-014** — Botão `×` (clear) aparece quando `searchQuery` não vazio; limpar reseta o estado de busca.

**SB-015** — Debounce de 300ms antes de chamar o endpoint. Timer cancelado no unmount via `useEffect` cleanup.

**SB-016** — Enquanto busca ativa (`searchQuery.trim()` não vazio), `sidebar-content` exibe painel de resultados em vez da lista de chats.

**SB-017** — Estados do painel de resultados: loading, error, empty, results list.

**SB-018** — Cada resultado exibe: título do chat (`search-result-title`) + snippet HTML com `<mark>` (`search-result-snippet`).

**SB-019** — Snippet renderizado via `dangerouslySetInnerHTML` com sanitização: apenas `<mark>` permitido.

**SB-020** — Clicar em resultado chama `openChat(chat_id)` e limpa `searchQuery` (fecha modo busca).

**SB-021** — Resultado ativo (mesmo `chat_id` que `currentChatId`) recebe classe `active`.

**SB-022** — Limpar campo restaura lista normal de chats instantaneamente (sem fetch adicional).

### i18n

**SB-023** — 4 novas chaves em pt-BR: `sidebar.searchPlaceholder`, `sidebar.searching`, `sidebar.noResults`, `sidebar.searchError`.

**SB-024** — Mesmas 4 chaves em en.

---

## Out of Scope (v1)

- Scroll automático até a mensagem específica dentro do chat (`message_id` preservado no tipo para v2)
- Paginação de resultados (limite fixo 20)
- Busca por título de chat
- Highlight em tempo real enquanto digita
- Cmd+K command palette

---

## Success Criteria

| ID | Critério | Testável por |
|----|----------|-------------|
| SC-1 | Campo de busca visível quando sidebar aberto | Inspeção visual / teste de renderização |
| SC-2 | Digitar ≥2 chars dispara fetch após 300ms | Teste unitário com fake timers |
| SC-3 | Resultados mostram título + snippet com `<mark>` | Teste unitário de renderização |
| SC-4 | Clicar resultado abre chat e fecha busca | Teste unitário de handler |
| SC-5 | Limpar campo restaura lista de chats | Teste unitário de state |
| SC-6 | Query com stop words retorna lista vazia sem erro | Teste de integração do endpoint |
| SC-7 | User A não vê mensagens de User B | Teste de integração do endpoint (user scoping) |
| SC-8 | `q` com 1 char retorna `[]` sem fetch ao DB | Teste unitário do controller |

---

## Arquivos Afetados

| Arquivo | Tipo de mudança |
|---------|----------------|
| `backend/src/database/db.ts` | Adicionar bloco de migração em `initializeDatabase()` |
| `backend/src/controllers/chat.controller.ts` | Adicionar `searchMessages` controller |
| `backend/src/routes/chat.routes.ts` | Registrar `GET /chats/search` |
| `frontend/src/services/chat.service.ts` | Adicionar `searchMessages()` e `MessageSearchResult` |
| `frontend/src/components/layout/Sidebar.tsx` | Adicionar search state, debounce, JSX do campo e resultados |
| `frontend/src/components/layout/Sidebar.css` | Adicionar estilos de busca |
| `frontend/src/i18n.ts` | Adicionar 8 chaves (4 pt-BR + 4 en) |

**Nova dependência:** `dompurify` + `@types/dompurify` (sanitização de snippet HTML).
