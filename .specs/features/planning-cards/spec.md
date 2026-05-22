# Feature: Planning Cards — Interação pré-geração para pedidos com etapas

**ID:** planning-cards  
**Status:** Specified  
**Branch:** feat/planning-cards (a criar a partir de main)  
**Design doc:** `~/.gstack/projects/joaopaulodaree-TCC/joaopaulodare-main-design-20260522-122401.md`

---

## Problema

Quando o usuário pede um plano ou lista de etapas, a IA gera a resposta completa de
uma vez. Não há chance de ajustar — remover, editar ou reordenar etapas antes que a
resposta final chegue.

## Solução

Antes de iniciar o stream principal, o backend classifica a intenção do usuário via
`POST /chat/classify-intent`. Se for planejamento, o frontend exibe cards interativos
com as etapas propostas. O usuário confirma (com possíveis edições) e só então o
stream roda com o plano aprovado injetado como contexto.

---

## Escopo

**Triggers (ativa o fluxo de planning cards):**
- Usuário pede explicitamente plano, etapas, passos, roteiro, checklist de tarefas

**Não-triggers (fluxo atual inalterado):**
- Geração de gráficos (`generate_plot`, `analyze_plot`, `analyze_stock_chart`)
- Geração de dashboards
- Análise de planilhas ou imagens
- Perguntas conversacionais, buscas web

---

## Requisitos

### Backend — Contratos

**PC-001** — `PlanningStep` em `agents/chat/contracts.py`:
```python
class PlanningStep(AliasedModel):
    id: str        # uuid4 gerado pelo backend
    title: str
    description: str
    enabled: bool = True
```

**PC-002** — `ClassifyIntentRequest` em `agents/chat/contracts.py`:
```python
class ClassifyIntentRequest(AliasedModel):
    message: str
    locale: str = "pt-BR"
    # ai_provider e ai_config omitidos — modelo fixo: gpt-4o-mini
```

**PC-003** — `ClassifyIntentResponse` em `agents/chat/contracts.py`:
```python
class ClassifyIntentResponse(AliasedModel):
    is_planning: bool = Field(alias="isPlanning")
    steps: list[PlanningStep] = Field(default_factory=list)
```

**PC-004** — `ChatContext` recebe campo adicional:
```python
planning_context: str | None = Field(default=None, alias="planningContext")
```

### Backend — `intent_classifier.py`

**PC-005** — Arquivo novo: `agents/chat/intent_classifier.py`

**PC-006** — Constantes no topo do arquivo:
```python
_MAX_PLANNING_STEPS = 8
_CLASSIFY_TIMEOUT_SECS = 5.0
_CLASSIFY_MODEL = "gpt-4o-mini"
```

**PC-007** — Função principal:
```python
async def classify_planning_intent(
    message: str, locale: str, client: AsyncOpenAI
) -> ClassifyIntentResponse
```

**PC-008** — O prompt de classificação deve ser enviado no idioma correspondente ao `locale`
(`pt-BR` → prompt em português; `en` → prompt em inglês).

**PC-009** — Em caso de timeout (> 5s), erro de API ou resposta malformada do LLM:
retorna `ClassifyIntentResponse(is_planning=False, steps=[])` (graceful degradation).

**PC-010** — Se o LLM retornar `is_planning=True` mas `steps` vazia ou `len(steps) > 8`:
retorna `ClassifyIntentResponse(is_planning=False, steps=[])`.

**PC-011** — IDs dos steps gerados com `uuid.uuid4()` no classifier (não pelo LLM).

### Backend — Endpoint

**PC-012** — Novo endpoint em `agents/app.py`:
```python
@app.post("/chat/classify-intent")
async def classify_intent_endpoint(request: ClassifyIntentRequest) -> ClassifyIntentResponse
```

**PC-013** — Autenticação: segue o mesmo padrão dos outros endpoints do `app.py`.

### Backend — Injeção do plano aprovado

**PC-014** — Em `agents/chat/agent.py`, função `_build_model_messages()`, se
`request.context.planning_context` não for `None`, injeta antes do primeiro user message:
```python
{"role": "system", "content": f"O usuário aprovou o seguinte plano para esta tarefa: {planning_context}. Gere a resposta com base exatamente nessas etapas, na ordem aprovada."}
```

---

### Frontend — Tipos e serviço

**PC-015** — Novos tipos em `frontend/src/services/chat.service.ts`:
```typescript
export type PlanningStep = {
  id: string;
  title: string;
  description: string;
  enabled: boolean;
};

export type PlanningProposal = {
  isPlanning: true;
  steps: PlanningStep[];
};
```

**PC-016** — Nova função em `chat.service.ts`:
```typescript
export async function classifyIntent(
  message: string,
  locale: string,
  options?: RequestInit
): Promise<PlanningProposal | null>
// Retorna null em caso de erro de rede ou resposta isPlanning=false
```

### Frontend — `PlanningCard` component

**PC-017** — Novo arquivo: `frontend/src/components/chat/PlanningCard.tsx`

**PC-018** — Props:
```typescript
interface PlanningCardProps {
  steps: PlanningStep[];
  onConfirm: (confirmedSteps: PlanningStep[]) => void;
  onDismiss: () => void;
}
```

**PC-019** — Cada step renderiza: checkbox (enabled/disabled), title, ícone `<Pencil>` da lucide-react.

**PC-020** — Desmarcar um step: `enabled` → `false`, step renderiza visualmente riscado/desabilitado.

**PC-021** — Clicar no ícone de lápis abre edição inline do `title` (input de texto na mesma linha).

**PC-022** — Inline edit — salva com: `Enter`, `blur` (foco perdido).

**PC-023** — Inline edit — cancela com: `Escape` (reverte para o valor anterior).

**PC-024** — Inline edit — título vazio ao salvar/blur: reverte para o valor anterior sem salvar.

**PC-025** — Botão "Confirmar plano" chama `onConfirm(steps)` passando o estado atual dos steps
(com as edições e checks do usuário).

**PC-026** — Botão "Ignorar" chama `onDismiss()`.

**PC-027** — Estilo em `frontend/src/components/chat/PlanningCard.css`.

### Frontend — `ChatMessage.tsx`

**PC-028** — Novo prop opcional `planningProposal?: PlanningProposal` em `ChatMessageProps`.

**PC-029** — Quando `planningProposal` está presente, renderiza `<PlanningCard>` antes do
markdown content, seguindo o padrão de `weather`, `plotImage`, etc.

**PC-030** — Os callbacks `onConfirm` e `onDismiss` são passados do `ChatWindow` via props
adicionais `onPlanConfirm?` e `onPlanDismiss?`.

### Frontend — `ChatWindow.tsx`

**PC-031** — Estado local novo: `pendingPlan: PlanningProposal | null` (inicialmente `null`).

**PC-032** — Estado local novo: `pendingPlanMessageId: string | null` — identifica qual
mensagem assistente exibe o PlanningCard.

**PC-033** — Em `handleSendMessage`, após salvar a mensagem do usuário e antes de chamar
`streamAgUiChatReply`:
1. Desabilitar input + mostrar loading indicator
2. Chamar `classifyIntent(messageText, locale)`
3. Em caso de erro: log + tratar como `null` (graceful degradation, prosseguir sem planning)
4. Se resultado não-nulo: setar `pendingPlan` e `pendingPlanMessageId` com a mensagem assistente vazia criada
5. Se `null`: chamar `streamAgUiChatReply` diretamente (fluxo atual)

**PC-034** — `onPlanConfirm(confirmedSteps)`:
1. Limpar `pendingPlan` / `pendingPlanMessageId`
2. Serializar os steps habilitados para JSON string como `planningContext`
3. Chamar `streamAgUiChatReply` com `planningContext` no payload

**PC-035** — `onPlanDismiss()`:
1. Limpar `pendingPlan` / `pendingPlanMessageId`
2. Chamar `streamAgUiChatReply` sem `planningContext` (fluxo normal)

**PC-036** — A mensagem assistente que exibe o `PlanningCard` é substituída pela resposta
final quando `streamAgUiChatReply` começa a receber conteúdo.

---

## Limitações Conhecidas (v1)

- Estado da PlanningCard é efêmero: reload da página antes de confirmar perde a proposta.
- i18n: labels apenas em `pt-BR` no v1 (`planningCard.confirmPlan`, `planningCard.dismiss`,
  `planningCard.editStep`, `planningCard.stepDisabled`).
- Classificação depende de `gpt-4o-mini` — providers locais (Ollama) sem internet
  retornam `isPlanning=false` por graceful degradation.

---

## Out of Scope (v1)

- Reordenar steps via drag-and-drop
- Edição da `description` do step (apenas `title` é editável inline)
- Persistência da proposta no banco
- Internacionalização completa (`en`)
- Suporte a providers locais na classificação

---

## Success Criteria

| ID | Critério | Testável por |
|----|----------|--------------|
| SC-01 | `classify_planning_intent("Me dê um plano para aprender Python")` → `isPlanning=True`, `1 ≤ len(steps) ≤ 8` | Teste unitário |
| SC-02 | `classify_planning_intent("Gere um gráfico de barras")` → `isPlanning=False` | Teste unitário |
| SC-03 | `classify_planning_intent(...)` com timeout → `isPlanning=False` (graceful degradation) | Teste unitário (mock AsyncOpenAI) |
| SC-04 | `classify_planning_intent(...)` com steps vazia → `isPlanning=False` | Teste unitário |
| SC-05 | `classify_planning_intent(...)` com steps > 8 → `isPlanning=False` | Teste unitário |
| SC-06 | Endpoint `POST /chat/classify-intent` aceita `{"message":"...", "locale":"pt-BR"}` e retorna JSON válido | Teste de integração (optional) |
| SC-07 | `PlanningCard` renderiza lista de steps com checkbox e ícone de lápis | Teste unitário (Vitest) |
| SC-08 | Desmarcar step → step fica visualmente desabilitado | Teste unitário |
| SC-09 | Clicar lápis → input inline aparece com o título atual | Teste unitário |
| SC-10 | Editar título + Enter → título atualizado, input fecha | Teste unitário |
| SC-11 | Editar título + Escape → título revertido, input fecha | Teste unitário |
| SC-12 | Título vazio + blur → título revertido, input fecha | Teste unitário |
| SC-13 | Confirmar → `onConfirm` chamado com estado atual dos steps | Teste unitário |
| SC-14 | Ignorar → `onDismiss` chamado | Teste unitário |
| SC-15 | `classifyIntent()` service retorna `null` em erro de rede | Teste unitário (mock fetch) |
| SC-16 | Fluxo de geração de gráfico não chama `classifyIntent` | Inspeção de código / teste integração |
| SC-17 | Após confirmar → stream roda com `planningContext` no payload | Inspeção de código / teste manual |
| SC-18 | `npx tsc --noEmit` sem erros | Gate obrigatório |
| SC-19 | Testes Python: `pytest agents/chat/test_intent_classifier.py` passam | Gate obrigatório |
| SC-20 | Testes frontend: `npx vitest run src/components/chat/PlanningCard.test.tsx` passam | Gate obrigatório |

---

## Arquivos Afetados

| Arquivo | Tipo de mudança |
|---------|----------------|
| `agents/chat/contracts.py` | **Modificado** — `PlanningStep`, `ClassifyIntentRequest`, `ClassifyIntentResponse`, `ChatContext.planning_context` |
| `agents/chat/intent_classifier.py` | **Novo** — classificador de intenção |
| `agents/chat/test_intent_classifier.py` | **Novo** — testes TDD (pytest) |
| `agents/app.py` | **Modificado** — endpoint `POST /chat/classify-intent` |
| `agents/chat/agent.py` | **Modificado** — injeção de `planning_context` em `_build_model_messages()` |
| `frontend/src/services/chat.service.ts` | **Modificado** — `PlanningStep`, `PlanningProposal`, `classifyIntent()` |
| `frontend/src/components/chat/PlanningCard.tsx` | **Novo** — componente interativo |
| `frontend/src/components/chat/PlanningCard.test.tsx` | **Novo** — testes TDD (Vitest) |
| `frontend/src/components/chat/PlanningCard.css` | **Novo** — estilos |
| `frontend/src/components/chat/ChatMessage.tsx` | **Modificado** — prop `planningProposal` + callbacks |
| `frontend/src/components/chat/ChatWindow.tsx` | **Modificado** — pré-flight classify + estado + handlers |
