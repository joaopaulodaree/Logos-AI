# Feature: Agent Thinking Panel

**Branch:** `feature/agent-thinking-panel`  
**Last updated:** 2026-05-21  
**Status:** Specified

---

## Problem

O usuário não consegue ver o que o AI fez para gerar uma resposta. Quando o AI chama `web_search` ou `generate_plot`, aparece apenas um label temporário de status que some quando o streaming termina. Nenhuma informação persiste na mensagem final.

Isso dificulta:
- Entender por que o AI deu uma determinada resposta
- Saber se o AI usou ferramentas ou respondeu de cabeça
- Demonstrar a arquitetura multi-agente na apresentação do TCC

---

## Solution

Adicionar um **Thinking Panel** a cada mensagem do assistente que usou tools. O painel exibe os **Agent Steps** (tool calls) executados durante a geração da resposta.

- Durante streaming: painel expandido mostrando steps em tempo real com indicador de progresso e emojis.
- Ao terminar streaming: painel colapsa automaticamente em um chip discreto acima do texto.
- No histórico: sempre colapsado, podendo ser expandido pelo usuário.

---

## Requirements

### R-01 — Coleta de steps durante streaming

O `chat.service.ts` deve coletar Agent Steps a partir dos eventos AG-UI durante o streaming e expô-los via callback `onThinkingStep`.

- `TOOL_CALL_START` → cria step com `status: 'running'` e `startedAt = Date.now()`
- `TOOL_CALL_END` → atualiza step para `status: 'done'`, calcula `duration`
- `TOOL_CALL_RESULT` com erro → atualiza step para `status: 'error'`

### R-02 — Tipo `ThinkingStep`

Novo tipo TypeScript:

```ts
interface ThinkingStep {
  toolCallId: string
  toolName: string
  status: 'running' | 'done' | 'error'
  startedAt: number       // Date.now() em ms
  duration?: number       // ms, presente quando status !== 'running'
}
```

### R-03 — `steps` no estado da mensagem

A interface `Message` deve incluir campo opcional `steps?: ThinkingStep[]`. O `ChatWindow.tsx` deve popular esse campo enquanto o streaming ocorre e persistir os steps finais na mensagem assistente ao fim do streaming.

### R-04 — Componente `ThinkingPanel`

Novo componente `frontend/src/components/chat/ThinkingPanel.tsx`.

**Props:**
```ts
interface ThinkingPanelProps {
  steps: ThinkingStep[]
  isStreaming: boolean   // true = forçar expandido
}
```

**Comportamento:**
- `isStreaming=true` → sempre expandido (sem botão de toggle)
- `isStreaming=false` → começa colapsado; botão toggle para expandir/colapsar
- Estado de expandido/colapsado é local ao componente (não persiste)

### R-05 — Chip colapsado

Quando colapsado, exibe uma única linha compacta:

```
🧠 Logos pensou  ·  🔍 web_search  ·  📊 generate_plot  ·  2.1s total   ›
```

- Ícone + nome de cada step (sem repetir steps duplicados)
- Tempo total (soma das durations)
- Seta `›` indicando que é expansível

### R-06 — Lista expandida

Quando expandido, exibe lista de steps na ordem de execução:

```
🧠 O que o Logos fez
────────────────────────────────
🔍 Pesquisando na web...         ✅  1.2s
📊 Gerando gráfico...            ✅  0.8s
```

- Spinner animado `⏳` para step com `status: 'running'`
- Check `✅` para `status: 'done'`
- Cruz `❌` para `status: 'error'`
- Duração à direita quando disponível

### R-07 — Mapeamento de emojis e labels por tool

| Tool name | Emoji | Label PT-BR |
|---|---|---|
| `web_search` | 🔍 | Pesquisando na web |
| `web_extract` | 🌐 | Acessando página |
| `generate_plot` | 📊 | Gerando gráfico |
| `get_weather` | 🌤️ | Consultando clima |
| `image_search` | 🖼️ | Analisando imagem |
| `analyze_plot` | 🔬 | Analisando gráfico |
| `analyze_stock_chart` | 📈 | Analisando mercado |
| `open_browser` | 🌐 | Abrindo página |
| `generate_dashboard` | 📋 | Gerando dashboard |
| `search_metabase` | 🗄️ | Consultando Metabase |
| *(qualquer outro)* | 🤖 | Executando ferramenta |

### R-08 — Posicionamento na mensagem

O `ThinkingPanel` aparece **acima** do conteúdo de texto da mensagem assistente, **abaixo** do avatar/nome. Visível apenas quando `steps.length > 0`.

### R-09 — Sem mudanças no backend

Nenhuma alteração em Python ou TypeScript backend. A feature usa exclusivamente os eventos AG-UI já emitidos pelo chat agent.

### R-10 — Suporte ao histórico

Mensagens carregadas do banco **não têm steps** (o backend não persiste steps). O ThinkingPanel não é exibido para mensagens sem steps. Isso é comportamento esperado e aceito para v1.

---

## Out of Scope

- Mostrar passos internos do Coordinator (delegações a especialistas) — deferred para v2
- Persistir steps no banco para exibição no histórico
- Internacionalização dos labels (apenas PT-BR por ora)
- Accordion com args/resultado de cada step

---

## Acceptance Criteria

- [ ] Durante streaming com tool calls: painel aparece expandido, mostrando steps chegando em tempo real com spinner
- [ ] Ao terminar streaming: painel colapsa automaticamente em chip com nomes das tools e tempo total
- [ ] Clicking no chip/botão: expande e mostra lista completa de steps com durations
- [ ] Clicking novamente: colapsa de volta
- [ ] Mensagem sem tool calls: nenhum painel exibido
- [ ] Mensagem do histórico (sem steps): nenhum painel exibido
- [ ] Cada step mostra emoji correto + label legível
