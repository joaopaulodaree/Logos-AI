# Spec: Plot Analysis Agent

**Feature ID:** plot-analysis-agent  
**Status:** Ready for implementation  
**Complexity:** Medium  
**Last Updated:** 2026-05-18  

---

## Summary

Adicionar um agente especialista Python (`plot_analysis`) que recebe uma imagem de um gráfico/plot e usa visão LLM para extrair e analisar as informações contidas nele. O agente identifica tipo de gráfico, extrai valores, detecta tendências e retorna uma análise estruturada em texto natural.

---

## Motivation

O sistema já tem um agente que **gera** gráficos (`plot/`) e um agente que **busca informações** sobre imagens genéricas na web (`image_search/`). Nenhum deles analisa o **conteúdo de dados** de um gráfico já existente. Usuários frequentemente têm capturas de tela de dashboards, gráficos de relatórios ou plots científicos e precisam de interpretação dos dados — não de uma busca web.

---

## Requirements

### Funcionalidades Principais

**PA-01** — O agente deve aceitar uma imagem em base64 (PNG, JPEG, WEBP) de um gráfico e retornar análise estruturada.

**PA-02** — A análise deve incluir:
- `chartType`: tipo identificado do gráfico (linha, barra, pizza, dispersão, histograma, etc.)
- `title`: título do gráfico, se visível na imagem
- `axes`: descrição dos eixos X e Y (rótulos e unidades, se visíveis)
- `summary`: parágrafo em linguagem natural descrevendo o gráfico
- `insights`: lista de observações relevantes (tendências, picos, anomalias, correlações)
- `dataPoints`: valores extraídos visualmente, quando legíveis (ex: `[{"label": "Jan", "value": "120"}]`)
- `confidence`: nível de confiança da análise (`"low"`, `"medium"`, `"high"`)

**PA-03** — O agente deve propagar `ai_provider` e `user_ai_config` do usuário (mesmo padrão de `image_search/service.py` e `shared/ai_provider_config.py`).

**PA-04** — Quando nenhum provider de IA estiver configurado, o agente deve retornar um resultado de fallback determinístico (sem LLM) com `success=False` e mensagem clara.

**PA-05** — O agente deve ser acessível via endpoint REST: `POST /agents/plot-analysis/run`.

**PA-06** — O coordinator deve reconhecer a ferramenta `analyze_plot` e rotear para o agente `plot_analysis` quando o usuário enviar uma imagem de gráfico com intenção de análise.

**PA-07** — O agente de chat central (`chat/agent.py`) deve incluir `analyze_plot` no schema de tools disponíveis, com a mesma lógica de intent-gate já existente.

**PA-08** — O backend TypeScript deve expor a tool `analyze_plot` para o chat agent Python, seguindo o padrão das demais tools migradas.

### Contrato do Endpoint

**PA-09** — Request body (`PlotAnalysisRunRequest`):
```json
{
  "requestId": "uuid",
  "input": {
    "userQuestion": "string — pergunta do usuário sobre o gráfico",
    "target": {
      "attachmentId": "string",
      "originalName": "string",
      "mimeType": "image/png | image/jpeg | image/webp",
      "messageId": "string | null",
      "base64Content": "string — conteúdo base64 da imagem"
    }
  },
  "aiProvider": "string | null",
  "aiConfig": { "apiKey": "...", "model": "...", "baseUrl": "..." } | null
}
```

**PA-10** — Response body (`PlotAnalysisRunResponse`):
```json
{
  "output": {
    "success": true,
    "message": "string",
    "chartType": "string",
    "title": "string | null",
    "axes": { "x": "string | null", "y": "string | null" },
    "summary": "string",
    "insights": ["string"],
    "dataPoints": [{ "label": "string", "value": "string" }],
    "confidence": "low | medium | high"
  }
}
```

### Qualidade

**PA-11** — Tests unitários em `agents/plot_analysis/tests/` cobrindo:
- Parsing do JSON retornado pelo LLM (incluindo cenário com code fences)
- Fallback quando LLM não disponível
- Normalização de `confidence` para valores inválidos

**PA-12** — Os testes devem passar sem necessidade de API key real (usar mocks/stubs).

**PA-13** — O total de testes Python deve aumentar de 85 para ≥ 95 após a implementação.

---

## Out of Scope

- Extração de dados tabulares estruturados para gerar novos plots (isso é `plot/agent.py`)
- Busca web complementar sobre o tema do gráfico (isso é `image_search/service.py`)
- Suporte a PDF de múltiplas páginas contendo gráficos
- Fine-tuning ou modelo especializado em leitura de gráficos

---

## Architecture Notes

O agente segue exatamente o padrão `image_search/` existente:

```
agents/
└── plot_analysis/
    ├── __init__.py
    ├── contracts.py      # Pydantic models: Request, Response, Output, Target
    └── service.py        # run_plot_analysis_agent() — LLM vision + fallback
    └── tests/
        ├── __init__.py
        └── test_plot_analysis.py
```

**Integrações a modificar:**
- `agents/app.py` — registrar endpoint `POST /agents/plot-analysis/run`
- `agents/coordinator/agent.py` — adicionar case `analyze_plot` em `run_coordinator()`
- `agents/chat/agent.py` — adicionar tool schema `analyze_plot` na lista de tools
- `backend/src/tools/index.ts` — adicionar tool `analyze_plot` com call ao coordinator

**Decisão de design:** O coordinator extrai o base64 da imagem das mensagens usando `_extract_image_base64_from_messages()` já existente — nenhuma mudança nessa lógica é necessária.

---

## Acceptance Criteria

- [ ] `POST /agents/plot-analysis/run` retorna análise estruturada para uma imagem de gráfico válida
- [ ] Análise inclui todos os campos PA-02 (campos nullable são aceitos como null)
- [ ] Com LLM disponível: `confidence` é `"medium"` ou `"high"` para gráficos claros
- [ ] Sem LLM: endpoint retorna `success=false` com mensagem de fallback, sem crash
- [ ] `analyze_plot` aparece no coordinator e no chat agent como tool disponível
- [ ] ≥ 10 testes novos passando, total Python ≥ 95
- [ ] `python -m pytest agents/plot_analysis/tests/ -v` passa 100%
