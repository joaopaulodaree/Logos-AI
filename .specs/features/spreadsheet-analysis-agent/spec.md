# Spec: Spreadsheet Analysis Agent

**Feature ID:** spreadsheet-analysis-agent  
**Status:** Ready for implementation  
**Complexity:** Large  
**Last Updated:** 2026-05-19  

---

## Summary

Adicionar um agente especialista Python (`spreadsheet_analysis`) que recebe um arquivo tabular (`.xlsx` ou `.csv`) em base64 e responde perguntas em linguagem natural sobre seus dados. O agente usa `pandas` para manipular os dados e LLM para interpretar a pergunta do usuário, identificar as colunas/linhas relevantes, executar as operações matemáticas/estatísticas e retornar uma resposta em linguagem natural acompanhada de dados estruturados.

---

## Motivation

O sistema já tem agentes para análise de imagens (`plot_analysis`, `stock_chart_analysis`) e geração de gráficos (`plot`). Nenhum deles trabalha com dados tabulares brutos. Usuários frequentemente têm planilhas de vendas, financeiro, RH ou estoque e precisam de respostas rápidas sem abrir o Excel ou saber escrever fórmulas.

---

## Decisões de Design (capturadas na sessão de spec)

- **AD-SA-01** — Suporte a `.xlsx` e `.csv` apenas. Formato `.ods` e outros fora do escopo.
- **AD-SA-02** — Arquivo recebido via `base64_content` + metadados, mesmo padrão de `PlotAnalysisTarget`.
- **AD-SA-03** — Interpretação por linguagem natural via LLM; sem seleção explícita de operação na UI.
- **AD-SA-04** — Escopo médio: soma, subtração, divisão, multiplicação, média, mínimo, máximo, contagem, percentual. Expansão futura para filtros, agrupamentos e correlações prevista.
- **AD-SA-05** — Resposta = texto narrativo + `data_points` estruturados (padrão do `PlotAnalysisOutput`).
- **AD-SA-06** — Nome da tool no coordinator: `analyze_spreadsheet`.
- **AD-SA-07** — Arquivos `.xlsx` com múltiplas abas: sempre analisa a primeira aba e lista os nomes das outras disponíveis.
- **AD-SA-08** — Quando nenhuma pergunta específica for feita: retorna resumo automático (shape, colunas, tipos, totais/médias de numéricas) + sugestões de perguntas.

---

## Requirements

### Funcionalidades Principais

**SA-01** — O agente deve aceitar um arquivo `.xlsx` ou `.csv` em base64 e uma pergunta em linguagem natural, retornando análise estruturada.

**SA-02** — Operações suportadas (escopo médio):
- Soma, subtração, divisão, multiplicação entre colunas ou valores
- Média, mínimo, máximo, contagem de uma coluna
- Percentual de um valor em relação ao total

**SA-03** — O agente deve usar LLM para:
1. Identificar quais colunas/linhas são relevantes para a pergunta
2. Determinar qual operação executar
3. Redigir a resposta em linguagem natural com o resultado

**SA-04** — O agente deve usar `pandas` para:
1. Fazer o parse do arquivo (`.xlsx` via `openpyxl`, `.csv` via `pandas.read_csv`)
2. Executar as operações matemáticas/estatísticas de forma segura e determinística

**SA-05** — Para arquivos `.xlsx` com múltiplas abas:
- Sempre analisar a **primeira aba**
- Incluir no output o campo `available_sheets` com a lista de nomes das abas
- Mencionar na `message` que apenas a primeira aba foi analisada

**SA-06** — Quando `user_question` estiver vazia ou for genérica (sem pergunta específica):
- Retornar `summary` com: número de linhas, colunas, tipos de dados
- Calcular totais e médias de todas as colunas numéricas
- Retornar `suggestions` com 3–5 perguntas que o usuário poderia fazer

**SA-07** — O agente deve propagar `ai_provider` e `user_ai_config` do usuário (padrão `shared/ai_provider_config.py`).

**SA-08** — Quando nenhum provider de IA estiver configurado, retornar fallback determinístico:
- `success=False`, mensagem clara pedindo configuração de provider
- Ainda assim executar o resumo automático da planilha (sem LLM) se possível

**SA-09** — O agente deve ser acessível via endpoint REST: `POST /agents/spreadsheet-analysis/run`.

**SA-10** — O coordinator deve reconhecer `analyze_spreadsheet` e rotear para `spreadsheet_analysis`.

**SA-11** — O agente de chat (`chat/agent.py`) deve incluir `analyze_spreadsheet` no schema de tools com intent-gate para detectar quando o usuário envia um arquivo tabular com intenção analítica.

**SA-12** — O backend TypeScript deve expor a tool `analyze_spreadsheet` seguindo o padrão das demais tools.

### Contrato do Endpoint

**SA-13** — Request body (`SpreadsheetAnalysisRunRequest`):
```json
{
  "requestId": "uuid",
  "input": {
    "userQuestion": "string — pergunta do usuário (pode ser vazia)",
    "target": {
      "attachmentId": "string",
      "originalName": "string",
      "mimeType": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet | text/csv",
      "messageId": "string | null",
      "base64Content": "string — conteúdo base64 do arquivo"
    }
  },
  "aiProvider": "string | null",
  "aiConfig": { "apiKey": "...", "model": "...", "baseUrl": "..." } | null
}
```

**SA-14** — Response body (`SpreadsheetAnalysisRunResponse`):
```json
{
  "output": {
    "success": true,
    "message": "string — resposta narrativa principal",
    "rowCount": 150,
    "columnCount": 8,
    "columns": ["Mês", "Vendas", "Custo", "Lucro"],
    "summary": "string — resumo descritivo da planilha",
    "dataPoints": [
      { "label": "Total Vendas", "value": "45230.00" },
      { "label": "Média Mensal", "value": "3769.17" }
    ],
    "insights": ["string — observações relevantes"],
    "suggestions": ["string — perguntas sugeridas (quando sem pergunta específica)"],
    "availableSheets": ["Plan1", "Plan2"],
    "confidence": "low | medium | high"
  }
}
```

### Testes

**SA-15** — `test_contracts.py`: validação de serialização/deserialização camelCase ↔ snake_case para todos os modelos.

**SA-16** — `test_service.py`: testes com arquivos `.xlsx` e `.csv` sintéticos (gerados em memória via `pandas`/`openpyxl`), cobrindo:
- Pergunta específica com operação numérica
- Pergunta sem target específico (auto-summary)
- Arquivo com múltiplas abas
- Arquivo sem colunas numéricas
- Fallback sem AI provider

---

## Out of Scope

- Filtros por critério, agrupamento por coluna, correlação entre colunas (próxima iteração — AD-SA-04)
- Suporte a abas múltiplas com escolha pelo usuário
- Geração de gráficos a partir da planilha (já existe o agente `plot`)
- Edição/modificação da planilha
- Formatos `.ods`, `.numbers`, `.xls` (legado)
