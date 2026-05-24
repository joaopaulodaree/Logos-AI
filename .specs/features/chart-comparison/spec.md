# Spec: Chart Comparison — plot_analysis multi-target

**Feature ID:** chart-comparison  
**Status:** Ready for implementation  
**Complexity:** Medium  
**Branch:** feat/chart-comparison  
**Last Updated:** 2026-05-23  
**Design:** `~/.gstack/projects/joaopaulodaree-TCC/joaopaulodare-main-design-20260523-102450.md`  
**Decision:** AD-037 (a registrar no STATE.md)

---

## Summary

Estender o agente `plot_analysis` para aceitar múltiplas imagens de gráficos por chamada.
Quando N > 1 imagem é enviada, o agente usa modo comparação — envia todas as imagens
num único prompt de visão e retorna análise comparativa estruturada.

O `PlotAnalysisOutput` não muda de schema. `chart_type = "comparison"` é tratado como
um valor válido do campo existente. Zero mudanças no frontend.

---

## Motivation

O agente `plot_analysis` (AD-032) aceita apenas 1 imagem por chamada. Quando o usuário
envia 2 gráficos pedindo comparação, o sistema usa apenas o primeiro e ignora o segundo.
LLMs de visão (OpenAI, Claude, Gemini) já suportam múltiplas `image_url` no mesmo prompt —
o bloqueio estava apenas nos contratos Python.

---

## Requirements

### Contratos

**CC-01** — `PlotAnalysisInput` deve trocar `target: PlotAnalysisTarget` por
`targets: list[PlotAnalysisTarget]` com validação `min_length=1`.

**CC-02** — `PlotAnalysisOutput` não muda. `chart_type: str | None` aceita `"comparison"`
como valor válido sem quebrar frontend ou testes existentes.

**CC-03** — `PlotAnalysisRunRequest.input` usa o `PlotAnalysisInput` atualizado (via CC-01).

### Service

**CC-04** — `run_plot_analysis_agent` deve ter nova assinatura:
```python
async def run_plot_analysis_agent(
    user_question: str,
    targets: list[PlotAnalysisTarget],
    preferred_provider: str | None = None,
    override: UserAiConfigOverride | None = None,
) -> PlotAnalysisOutput
```
A assinatura anterior (`target: PlotAnalysisTarget`) é removida — não há callers externos
além de `app.py` e `coordinator/agent.py`, ambos atualizados nesta feature.

**CC-05** — Quando `len(targets) == 1`: comportamento idêntico ao atual (backward compat).
Prompt de sistema single-chart inalterado.

**CC-06** — Quando `len(targets) > 1`: envia todas as imagens como `image_url` parts
no mesmo `messages` array. Usa prompt de sistema de comparação:
```
chartType: "comparison", title: null, axes: null,
summary: 3-5 frases descrevendo diferenças e similaridades,
insights: até 7 observações comparativas,
dataPoints: [],
confidence: baseado na clareza das imagens
```

**CC-07** — `_supports_vision` é aplicado ao provider antes de qualquer chamada
(mesmo comportamento de CC-05 e CC-06).

**CC-08** — Fallback sem LLM: retorna `PlotAnalysisOutput(success=False, ...)` com
mensagem clara. Comportamento idêntico ao atual.

### Chat Agent

**CC-09** — Adicionar helper `_extract_all_images_from_messages(messages) -> list[dict]`
que retorna **todas** as imagens `data:...;base64,...` presentes nas mensagens (não só
a primeira).

**CC-10** — Em `_build_coordinator_request`, quando `tool_name == "analyze_plot"`:
trocar o enriquecimento de `base64Content` singular por `images: list[{base64Content,
mimeType, originalName}]`.

### Coordinator

**CC-11** — Em `_get_tool_user_prompt` para `analyze_plot`: incluir contagem de
image attachments no contexto para que o LLM possa formular a `user_question` corretamente.

**CC-12** — No branch `analyze_plot` de `run_coordinator`:
1. Ler `tool_input.get("images") or []`
2. Fallback: se `images` vazio, tentar `tool_input.get("base64Content")` (backward compat)
3. Construir `targets: list[PlotAnalysisTarget]` a partir de `images`
4. Se `targets` vazio: retornar erro `"Nenhuma imagem de gráfico encontrada."`
5. Chamar `run_plot_analysis_agent(user_q, targets=targets, ...)`

### App (FastAPI endpoint)

**CC-13** — Em `app.py`, atualizar a chamada a `run_plot_analysis_agent`:
```python
# antes
output = await run_plot_analysis_agent(
    request.input.user_question,
    request.input.target,
    ...
)
# depois
output = await run_plot_analysis_agent(
    request.input.user_question,
    request.input.targets,
    ...
)
```

### Testes

**CC-14** — Novos testes em `agents/plot_analysis/tests/test_plot_analysis.py`:
- `test_comparison_two_charts_calls_llm_with_two_images`: verifica que `messages`
  contém 2 entradas `image_url` no conteúdo do usuário
- `test_comparison_mode_returns_comparison_chart_type`: verifica `chart_type == "comparison"`
- `test_single_chart_backward_compat`: chamada com 1 target — comportamento idêntico ao atual
- `test_comparison_three_charts`: 3 imagens → modo comparação com 3 `image_url` parts
- `test_fallback_no_provider_multi_target`: sem LLM, retorna `success=False`

**CC-15** — Novos testes em `agents/coordinator/tests/test_agent.py`:
- `test_analyze_plot_multi_image_passes_all_targets`: coordinator com 2 imagens em `tool_input.images` chama `run_plot_analysis_agent` com `targets` de length 2

**CC-16** — Todos os testes existentes do `plot_analysis` continuam passando (backward compat).

**CC-17** — `python -m pytest agents/ -v` passa 100% após as mudanças.

---

## Out of Scope

- Análise individual por imagem ("analise cada um separadamente") — escopo futuro
- Busca por gráficos similares via embeddings/vector search — escopo separado
- Mudanças no frontend (PlotImageCard, ChatMessage) — schema de output não muda
- Mudanças no `stock_chart_analysis` — agente separado, não afetado

---

## Architecture Notes

### Arquivos modificados

| Arquivo | Tipo | Mudança |
|---|---|---|
| `agents/plot_analysis/contracts.py` | Contrato | `target` → `targets: list[PlotAnalysisTarget]` |
| `agents/plot_analysis/service.py` | Lógica | Prompt comparação + multi-image messages |
| `agents/app.py` | Endpoint | Atualizar chamada `run_plot_analysis_agent` |
| `agents/coordinator/agent.py` | Roteador | Ler `images` list + construir targets |
| `agents/chat/agent.py` | Chat agent | Extrair todas imagens → `images` list |

### Fluxo multi-imagem

```
Usuário envia 2 imagens + "compare esses gráficos"
  ↓
chat/agent.py: _extract_all_images_from_messages() → [{b64, mime, name}, {b64, mime, name}]
  ↓
_build_coordinator_request: parsed_args["images"] = [{...}, {...}]
  ↓
coordinator/agent.py: tool_input["images"] → targets = [PlotAnalysisTarget, PlotAnalysisTarget]
  ↓
service.py: len(targets) > 1 → _build_system_prompt("comparison") + 2 image_url parts
  ↓
LLM: retorna JSON com chartType="comparison", summary="Gráfico A mostra..., Gráfico B..."
  ↓
PlotAnalysisOutput: success=True, chart_type="comparison", insights=[...]
```

---

## Acceptance Criteria

- [ ] `PlotAnalysisInput` aceita `targets: list[PlotAnalysisTarget]` com min 1
- [ ] 1 imagem → comportamento idêntico ao atual (backward compat)
- [ ] 2+ imagens → `chart_type = "comparison"`, `summary` comparativo, `data_points = []`
- [ ] `_extract_all_images_from_messages` retorna todas as imagens, não só a primeira
- [ ] Coordinator constrói `targets` a partir de `tool_input["images"]`
- [ ] Todos os testes existentes continuam passando
- [ ] ≥ 6 testes novos (CC-14 + CC-15)
- [ ] `python -m pytest agents/ -v` passa 100%
