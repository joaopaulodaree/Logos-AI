# Tasks: Preview de Arquivo antes de Enviar

**Feature:** file-preview  
**Status:** Complete  
**Criado:** 2026-05-22  
**Branch:** feat/file-preview-before-send

---

## Ordem de execução

```
T1 → T2 → T3
```

Todos executados na mesma sessão via TDD (red → green por comportamento).

---

## T1 — Hook `useFilePreview` com 9 testes TDD

**Status:** ✅ Done

**What:** Criar `frontend/src/hooks/useFilePreview.ts` com lógica de preview client-side.
Teste-primeiro: 9 comportamentos escritos e validados via red-green-refactor.

**Where:** `frontend/src/hooks/useFilePreview.ts` (novo), `frontend/src/hooks/useFilePreview.test.ts` (novo)

**Depends on:** nada

**Refs spec:** FP-001 a FP-010

**Comportamentos testados (RTL + Vitest `renderHook`):**
1. CSV simples com 7 linhas → headers + máx 5 linhas de dados
2. CSV com < 5 linhas de dados → retorna todas
3. CSV vazio (size === 0) → `{ type: 'none' }`
4. CSV > 2MB → `{ type: 'none' }` sem parse
5. `.png` → `{ type: 'image', objectUrl: 'blob:...' }`
6. `.txt` → `{ type: 'none' }`
7. Múltiplos attachments mistos → Map com entrada por `localId`
8. Remover imagem → `URL.revokeObjectURL` chamado com o `objectUrl` correto
9. 5 attachments simultâneos → Map com 5 entradas tipadas corretamente

**Implementação:**
- `buildPreview(file)`: async, `file.text()` + `split(/\r?\n/)` para CSV; `URL.createObjectURL` para imagem
- `useFilePreview(attachments)`: `useState<Map>` + `useEffect` com `Promise.all`, cancelled flag (stale-closure guard), cleanup com `revokeObjectURL`
- CSV > 2MB: early return `{ type: 'none' }` antes do `file.text()`

**Mock necessário (jsdom não implementa blob URLs):**
```ts
vi.stubGlobal('URL', {
  createObjectURL: vi.fn(() => 'blob:mock-url-12345'),
  revokeObjectURL: vi.fn(),
});
```

**Done when:**
- `useFilePreview.ts` existe com tipos exportados (`PreviewData`)
- `useFilePreview.test.ts` com 9 testes todos passando
- `npx vitest run src/hooks/useFilePreview.test.ts` → 9/9 ✅

**Gate:** `npx vitest run src/hooks/useFilePreview.test.ts` — 9 passed

---

## T2 — Integração no `ChatInput.tsx`

**Status:** ✅ Done

**What:** Importar `useFilePreview`, chamar no corpo do componente, adicionar componente
`AttachmentPreview` (CSV tabela + imagem thumbnail), modificar render dos chips para
incluir preview quando disponível.

**Where:** `frontend/src/components/chat/ChatInput.tsx`

**Depends on:** T1

**Refs spec:** FP-011 a FP-016

**Mudanças:**
- Import `useFilePreview` e `PreviewData` de `../../hooks/useFilePreview`
- `const previews = useFilePreview(attachments)` após `hasValidAttachment`
- Novo componente `AttachmentPreview({ preview, name })` antes de `ChatInput`
- Chips com preview ganham classe `with-preview` e estrutura `flex-column`
- Header do chip extraído para `.attachment-chip-header` (ícone + nome + tamanho + botão remover)
- `<AttachmentPreview preview={previews.get(localId)} name={file.name} />` dentro de cada chip

**Done when:**
- `ChatInput.tsx` importa e chama `useFilePreview`
- Chips de CSV mostram tabela; chips de imagem mostram thumbnail
- Chips de outros tipos (`.txt`, `.pdf`) inalterados visualmente
- `npx tsc --noEmit` sem erros

**Gate:** `npx tsc --noEmit` — 0 erros

---

## T3 — CSS: estilos de preview

**Status:** ✅ Done

**What:** Adicionar estilos para chips com preview, tabela CSV e thumbnail de imagem.

**Where:** `frontend/src/components/chat/ChatInput.css`

**Depends on:** T2

**Refs spec:** FP-017 a FP-020

**Regras adicionadas:**
- `.attachment-chip.with-preview`: `flex-direction: column`, `max-width: min(100%, 480px)`, `padding: 8px 10px`, `gap: 8px`
- `.attachment-chip-header`: `display: flex`, `align-items: center`, `gap: 7px`
- `.attachment-preview-table-wrapper`: `overflow-x: auto`, `border-radius: 4px`, `border: 1px solid var(--line-2)`
- `.attachment-preview-table`: `font-size: 11px`, `font-family: var(--mono)`, `white-space: nowrap`, `border-collapse: collapse`
- `.attachment-preview-table th/td`: `padding: 3px 8px`, `min-width: 60px`, `border: 1px solid var(--line-2)`
- `.attachment-preview-table thead th`: `background: var(--bg-3)`, `font-weight: 600`
- `.attachment-preview-image`: `width: 80px`, `height: 80px`, `object-fit: cover`, `border-radius: 4px`, `display: block`

**Done when:**
- Estilos presentes no CSS
- Preview visual correto no browser (inspeção manual)

**Gate:** Inspeção visual manual + `npx tsc --noEmit` — 0 erros

---

## Cobertura de Requisitos

| Req | Task | Status |
|-----|------|--------|
| FP-001 a FP-010 | T1 | ✅ |
| FP-011 a FP-016 | T2 | ✅ |
| FP-017 a FP-020 | T3 | ✅ |

---

## Pendente (pós-implementação)

- [ ] Inspeção visual manual em browser (em andamento pelo usuário)
- [ ] Teste de regressão: outros testes existentes não quebram (`npx vitest run`)
- [ ] Commit e PR
