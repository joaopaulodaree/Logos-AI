# Tasks: Agent Thinking Panel

**Branch:** `feature/agent-thinking-panel`  
**Last updated:** 2026-05-21  
**Approach:** TDD — tracer bullets verticais (um test → uma impl → repetir)

---

## Visão Geral

Scope: **frontend only**. Nenhuma alteração em Python ou TypeScript backend.

Arquivos novos:
- `frontend/src/components/chat/ThinkingPanel.tsx`
- `frontend/src/components/chat/ThinkingPanel.test.tsx`

Arquivos modificados:
- `frontend/src/services/chat.service.ts` — adicionar tipo `ThinkingStep` + callback `onThinkingStep`
- `frontend/src/components/chat/ChatWindow.tsx` — conectar `onThinkingStep` ao estado
- `frontend/src/components/chat/ChatMessage.tsx` — renderizar `ThinkingPanel` acima do conteúdo

---

## Tasks

### T1 — Tipo `ThinkingStep` + coleta no `chat.service.ts` ✦ Tracer Bullet

**What:** Definir `ThinkingStep` e adicionar `onThinkingStep` callback ao `streamAgUiChatReply`. Coletar steps a partir dos eventos `TOOL_CALL_START` e `TOOL_CALL_END`.

**Where:** `frontend/src/services/chat.service.ts`

**Reuses:** Evento `TOOL_CALL_START` já mapeia `toolCallNames` (linha ~852). Reutilizar o mesmo mapa.

**TDD — RED primeiro:**

```ts
// ThinkingStep type
it('should emit a running step when TOOL_CALL_START is received', ...)
it('should update step to done with duration when TOOL_CALL_END is received', ...)
it('should not emit steps for messages with no tool calls', ...)
```

**Implementação mínima para GREEN:**
1. Exportar `ThinkingStep` interface
2. Adicionar `onThinkingStep?: (step: ThinkingStep) => void` em `StreamHandlers`
3. Em `processEvent`: no `TOOL_CALL_START`, criar step `running` e chamar `onThinkingStep`
4. Em `processEvent`: no `TOOL_CALL_END`, calcular duration e chamar `onThinkingStep` com step `done`

**Done when:** Testes passando. `chat.service.ts` exporta `ThinkingStep` e chama `onThinkingStep` corretamente.

**Gate:** `cd frontend && npm test -- --testPathPattern="chat.service"`

---

### T2 — Componente `ThinkingPanel` — chip colapsado

**What:** Criar `ThinkingPanel.tsx` com estado colapsado: chip compacto com ícones, nomes e tempo total.

**Where:** `frontend/src/components/chat/ThinkingPanel.tsx` (novo)

**Depends on:** T1 (tipo `ThinkingStep` disponível)

**TDD — RED primeiro:**

```ts
it('should render a compact chip with tool names when collapsed', ...)
it('should show total duration when all steps are done', ...)
it('should not render when steps array is empty', ...)
it('should show expand arrow icon', ...)
```

**Implementação mínima para GREEN:**
1. Componente com props `{ steps, isStreaming }`
2. Estado local `expanded` — inicia `false` quando `isStreaming=false`
3. Retorna `null` quando `steps.length === 0`
4. Renderizar chip: emoji+nome por step único + soma de durations + seta `›`

**Done when:** Testes passando. Chip visível com conteúdo correto.

**Gate:** `cd frontend && npm test -- --testPathPattern="ThinkingPanel"`

---

### T3 — Componente `ThinkingPanel` — lista expandida

**What:** Adicionar view expandida ao `ThinkingPanel`: lista sequencial de steps com emoji, label, status e duração.

**Where:** `frontend/src/components/chat/ThinkingPanel.tsx`

**Depends on:** T2

**TDD — RED primeiro:**

```ts
it('should render step list when expanded', ...)
it('should show spinner for running step', ...)
it('should show check for done step', ...)
it('should show error icon for error step', ...)
it('should show duration in seconds for done step', ...)
it('should show correct emoji for each known tool', ...)
it('should fall back to robot emoji for unknown tool', ...)
```

**Implementação mínima para GREEN:**
1. Toggle `expanded` ao clicar no chip
2. Quando expandido: renderizar lista de steps
3. Mapa `TOOL_STEP_CONFIG`: `Record<string, { emoji: string; label: string }>`
4. Ícone de status por `step.status`
5. Duração formatada: `(ms / 1000).toFixed(1) + 's'`

**Done when:** Testes passando. Lista expandida mostra todos os steps com info correta.

**Gate:** `cd frontend && npm test -- --testPathPattern="ThinkingPanel"`

---

### T4 — Comportamento de streaming: auto-expand / auto-collapse

**What:** Quando `isStreaming=true`, o painel deve ser sempre expandido. Quando `isStreaming` muda de `true` para `false`, deve colapsar automaticamente.

**Where:** `frontend/src/components/chat/ThinkingPanel.tsx`

**Depends on:** T3

**TDD — RED primeiro:**

```ts
it('should be expanded when isStreaming is true', ...)
it('should collapse automatically when isStreaming changes from true to false', ...)
it('should not show toggle button while streaming', ...)
```

**Implementação mínima para GREEN:**
1. `useEffect([isStreaming])`: quando `isStreaming` muda para `false`, setar `expanded = false`
2. Quando `isStreaming=true`: não renderizar botão de toggle, manter expandido

**Done when:** Testes passando. Painel expande durante streaming, colapsa ao finalizar.

**Gate:** `cd frontend && npm test -- --testPathPattern="ThinkingPanel"`

---

### T5 — Conectar ao `ChatWindow.tsx`

**What:** Usar o callback `onThinkingStep` do `streamAgUiChatReply` para popular `steps` no estado da mensagem assistente em tempo real.

**Where:** `frontend/src/components/chat/ChatWindow.tsx`

**Depends on:** T1, T4

**Sem testes unitários aqui** — `ChatWindow` é um componente de orquestração com muita lógica de estado difícil de testar unitariamente. Validar via teste manual (UAT).

**Implementação:**
1. Adicionar `steps?: ThinkingStep[]` à interface `Message` em `chat.service.ts`
2. No handler de streaming do `ChatWindow`: acumular steps num `Map<toolCallId, ThinkingStep>`
3. `onThinkingStep`: upsert no map → atualizar `setMessages` com `steps` da mensagem temporária
4. `onDone`: garantir que os steps finais ficam na mensagem assistente persistida

**Done when:** Durante um chat com tool call real (ex: perguntar sobre o tempo), o ThinkingPanel aparece e colapsa ao fim.

---

### T6 — Renderizar `ThinkingPanel` no `ChatMessage.tsx`

**What:** Adicionar `<ThinkingPanel>` no topo do conteúdo de mensagens assistente que tenham `steps`.

**Where:** `frontend/src/components/chat/ChatMessage.tsx`

**Depends on:** T5

**Implementação:**
1. Adicionar prop `isStreaming?: boolean` ao `ChatMessageProps` se necessário
2. Renderizar `<ThinkingPanel steps={message.steps ?? []} isStreaming={isStreaming} />` acima do markdown
3. Estilo: separador visual sutil entre o painel e o texto

**Done when:** ThinkingPanel visível na UI acima do texto da resposta.

**Gate:** Build passa — `cd frontend && npm run build`

---

### T7 — Estilos e polish

**What:** Garantir que o ThinkingPanel se integra visualmente com o design system existente (dark/light mode, tipografia, espaçamento).

**Where:** `ThinkingPanel.tsx` + eventual CSS/Tailwind

**Depends on:** T6

**Checklist:**
- [ ] Chip tem visual discreto (opacidade/cor secundária), não compete com o conteúdo
- [ ] Transição suave ao expandir/colapsar (CSS transition)
- [ ] Spinner animado durante `running`
- [ ] Funciona no dark mode e no light mode
- [ ] Responsivo em mobile

**Done when:** Visual aprovado com screenshot ou inspeção manual.

---

## Ordem de Execução

```
T1 → T2 → T3 → T4 → T5 → T6 → T7
```

Todos sequenciais (cada task depende da anterior).

---

## Status

| Task | Status |
|------|--------|
| T1 — Tipo ThinkingStep + chat.service.ts | ⬜ pending |
| T2 — Chip colapsado | ⬜ pending |
| T3 — Lista expandida | ⬜ pending |
| T4 — Auto-expand/collapse streaming | ⬜ pending |
| T5 — ChatWindow.tsx integration | ⬜ pending |
| T6 — ChatMessage.tsx render | ⬜ pending |
| T7 — Estilos e polish | ⬜ pending |
