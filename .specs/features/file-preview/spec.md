# Feature: Preview de Arquivo antes de Enviar

**ID:** file-preview  
**Status:** Implemented  
**Branch:** feat/file-preview-before-send  
**Design doc:** `~/.gstack/projects/joaopaulodaree-TCC/joaopaulodare-main-design-20260522-113225.md`  
**Decision:** AD-036 (ver STATE.md)

---

## Problema

Ao selecionar um CSV ou imagem no `ChatInput`, o usuário vê apenas um chip com nome e
tamanho. Não há como confirmar visualmente que o arquivo correto foi selecionado sem
abrí-lo externamente, especialmente para CSVs onde o nome não revela o conteúdo.

## Solução

O staging box do `ChatInput` exibe um preview inline antes do envio:

- **CSV**: tabela com 1 linha de cabeçalho + até 5 linhas de dados
- **Imagem** (`.png`, `.jpg`, `.jpeg`): thumbnail 80×80px

Tudo client-side — nenhum dado vai ao servidor antes do envio.

---

## Requisitos

### Hook `useFilePreview`

**FP-001** — O hook recebe `PendingAttachment[]` e retorna `Map<localId, PreviewData>`.

**FP-002** — `PreviewData` é uma union:
```ts
type PreviewData =
  | { type: 'csv'; headers: string[]; rows: string[][] }
  | { type: 'image'; objectUrl: string }
  | { type: 'error'; message: string }
  | { type: 'none' }
```

**FP-003** — CSV simples: `file.text()` + `split(/\r?\n/)` + `split(',').map(trim)`.
`rows[0]` → `headers`. `rows[1..5]` → `rows` (máximo 5 linhas de dados).

**FP-004** — CSV com `file.size === 0` → `{ type: 'none' }`.

**FP-005** — CSV com `file.size > 2MB` → `{ type: 'none' }` sem parse (proteção de main thread).

**FP-006** — Imagem (`.png`, `.jpg`, `.jpeg`): `URL.createObjectURL(file)` → `{ type: 'image', objectUrl }`.

**FP-007** — Qualquer outro tipo de arquivo → `{ type: 'none' }`.

**FP-008** — Cleanup: `URL.revokeObjectURL` chamado no return do `useEffect` para cada `objectUrl` criado.

**FP-009** — Stale-closure guard: flag `cancelled` setada no cleanup; resultado async descartado se `cancelled === true` antes de `setPreviews`.

**FP-010** — `useFilePreview([])` retorna `Map` vazio (sem side effects).

### Integração no `ChatInput`

**FP-011** — `useFilePreview(attachments)` chamado no corpo de `ChatInput`, resultado disponível como `previews: Map<string, PreviewData>`.

**FP-012** — Chips com preview recebem classe CSS `with-preview` e layout em coluna.

**FP-013** — Header do chip (ícone + nome + tamanho + botão remover) agrupado em `.attachment-chip-header` separado da área de preview.

**FP-014** — Botão remover posicionado no topo-direito do chip (dentro de `.attachment-chip-header`), acima do preview.

**FP-015** — Componente `AttachmentPreview` renderiza:
  - `type === 'image'`: `<img className="attachment-preview-image" src={objectUrl} alt={`preview ${name}`} />`
  - `type === 'csv'`: `<table className="attachment-preview-table">` com `<thead>` (headers) e `<tbody>` (rows)
  - `type === 'none' | 'error' | undefined`: `null`

**FP-016** — Chips sem preview (`.txt`, `.pdf`, `.xlsx`, etc.) mantêm layout e comportamento idênticos ao anterior.

### CSS

**FP-017** — `.attachment-chip.with-preview`: `flex-direction: column`, `max-width: min(100%, 480px)`, `gap: 8px`.

**FP-018** — `.attachment-preview-table-wrapper`: `overflow-x: auto` (tabelas com muitas colunas scrollam horizontalmente sem quebrar o layout).

**FP-019** — `.attachment-preview-table`: `font-size: 11px`, `font-family: var(--mono)`, cells com `min-width: 60px`, `padding: 3px 8px`.

**FP-020** — `.attachment-preview-image`: `width: 80px`, `height: 80px`, `object-fit: cover`, `border-radius: 4px`.

---

## Limitações Conhecidas (v1)

- CSV com campos entre aspas contendo vírgulas (ex: `"João, Silva",30`) quebra o split nativo.
  Mitigação futura: trocar parser por `papaparse` (~10 linhas no hook).
- Encoding ISO-8859-1 (Excel PT-BR exportado): `file.text()` assume UTF-8 — caracteres podem aparecer corrompidos no preview.
- Blob URL no HMR (Vite): Fast Refresh pode não acionar `useEffect` cleanup em desenvolvimento.

---

## Out of Scope (v1)

- Preview de `.pdf` e `.xlsx`
- Paginação de linhas CSV (mais de 5 linhas visíveis)
- Preview expansível / modal ao clicar no thumbnail
- Preview pós-envio (AttachmentList no histórico de mensagens permanece sem alteração)

---

## Success Criteria

| ID | Critério | Testável por |
|----|----------|--------------|
| SC-1 | CSV selecionado mostra tabela com cabeçalho + até 5 linhas | Teste unitário + inspeção visual |
| SC-2 | CSV com 2 linhas de dados mostra as 2 linhas | Teste unitário |
| SC-3 | CSV vazio (0 bytes) não mostra preview | Teste unitário |
| SC-4 | CSV > 2MB não mostra preview (sem parse) | Teste unitário |
| SC-5 | PNG selecionado mostra thumbnail 80×80px | Teste unitário + inspeção visual |
| SC-6 | .txt selecionado não mostra preview (chip normal) | Teste unitário |
| SC-7 | Múltiplos attachments mistos → Map correto por localId | Teste unitário |
| SC-8 | Remover imagem → `URL.revokeObjectURL` chamado | Teste unitário com spy |
| SC-9 | 5 attachments simultâneos → 5 entradas no Map | Teste unitário |
| SC-10 | Botão remover destrói preview junto com o chip | Inspeção visual |
| SC-11 | CSV com muitas colunas scrollável horizontalmente | Inspeção visual |

---

## Arquivos Afetados

| Arquivo | Tipo de mudança |
|---------|----------------|
| `frontend/src/hooks/useFilePreview.ts` | **Novo** — hook com lógica de preview |
| `frontend/src/hooks/useFilePreview.test.ts` | **Novo** — 9 testes unitários (RTL + Vitest) |
| `frontend/src/components/chat/ChatInput.tsx` | **Modificado** — import hook, `AttachmentPreview` component, chips com preview |
| `frontend/src/components/chat/ChatInput.css` | **Modificado** — estilos `with-preview`, tabela, thumbnail |

**Novas dependências:** nenhuma.
