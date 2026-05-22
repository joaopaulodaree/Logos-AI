# Tasks: Planning Cards

**Feature:** planning-cards  
**Status:** Ready  
**Criado:** 2026-05-22  
**Branch:** feat/planning-cards (criar a partir de main)

---

## Ordem de execução

```
T1 (contratos) → T2 (classifier TDD) → T3 (endpoint) → T4 (injeção context)
                                                           ↓
T5 (frontend types + service TDD) → T6 (PlanningCard TDD) → T7 (CSS) → T8 (ChatMessage) → T9 (ChatWindow)
```

T4 e T5 podem rodar em paralelo após T1 e T2 estarem completos.

---

## T1 — Contratos backend

**Status:** ⬜ Pending

**What:** Adicionar `PlanningStep`, `ClassifyIntentRequest`, `ClassifyIntentResponse` e
o campo `planning_context` em `ChatContext` em `agents/chat/contracts.py`.

**Where:** `agents/chat/contracts.py`

**Depends on:** nada

**Refs spec:** PC-001, PC-002, PC-003, PC-004

**Mudanças:**
```python
# Adicionar após os imports existentes
import uuid  # para T2 — mas IDs são gerados no classifier, não nos contratos

# Novos modelos (adicionar ao final do arquivo)
class PlanningStep(AliasedModel):
    id: str
    title: str
    description: str
    enabled: bool = True

class ClassifyIntentRequest(AliasedModel):
    message: str
    locale: str = "pt-BR"

class ClassifyIntentResponse(AliasedModel):
    is_planning: bool = Field(alias="isPlanning")
    steps: list[PlanningStep] = Field(default_factory=list)

# Em ChatContext: adicionar campo
planning_context: str | None = Field(default=None, alias="planningContext")
```

**Done when:**
- Modelos existem e são importáveis
- `ChatContext` aceita `planningContext` sem quebrar validações existentes
- `python -c "from chat.contracts import PlanningStep, ClassifyIntentRequest, ClassifyIntentResponse"` roda sem erro

**Gate:** `python -c "from chat.contracts import PlanningStep, ClassifyIntentRequest, ClassifyIntentResponse, ChatContext; print('OK')"` → OK

---

## T2 — `intent_classifier.py` com TDD

**Status:** ⬜ Pending

**What:** Criar `agents/chat/intent_classifier.py` com `classify_planning_intent()`.
Escrever os testes PRIMEIRO em `agents/chat/test_intent_classifier.py`, depois implementar.

**Where:** `agents/chat/intent_classifier.py` (novo), `agents/chat/test_intent_classifier.py` (novo)

**Depends on:** T1

**Refs spec:** PC-005 a PC-011

**Testes a escrever (red primeiro):**
1. Mensagem de planejamento → `is_planning=True`, `1 ≤ len(steps) ≤ 8`, cada step tem `id`, `title`, `description`
2. Mensagem não-planejamento ("Gere um gráfico") → `is_planning=False`, `steps=[]`
3. LLM retorna JSON inválido → `is_planning=False` (graceful degradation)
4. LLM retorna `steps=[]` com `is_planning=True` → `is_planning=False`
5. LLM retorna `len(steps) > 8` → `is_planning=False`
6. LLM lança exceção (timeout simulado) → `is_planning=False`
7. `locale="en"` → prompt enviado em inglês (verificar via mock do `client.chat.completions.create`)

**Mock strategy (pytest + unittest.mock):**
```python
# Mock do AsyncOpenAI client
mock_client = AsyncMock()
mock_client.chat.completions.create = AsyncMock(return_value=...)
```

**Implementação:**
- Constantes: `_MAX_PLANNING_STEPS = 8`, `_CLASSIFY_TIMEOUT_SECS = 5.0`, `_CLASSIFY_MODEL = "gpt-4o-mini"`
- Prompt em pt-BR ou en conforme `locale`
- LLM retorna JSON com `{"is_planning": bool, "steps": [{"title": str, "description": str}]}`
- IDs gerados com `str(uuid.uuid4())` no classifier (não pelo LLM)
- Try/except cobrindo timeout, JSONDecodeError, e qualquer exceção da API

**Done when:**
- `agents/chat/test_intent_classifier.py` com 7 testes
- `pytest agents/chat/test_intent_classifier.py` → 7/7 ✅

**Gate:** `pytest agents/chat/test_intent_classifier.py -v` — 7 passed, 0 failed

---

## T3 — Endpoint `POST /chat/classify-intent`

**Status:** ⬜ Pending

**What:** Registrar o endpoint em `agents/app.py` e conectar ao classifier.

**Where:** `agents/app.py`

**Depends on:** T1, T2

**Refs spec:** PC-012, PC-013

**Mudanças:**
```python
# No topo (imports)
from chat.contracts import ClassifyIntentRequest, ClassifyIntentResponse
from chat.intent_classifier import classify_planning_intent

# Novo endpoint (adicionar próximo ao /chat/run)
@app.post("/chat/classify-intent")
async def classify_intent_endpoint(request: ClassifyIntentRequest) -> ClassifyIntentResponse:
    client = AsyncOpenAI()  # usa API key do env
    return await classify_planning_intent(request.message, request.locale, client)
```

**Done when:**
- Endpoint registrado em `app.py`
- `python -c "from app import app; print([r.path for r in app.routes])"` lista `/chat/classify-intent`
- Server sobe sem erro

**Gate:** `python -c "from app import app; routes = [r.path for r in app.routes]; assert '/chat/classify-intent' in routes, f'Missing. Got: {routes}'; print('OK')"` → OK

---

## T4 — Injeção de `planning_context` em `_build_model_messages()`

**Status:** ⬜ Pending

**What:** Se `request.context.planning_context` não for None, injetar mensagem de sistema
antes do primeiro user message em `_build_model_messages()`.

**Where:** `agents/chat/agent.py`

**Depends on:** T1

**Refs spec:** PC-014

**Mudanças em `_build_model_messages()`:**
```python
# Após os system messages existentes (user_instructions, project_context)
# e ANTES do loop de messages, adicionar:
if request.context.planning_context:
    model_messages.append({
        "role": "system",
        "content": (
            f"O usuário aprovou o seguinte plano para esta tarefa: "
            f"{request.context.planning_context}. "
            "Gere a resposta com base exatamente nessas etapas, na ordem aprovada."
        ),
    })
```

**Done when:**
- `_build_model_messages()` inclui o system message de planning quando o campo existe
- Quando `planning_context=None`, nenhum system message adicional é incluído
- `python -c "from chat.agent import _build_model_messages"` roda sem erro

**Gate:** `python -c "from chat.agent import _build_model_messages; print('OK')"` → OK

---

## T5 — Frontend: tipos + serviço `classifyIntent`

**Status:** ⬜ Pending

**What:** Adicionar `PlanningStep`, `PlanningProposal` em `chat.service.ts` e implementar
`classifyIntent()`. Escrever testes PRIMEIRO.

**Where:** `frontend/src/services/chat.service.ts`, `frontend/src/services/chat.service.test.ts`
(criar se não existir) ou `frontend/src/services/__tests__/classifyIntent.test.ts`

**Depends on:** T1 (contratos definem o shape esperado)

**Refs spec:** PC-015, PC-016

**Testes a escrever (red primeiro, mock `fetch`):**
1. Response `{isPlanning: true, steps: [...]}` → retorna `PlanningProposal`
2. Response `{isPlanning: false}` → retorna `null`
3. `fetch` lança erro de rede → retorna `null`
4. Response com status 500 → retorna `null`

**Implementação de `classifyIntent`:**
```typescript
export async function classifyIntent(
  message: string,
  locale: string,
  options?: RequestInit
): Promise<PlanningProposal | null> {
  try {
    const res = await fetch('/agents/chat/classify-intent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, locale }),
      ...options,
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.isPlanning ? (data as PlanningProposal) : null;
  } catch {
    return null;
  }
}
```

**Done when:**
- Tipos `PlanningStep` e `PlanningProposal` exportados de `chat.service.ts`
- `classifyIntent()` implementada e exportada
- 4 testes passando
- `npx tsc --noEmit` sem erros

**Gate:** `npx vitest run src/services/__tests__/classifyIntent.test.ts` (ou path correspondente) — 4 passed

---

## T6 — `PlanningCard.tsx` com TDD

**Status:** ⬜ Pending

**What:** Criar o componente `PlanningCard` com checkbox, edição inline de título e callbacks.
Testes PRIMEIRO.

**Where:** `frontend/src/components/chat/PlanningCard.tsx` (novo),
`frontend/src/components/chat/PlanningCard.test.tsx` (novo)

**Depends on:** T5

**Refs spec:** PC-017 a PC-026

**Testes a escrever (red primeiro, Vitest + Testing Library):**
1. Renderiza lista de steps com checkboxes marcados por padrão
2. Clicar no checkbox de um step → step fica desabilitado (classe/aria)
3. Clicar no ícone de lápis → input inline aparece com o título atual
4. Digitar novo título + pressionar Enter → título atualizado, input fecha
5. Digitar novo título + pressionar Escape → título revertido, input fecha
6. Deixar título vazio + blur → título revertido, input fecha
7. Clicar "Confirmar" → `onConfirm` chamado com steps no estado atual
8. Clicar "Ignorar" → `onDismiss` chamado

**Mock necessário:** nenhum (componente puro)

**Implementação:**
- Estado local: `localSteps: PlanningStep[]` (cópia dos props)
- Estado local: `editingId: string | null`
- Estado local: `editingTitle: string`
- `Pencil` e `Check` de `lucide-react`
- Checkbox HTML nativo com `checked={step.enabled}` + `onChange` toggle `enabled`
- Inline edit: `<input>` mostrado quando `editingId === step.id`
- `onKeyDown`: `Enter` → salva, `Escape` → reverte
- `onBlur` → salva (ou reverte se vazio)

**Done when:**
- `PlanningCard.test.tsx` com 8 testes
- `npx vitest run src/components/chat/PlanningCard.test.tsx` → 8/8 ✅
- `npx tsc --noEmit` sem erros

**Gate:** `npx vitest run src/components/chat/PlanningCard.test.tsx` — 8 passed

---

## T7 — `PlanningCard.css`

**Status:** ⬜ Pending

**What:** Criar estilos para o `PlanningCard` seguindo o design system existente.

**Where:** `frontend/src/components/chat/PlanningCard.css`

**Depends on:** T6

**Refs spec:** PC-027

**Regras a adicionar:**
```css
.planning-card { /* container do card, padrão visual dos outros cards */ }
.planning-card-title { /* heading do card */ }
.planning-steps { /* lista de steps */ }
.planning-step { /* item individual: flex row, gap */ }
.planning-step.disabled { /* step desmarcado: opacity 0.5, text-decoration line-through */ }
.planning-step-checkbox { /* checkbox */ }
.planning-step-title { /* título do step */ }
.planning-step-edit-input { /* input inline de edição */ }
.planning-step-edit-btn { /* botão lápis */ }
.planning-card-actions { /* container dos botões Confirmar/Ignorar */ }
.planning-card-confirm-btn { /* botão primário */ }
.planning-card-dismiss-btn { /* botão secundário/ghost */ }
```

**Done when:**
- CSS criado e importado em `PlanningCard.tsx`
- Componente visualmente consistente com o restante do chat (verificação visual)

**Gate:** `npx tsc --noEmit` — 0 erros + inspeção visual

---

## T8 — Extensão de `ChatMessage.tsx`

**Status:** ⬜ Pending

**What:** Adicionar prop `planningProposal` e callbacks `onPlanConfirm`/`onPlanDismiss`
em `ChatMessageProps`. Renderizar `PlanningCard` quando prop presente.

**Where:** `frontend/src/components/chat/ChatMessage.tsx`

**Depends on:** T6, T7

**Refs spec:** PC-028, PC-029, PC-030

**Mudanças em `ChatMessageProps`:**
```typescript
planningProposal?: PlanningProposal;
onPlanConfirm?: (steps: PlanningStep[]) => void;
onPlanDismiss?: () => void;
```

**No JSX (assistente, antes do `ThinkingPanel`):**
```tsx
{planningProposal && (
  <PlanningCard
    steps={planningProposal.steps}
    onConfirm={onPlanConfirm ?? (() => {})}
    onDismiss={onPlanDismiss ?? (() => {})}
  />
)}
```

**Done when:**
- `ChatMessage.tsx` aceita e renderiza `planningProposal`
- Sem risco de regressão: props são opcionais com `?`
- `npx tsc --noEmit` sem erros

**Gate:** `npx tsc --noEmit` — 0 erros

---

## T9 — Intercepção pré-flight em `ChatWindow.tsx`

**Status:** ⬜ Pending

**What:** Adicionar estado `pendingPlan`, chamar `classifyIntent` antes do stream,
passar callbacks para `ChatMessage`, implementar `onPlanConfirm` e `onPlanDismiss`.

**Where:** `frontend/src/components/chat/ChatWindow.tsx`

**Depends on:** T5, T8

**Refs spec:** PC-031 a PC-036

**Mudanças:**
```typescript
// Estado novo
const [pendingPlan, setPendingPlan] = useState<PlanningProposal | null>(null);
const [pendingPlanMessageId, setPendingPlanMessageId] = useState<string | null>(null);
```

**Em `handleSendMessage` (após adicionar mensagem do usuário, antes de stream):**
```typescript
// 1. Desabilitar input / mostrar loading
// 2. const proposal = await classifyIntent(messageText, locale).catch(() => null);
// 3. if (proposal) { setPendingPlan(proposal); setPendingPlanMessageId(assistantMsgId); return; }
// 4. else: chamar streamAgUiChatReply normalmente
```

**`onPlanConfirm(confirmedSteps)`:**
```typescript
const enabledSteps = confirmedSteps.filter(s => s.enabled);
const planningContext = JSON.stringify(enabledSteps.map(s => ({ title: s.title, description: s.description })));
setPendingPlan(null);
setPendingPlanMessageId(null);
// streamAgUiChatReply com planningContext no payload
```

**`onPlanDismiss()`:**
```typescript
setPendingPlan(null);
setPendingPlanMessageId(null);
// streamAgUiChatReply sem planningContext
```

**No render da lista de mensagens:**
```tsx
// Ao mapear mensagens para ChatMessage, passar planningProposal e callbacks
// quando msg.id === pendingPlanMessageId
planningProposal={msg.id === pendingPlanMessageId ? pendingPlan : undefined}
onPlanConfirm={msg.id === pendingPlanMessageId ? onPlanConfirm : undefined}
onPlanDismiss={msg.id === pendingPlanMessageId ? onPlanDismiss : undefined}
```

**Done when:**
- `classifyIntent` chamado antes de `streamAgUiChatReply` em `handleSendMessage`
- Confirmar plan → stream com `planningContext`
- Ignorar → stream sem `planningContext`
- Fluxo atual (non-planning) inalterado
- `npx tsc --noEmit` sem erros

**Gate:** `npx tsc --noEmit` — 0 erros + teste manual no browser

---

## Cobertura de Requisitos

| Req | Task | Status |
|-----|------|--------|
| PC-001 a PC-004 | T1 | ⬜ |
| PC-005 a PC-011 | T2 | ⬜ |
| PC-012, PC-013 | T3 | ⬜ |
| PC-014 | T4 | ⬜ |
| PC-015, PC-016 | T5 | ⬜ |
| PC-017 a PC-026 | T6 | ⬜ |
| PC-027 | T7 | ⬜ |
| PC-028 a PC-030 | T8 | ⬜ |
| PC-031 a PC-036 | T9 | ⬜ |

---

## Gates de Qualidade

| Gate | Comando | Task |
|------|---------|------|
| Contratos Python | `python -c "from chat.contracts import PlanningStep, ClassifyIntentRequest, ClassifyIntentResponse; print('OK')"` | T1 |
| Testes classifier | `pytest agents/chat/test_intent_classifier.py -v` | T2 |
| Endpoint registrado | `python -c "from app import app; assert '/chat/classify-intent' in [r.path for r in app.routes]"` | T3 |
| Testes classifyIntent | `npx vitest run src/services/__tests__/classifyIntent.test.ts` | T5 |
| Testes PlanningCard | `npx vitest run src/components/chat/PlanningCard.test.tsx` | T6 |
| TypeScript compile | `npx tsc --noEmit` | T8, T9 |
| Regressão frontend | `npx vitest run` | Pós T9 |
| Regressão Python | `pytest agents/` | Pós T4 |
