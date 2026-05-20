# Guia de Uso do Claude Code — TCC

Este documento registra como utilizei o Claude Code para planejar e implementar o fix de multi-séries no agente de geração de gráficos, mostrando o fluxo completo com as skills `/grill-with-docs`, `/tlc-spec-driven` e `/superpowers:subagent-driven-development`.

---

## Contexto do problema

O agente de geração de gráficos (`agents/plot/`) não conseguia gerar gráficos com múltiplas séries. Ao pedir "gere um gráfico de linha comparando o PIB do Brasil com o dos Estados Unidos", o agente gerava apenas uma linha — ignorava a segunda série silenciosamente.

---

## Etapa 1 — Criar a branch de trabalho

**Meu prompt:**
> "vamos fazer um fix no agente que gera os plots... Antes de começarmos, crie outra branch para esse fix. Faça checkout na main primeiro antes de criar a branch."

**O que o Claude pensou:**
O repositório tem worktrees configurados — a branch `main` já estava em uso em `.worktrees/main`, então não era possível fazer `git checkout main` diretamente. A solução foi buscar a main remotamente e criar a branch nova apontando para ela:

```bash
git fetch origin main
git checkout -b fix/plot-multi-series origin/main
```

**Resultado:** Branch `fix/plot-multi-series` criada limpa a partir da main, sem stack de branches.

---

## Etapa 2 — Exploração do codebase antes de perguntar

**O que o Claude fez (antes de perguntar qualquer coisa):**
Antes de iniciar o interrogatório, o Claude explorou o codebase usando um subagente especializado em exploração. O objetivo era não fazer perguntas que o código já respondesse.

**Diagnóstico encontrado no código:**
1. `_select_columns()` em `planner.py` sempre retorna um único `y` via `_first()` — nunca seleciona múltiplas séries
2. `plan_plot()` hardcodeia `series = [y]` — sempre uma lista com um elemento
3. `_draw_plot()` no `renderer.py` ignora completamente `spec.series` — só lê `spec.y`

Com esse diagnóstico em mãos, o Claude iniciou o interrogatório com perguntas precisas e fundamentadas no código real.

---

## Etapa 3 — Interrogatório com `/grill-with-docs`

A skill `/grill-with-docs` serve para interrogar o usuário sobre decisões de design de forma estruturada, uma pergunta por vez, evitando ambiguidades que causariam retrabalho na implementação.

### Pergunta 1 — Escopo de tipos de gráfico
**Pergunta:** O fix de multi-séries se aplica apenas a gráficos de linha, ou todos os tipos devem suportar?
**Resposta:** Todos devem suportar múltiplas séries.

**Por que essa pergunta foi importante:** Sem clareza aqui, a implementação poderia focar só em `line` e precisar ser reaberta para `bar`, `scatter` e `histogram` depois.

### Pergunta 2 — Pie e Donut com múltiplas séries
**Pergunta:** Pie e donut são incompatíveis conceitualmente com multi-séries. Deve renderizar só a primeira, dar erro, ou converter para bar?
**Resposta:** Erro explícito `UNSUPPORTED_DATA`.

### Pergunta 3 — Estilo de bar chart com múltiplas séries
**Pergunta:** Grouped (lado a lado) ou stacked (empilhado)?
**Resposta:** Grouped.

### Pergunta 4 — Como o planner seleciona as séries
**Pergunta:** Usa colunas explicitamente mencionadas no prompt, todas as colunas numéricas, ou delega ao LLM?
**Resposta:** Mencionar explícito primeiro, com fallback para todas as numéricas.

**Por que essa pergunta foi importante:** Revelou também que `_mentioned_columns()` exigia match exato — "brasil" não casaria com "Brasil (PIB trilhões USD)". Isso precisava ser corrigido como parte do fix.

### Pergunta 5 — Nova regra de ambiguidade
**Pergunta:** Com multi-séries, múltiplas colunas numéricas deixam de ser ambiguidade. A ambiguidade real é ter múltiplos candidatos ao eixo X. Concorda?
**Resposta:** Sim, concordo.

### Pergunta 6 — Histograma com múltiplas séries
**Pergunta:** Sobreposição semi-transparente (alpha=0.6) ou lado a lado?
**Resposta:** Sobreposição semi-transparente.

---

## Etapa 4 — Especificação com `/tlc-spec-driven`

A skill `/tlc-spec-driven` é um framework de desenvolvimento orientado a spec. Ela estrutura o trabalho em 4 fases: **Specify → Design → Tasks → Execute**. A profundidade de cada fase depende da complexidade do problema.

Este fix foi classificado como **Large** (afeta múltiplos componentes com decisões de design por tipo de gráfico).

### 4.1 — Spec
Com as respostas do interrogatório, o Claude criou `.specs/features/fix-plot-multi-series/spec.md` com 10 requisitos rastreáveis (R-01 a R-10).

### 4.2 — Design
Tradução dos requisitos em mudanças concretas: novas funções, pseudocódigo das implementações por tipo de gráfico.

Principais decisões de design:
- `_mentioned_columns()` usa tokens de ≥ 4 caracteres para match parcial
- `_is_ambiguous()` checa apenas dimensões (data/categórica), não numéricas
- Nova função `_select_series()` retorna lista de colunas Y
- `spec.y` continua sendo `series[0]` para compatibilidade com testes existentes

### 4.3 — Tasks
8 tarefas atômicas com dependências explícitas:

```
T1 (match parcial) → T2 (ambiguidade) → T3 (select_series + plan_plot)
T4 (line renderer)  ┐
T5 (bar renderer)   ├─ independentes entre si
T6 (scatter)        ┤
T7 (histogram)      ┘
T8 (gate final: todos os testes)
```

---

## Etapa 5 — Execução com `/superpowers:subagent-driven-development`

**Meu prompt:** "sim pode executar"

**O que o Claude fez:**
Para cada tarefa, o fluxo foi:

```
Despachar subagente implementador (escreve testes TDD, implementa, commita)
  → Despachar revisor de spec (lê o código real, não confia no relatório)
  → Se aprovado: despachar revisor de qualidade
  → Se "Approved with minor fixes": despachar implementador de correções
  → Marcar tarefa como concluída
```

### Por que subagentes?
Cada subagente começa com contexto limpo e focado — recebe exatamente o texto da tarefa, os arquivos relevantes e as convenções do projeto. Isso evita que o contexto acumulado polua cada tarefa.

### Exemplos de problemas capturados pela revisão em duas etapas

**T1 (match parcial):** O revisor de qualidade identificou que o threshold `4` era uma constante mágica. Corrigido para `_MIN_TOKEN_LENGTH = 4`.

**T2 (ambiguidade):** O revisor identificou que `numeric_columns` era um parâmetro morto na nova assinatura de `_is_ambiguous()`. Removido da assinatura e do call site.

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

## Resumo dos arquivos modificados/criados

| Arquivo | Tipo | Descrição |
|---------|------|-----------|
| `.specs/features/fix-plot-multi-series/spec.md` | Spec | 10 requisitos rastreáveis do fix |
| `.specs/features/fix-plot-multi-series/design.md` | Design | Mudanças detalhadas por arquivo e função |
| `.specs/features/fix-plot-multi-series/tasks.md` | Tasks | 8 tarefas atômicas com dependências e gates |
| `agents/plot/planner.py` | Modificado | `_mentioned_columns`, `_is_ambiguous`, `_select_series`, `plan_plot` |
| `agents/plot/renderer.py` | Modificado | Todos os 4 tipos de gráfico com suporte a multi-séries |
| `agents/plot/tests/test_planner.py` | Modificado | +17 novos testes (TDD) |
| `agents/plot/tests/test_renderer.py` | Modificado | +22 novos testes (TDD) |
| `test_data/` | Criado | CSVs para testar multi-séries manualmente |
| `GuiaClaude.md` | Documentação | Este arquivo |

---

## Etapa 6 — Testes manuais e correções pós-implementação

Após a implementação, os gráficos foram testados manualmente no app. Alguns funcionaram na primeira tentativa; outros não.

### O que funcionou
- Barras duplas e triplas
- Linha dupla
- Dispersão simples (single-series)

### O que falhou e por quê

**Linha tripla, histograma, dispersão dupla** não funcionaram. O diagnóstico revelou um problema arquitetural importante:

> Os 192 testes passavam porque testavam `_run_deterministic_plot_task` (sem LLM). Em produção, o caminho real é `_make_llm_runner` — e esse caminho não tinha cobertura alguma.

Os bugs no `_make_llm_runner`:

1. **Prompt descrevia `series` como `[y column name]` (singular)** → LLM colocava só uma coluna em `series`; para histograma, tentava colocar múltiplas colunas em `y` como lista, causando falha de validação Pydantic.

2. **`spec.series` não era normalizado** → ao contrário de `x` e `y`, os nomes de colunas em `series` não passavam pelo lookup case-insensitive.

3. **LLM retornava nomes com acentos divergentes** → usuário diz "notas de matematica", LLM retorna `"Nota Matemática"` (com acento), CSV tem `"Nota Matematica"` (sem acento). O lookup falhava com `UNSUPPORTED_DATA` em todas as tentativas.

### Correções aplicadas (commit `afa776d`)

```python
# Antes: lookup só por lowercase
columns_lower = {c.lower(): c for c in columns}
actual_x = columns_lower.get(spec.x.lower())  # falha com "Nota Matemática"

# Depois: lookup por strip_accents (casefold + remove combining chars)
columns_lookup = {_strip_accents(c): c for c in columns}
actual_x = columns_lookup.get(_strip_accents(spec.x))  # "nota matematica" → "Nota Matematica" ✓
```

O prompt também foi atualizado com instrução explícita:
> "CRITICAL: Use the EXACT column names from the list above. Never add, remove, or change accents or special characters in column names."

### Lição: testes que não testam o caminho de produção

O Claude observou que os 192 testes dão falsa confiança porque testam um caminho diferente do que roda em produção. A pergunta natural foi: **por que não usar chamadas reais de LLM nos testes?**

A resposta: chamadas reais de LLM são não-determinísticas, lentas e custosas — não são adequadas para testes unitários. O que faltava eram testes com **cliente LLM mockado** que testassem o parsing, normalização e tratamento de erros do `_make_llm_runner`, sem depender do comportamento real do LLM.

Para um TCC, o tradeoff foi aceito: os bugs do LLM runner foram encontrados e corrigidos via testes manuais.

---

## Por que esse fluxo funciona

O fluxo **Grill → Spec → Design → Tasks → Execute com revisão** evita o principal problema de implementações assistidas por IA: começar a codar antes de entender o problema completamente.

- **`/grill-with-docs`** força clareza nas decisões de design antes de qualquer linha de código. Cada pergunta resolve uma ramificação da árvore de decisões.
- **`/tlc-spec-driven`** transforma as decisões em documentos rastreáveis. A spec vira contrato, o design vira mapa, as tasks viram checklist verificável.
- **`/superpowers:subagent-driven-development`** executa cada tarefa com revisão em duas etapas (spec + qualidade), capturando problemas antes de avançar.
- O Claude explorou o codebase antes de perguntar, então as perguntas foram sobre decisões reais — não sobre como o código funciona.
