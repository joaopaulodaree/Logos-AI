# Guia de Uso do Claude Code — TCC

Este documento registra como utilizei o Claude Code para planejar uma feature do meu TCC, mostrando o fluxo completo de trabalho com as skills `/grill-with-docs` e `/tlc-spec-driven`.

---

## Contexto do problema

O agente de geração de gráficos do projeto (`agents/plot/`) não conseguia gerar gráficos com múltiplas séries. Ao pedir "gere um gráfico de linha comparando o PIB do Brasil com o dos Estados Unidos", o agente gerava apenas uma linha — ignorava a segunda série silenciosamente.

---

## Etapa 1 — Criar a branch de trabalho

**Meu prompt:**
> "vamos fazer um fix no agente que gera os plots... Antes de começarmos, crie outra branch para esse fix. Faça checkout na main primeiro antes de criar a branch."

**O que o Claude pensou:**
O repositório tem worktrees configurados — a branch `main` já estava em uso em `.worktrees/main`, então não era possível fazer `git checkout main` diretamente. A solução foi buscar a main remotamente com `git fetch origin main` e criar a branch nova apontando para ela:

```bash
git fetch origin main
git checkout -b fix/plot-multi-series origin/main
```

**Resultado:** Branch `fix/plot-multi-series` criada limpa a partir da main, sem stack de branches.

---

## Etapa 2 — Exploração do codebase antes de perguntar

**O que o Claude fez (antes de perguntar qualquer coisa):**
Antes de iniciar o interrogatório, o Claude explorou o codebase usando um subagente especializado em exploração. O objetivo era não fazer perguntas que o código já respondesse.

O que foi encontrado:
- `agents/plot/planner.py` — lógica de planejamento: detecta tipo de gráfico e seleciona colunas
- `agents/plot/renderer.py` — renderização via matplotlib
- `agents/plot/contracts.py` — modelos Pydantic com o campo `series: list[str] | None` **já existente mas nunca usado**

**Diagnóstico encontrado no código:**
1. `_select_columns()` sempre retorna um único `y` via `_first()` — nunca seleciona múltiplas séries
2. `plan_plot()` hardcodeia `series = [y]` — sempre uma lista com um elemento
3. `_draw_plot()` no renderer ignora completamente `spec.series` — só lê `spec.y`

Com esse diagnóstico em mãos, o Claude iniciou o interrogatório com perguntas precisas e fundamentadas no código real.

---

## Etapa 3 — Interrogatório com `/grill-with-docs`

A skill `/grill-with-docs` serve para interrogar o usuário sobre decisões de design de forma estruturada, uma pergunta por vez, evitando ambiguidades que causariam retrabalho na implementação.

### Pergunta 1 — Escopo de tipos de gráfico
**Pergunta:** O fix de multi-séries se aplica apenas a gráficos de linha, ou todos os tipos devem suportar?

**Resposta:** Todos devem suportar múltiplas séries.

**Por que essa pergunta foi importante:** Sem clareza aqui, a implementação poderia focar só em `line` e precisar ser reaberta para `bar`, `scatter` e `histogram` depois.

---

### Pergunta 2 — Pie e Donut com múltiplas séries
**Pergunta:** Pie e donut são incompatíveis conceitualmente com multi-séries. Deve renderizar só a primeira, dar erro, ou converter para bar?

**Resposta:** Erro explícito `UNSUPPORTED_DATA`.

**Por que essa pergunta foi importante:** A decisão afeta o planner (precisa detectar o caso antes de chegar ao renderer) e o tipo de erro retornado ao usuário.

---

### Pergunta 3 — Estilo de bar chart com múltiplas séries
**Pergunta:** Grouped (lado a lado) ou stacked (empilhado)?

**Resposta:** Grouped.

**Por que essa pergunta foi importante:** São implementações completamente diferentes em matplotlib. Decidir antes evita retrabalho no renderer.

---

### Pergunta 4 — Como o planner seleciona as séries
**Pergunta:** Usa colunas explicitamente mencionadas no prompt, todas as colunas numéricas, ou delega ao LLM?

**Resposta:** Mencionar explícito primeiro, com fallback para todas as numéricas.

**Por que essa pergunta foi importante:** Define a estratégia principal do planner e também levantou um problema técnico: `_mentioned_columns()` exigia match exato do nome da coluna normalizado — "brasil" não casaria com "Brasil (PIB trilhões USD)". Isso precisava ser corrigido como parte do fix.

---

### Pergunta 5 — Nova regra de ambiguidade
**Pergunta:** Com multi-séries, múltiplas colunas numéricas deixam de ser ambiguidade. A ambiguidade real é ter múltiplos candidatos ao eixo X. Concorda?

**Resposta:** Sim, concordo.

**Por que essa pergunta foi importante:** A função `_is_ambiguous()` bloqueava plots com mais de uma coluna numérica sem LLM configurado. Mudar a regra é necessário para o fix funcionar no modo determinístico.

---

### Pergunta 6 — Histograma com múltiplas séries
**Pergunta:** Sobreposição semi-transparente (alpha=0.6) ou lado a lado?

**Resposta:** Sobreposição semi-transparente.

---

## Etapa 4 — Geração de spec, design e tasks com `/tlc-spec-driven`

A skill `/tlc-spec-driven` é um framework de desenvolvimento orientado a spec. Ela estrutura o trabalho em 4 fases: **Specify → Design → Tasks → Execute**. A profundidade de cada fase depende da complexidade do problema.

Este fix foi classificado como **Large** (afeta múltiplos componentes com decisões de design por tipo de gráfico).

### 4.1 — Spec (`spec.md`)

**O que o Claude fez:** Com as respostas do interrogatório, criou o arquivo `.specs/features/fix-plot-multi-series/spec.md` com 10 requisitos rastreáveis (R-01 a R-10).

**Arquivo criado:** `.specs/features/fix-plot-multi-series/spec.md`

**Estrutura dos requisitos:**
- R-01 a R-04: comportamento do renderer por tipo (line, bar, scatter, histogram)
- R-05: erro para pie/donut
- R-06 a R-09: mudanças no planner (seleção de séries, match parcial, ambiguidade, compatibilidade)
- R-10: cobertura de testes

---

### 4.2 — Design (`design.md`)

**O que o Claude fez:** Traduziu os requisitos em mudanças concretas de código — funções novas, funções modificadas, pseudocódigo das implementações por tipo de gráfico.

**Arquivo criado:** `.specs/features/fix-plot-multi-series/design.md`

**Principais decisões de design:**
- `_mentioned_columns()` usa tokens de ≥ 4 caracteres para match parcial
- `_is_ambiguous()` checa apenas dimensões (data/categórica), não numéricas
- Nova função `_select_series()` retorna lista de colunas Y
- `spec.y` continua apontando para `series[0]` — compatibilidade com testes e modo LLM
- Renderer: caminho single-series inalterado quando `len(series) == 1`

---

### 4.3 — Tasks (`tasks.md`)

**O que o Claude fez:** Quebrou o trabalho em 8 tarefas atômicas com dependências explícitas.

**Arquivo criado:** `.specs/features/fix-plot-multi-series/tasks.md`

**Ordem de execução:**
```
T1 (match parcial) → T2 (ambiguidade) → T3 (select_series + plan_plot)
T4 (line) ┐
T5 (bar)  ├─ paralelos (renderer, independentes entre si)
T6 (scatter) ┤
T7 (histogram) ┘
T8 (gate final: todos os testes)
```

Cada tarefa tem:
- O que fazer, onde fazer
- Critério de conclusão (Done when)
- Comando de gate para verificar

---

## Etapa 5 — Execução com `/superpowers:subagent-driven-development`

**Meu prompt:**
> "sim pode executar"

**O que o Claude fez:**
Invocou a skill `superpowers:subagent-driven-development`, que define um processo de execução por subagentes com revisão em duas etapas após cada tarefa: primeiro conformidade com spec, depois qualidade de código.

Para cada tarefa, o fluxo foi:

```
Despachar subagente implementador
  → Subagente escreve testes (TDD), implementa, commita, auto-revisa
  → Despachar subagente revisor de spec (lê o código real, não confia no relatório)
  → Se aprovado: despachar revisor de qualidade
  → Se "Approved with minor fixes": despachar implementador de correções
  → Marcar tarefa como concluída
```

### Por que subagentes?

Cada subagente começa com contexto limpo e focado — recebe exatamente o texto da tarefa, os arquivos relevantes, e as convenções do projeto. Isso evita que o contexto acumulado de decisões anteriores polua a implementação de cada tarefa.

### Exemplos de problemas capturados pela revisão

**T1 (match parcial):** O revisor de qualidade identificou que o threshold `4` era uma constante mágica sem nome. Corrigido para `_MIN_TOKEN_LENGTH = 4` com comentário explicativo.

**T2 (ambiguidade):** O revisor identificou que `numeric_columns` era um parâmetro morto na assinatura de `_is_ambiguous()` — a nova lógica não usa mais esse parâmetro. Foi removido da assinatura e do call site.

**T4-T7 (renderer):** O revisor identificou que o path multi-série do `bar` e `scatter` pulava a validação `_numeric_column()` que o path single-série usava. Colunas não-numéricas gerariam erros genéricos do pandas em vez de mensagens claras. Corrigido.

### Commits gerados

```
9b5ae14 feat(plot): improve _mentioned_columns() with partial token matching
4ca6665 refactor(plot/planner): extract _MIN_TOKEN_LENGTH constant and add tradeoff test
22bd240 feat(plot): update _is_ambiguous() to use dimension-only criterion
6697404 refactor(plot/planner): remove unused numeric_columns param from _is_ambiguous
8f005b1 feat(plot): add _select_series() and multi-series support to plan_plot()
883f07e feat(plot/renderer): add multi-series support for line, bar, scatter, histogram
77f4bfe fix(plot/renderer): add column validation in multi-series bar/scatter, fix histogram xlabel
```

### Gate final: 192/192 testes passando

---

## Resumo dos arquivos criados nesta sessão

| Arquivo | Tipo | Descrição |
|---------|------|-----------|
| `.specs/features/fix-plot-multi-series/spec.md` | Spec | 10 requisitos rastreáveis do fix |
| `.specs/features/fix-plot-multi-series/design.md` | Design | Mudanças detalhadas por arquivo e função |
| `.specs/features/fix-plot-multi-series/tasks.md` | Tasks | 8 tarefas atômicas com dependências e gates |
| `agents/plot/planner.py` | Modificado | `_mentioned_columns`, `_is_ambiguous`, `_select_series`, `plan_plot` |
| `agents/plot/renderer.py` | Modificado | Todos os 4 tipos de gráfico com suporte a multi-séries |
| `agents/plot/tests/test_planner.py` | Modificado | +17 novos testes (TDD) |
| `agents/plot/tests/test_renderer.py` | Modificado | +22 novos testes (TDD) |
| `GuiaClaude.md` | Documentação | Este arquivo |

---

## Por que esse fluxo funciona

O fluxo **Grill → Spec → Design → Tasks** evita o principal problema de implementações assistidas por IA: começar a codar antes de entender o problema completamente.

- **`/grill-with-docs`** força clareza nas decisões de design antes de qualquer linha de código. Cada pergunta resolve uma ramificação da árvore de decisões.
- **`/tlc-spec-driven`** transforma as decisões em documentos rastreáveis. A spec vira contrato, o design vira mapa, as tasks viram checklist verificável.
- O Claude explorou o codebase antes de perguntar, então as perguntas foram sobre decisões reais — não sobre como o código funciona (isso já estava respondido).
