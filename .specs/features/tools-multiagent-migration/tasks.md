# Tools-multiagent-migration Tasks

**Design**: `.specs/features/tools-multiagent-migration/design.md`
**Status**: Planned

## T1: Mapear tools e destino de migração
- Status: Completed
- Done when:
  - [x] Inventário de tools atuais criado.
  - [x] `generate_dashboard` marcado como deferred.

## T2: Definir arquitetura de comunicação inter-agentes
- Status: Completed
- Done when:
  - [x] Decisão por orquestração MAF para delegação entre especialistas.
  - [x] Padrão de boundary HTTP TS <-> Python preservado.

## T3: Pesquisar e consolidar AG-UI + MAF
- Status: Completed
- Done when:
  - [x] Fontes oficiais registradas no design.
  - [x] Critério de uso AG-UI vs gateway simples documentado.

## T4: Reorganizar ambiente Python para `agents/`
- Status: Completed
- Done when:
  - [x] `.venv` central em `agents/`.
  - [x] `requirements.txt` central em `agents/`.
  - [x] `pyproject.toml` central em `agents/`.
  - [x] `plot_service` mantém apenas código/testes/config sensível.

## T5: Atualizar documentação do projeto
- Status: Completed
- Done when:
  - [x] README atualizado com novos comandos de setup Python.
  - [x] `.specs/project/ROADMAP.md` atualizado com feature de migração.
  - [x] `.specs/project/STATE.md` atualizado com decisões e próximos passos.

## T6: Planejamento de execução incremental da migração
- Status: Completed
- Done when:
  - [x] Sequência por famílias de tools definida (web/image/weather).
  - [x] Critérios de gate e rollback por família documentados.

### Plano de execução incremental (sem Metabase e sem generate_dashboard)

1. Wave 1 - `web_search` + `web_extract`
- Scope:
  - Criar especialista `web_search_agent` com contrato compatível com tool atual.
  - Trocar implementação da tool TS para chamar Agent Gateway com fallback legado.
- Status:
  - [x] Implementado em backend + serviço Python (`/agents/web/run`).
  - [x] 40 testes Python passando (revisado 2026-05-14).
  - [x] Paridade fiel: mesmas constantes, mesma lógica de segurança, mesmos provedores Brave/Tavily.
- Gate:
  - Paridade dos campos de resposta (`success`, `message`, `results`, `sources` quando aplicável).
  - `backend npm test` passando nos testes que cobrem web tools.
  - Smoke manual: pergunta factual com citação de fontes.
- Rollback:
  - Feature flag `AGENT_WEB_ENABLED=false` retorna para implementação TypeScript local.

2. Wave 2 - `image_search` (com delegação para `web_search_agent`)
- Scope:
  - Criar especialista `image_search_agent`.
  - Delegar pesquisas externas ao `web_search_agent` via orquestração MAF.
  - Preservar shape atual de `hypotheses`, `queries`, `searches`, `extracts`, `sources`.
- Status:
  - [x] Serviço Python criado (`image_search_service.py`), endpoint `/agents/image-search/run` exposto.
  - [x] Delegação de buscas web implementada (usa `run_web_search` + `run_web_extract`).
  - [x] Análise visual LLM implementada: `_generate_image_search_plan()` usa `AsyncOpenAI` com mesmo sistema de prompt e schema JSON do TypeScript (`visualSummary`, `hypotheses`, `queries`).
  - [x] `ai_provider_config.py` criado como port fiel de `ai-provider.config.ts` (mesmas env vars: `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `AI_API_KEY`, etc.).
  - [x] Fallback gracioso: sem API key → `_fallback_plan()` (determinístico por nome/pergunta).
- Gate:
  - Testes de ambiguidade/clarificação continuam passando.
  - Fluxo com imagem anexada retorna fontes reais e `needsClarification` quando aplicável.
- Rollback:
  - Feature flag `AGENT_IMAGE_ENABLED=false` volta para serviço TS atual.

3. Wave 3 - `browser_tool` (após validação de necessidade)
- Scope:
  - Verificar sobreposição com `web_extract`.
  - Migrar apenas se ainda houver casos exclusivos.
- Status:
  - [x] `browser_service.py` implementado como validador de URL server-side (não abre browser — esperado para serviço Python).
  - [x] Endpoint `/agents/browser/run` exposto e testado.
- Gate:
  - Nenhuma regressão em prompts que exigem extração de URL.
- Rollback:
  - `AGENT_BROWSER_ENABLED=false`.

4. Wave 4 - `get_weather`
- Scope:
  - Criar especialista `weather_agent` com mesmo contrato funcional (temperatura, vento, etc.).
- Status:
  - [x] `weather_service.py` implementado com paridade fiel — Open-Meteo API idêntica ao TypeScript.
  - [x] Endpoint `/agents/weather/run` exposto e testado.
- Gate:
  - Paridade de resposta para 3 cidades de teste.
  - Tratamento de erro para local não encontrado.
- Rollback:
  - `AGENT_WEATHER_ENABLED=false`.
