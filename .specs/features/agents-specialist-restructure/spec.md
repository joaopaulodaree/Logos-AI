# Agents Specialist Restructure

**Status:** In Progress
**Decision:** AD-013

## Goal

Reorganize `agents/plot_service/` (monolith com todos os especialistas misturados) em pacotes Python independentes por especialista dentro de `agents/`. Cada especialista tem a sua própria pasta com código, contratos e testes.

## Requirements

### REQ-1: Estrutura de pacotes por especialista
Cada especialista ocupa a sua própria pasta Python package sob `agents/`:
- `agents/shared/` — `ai_provider_config.py` (utilitários compartilhados)
- `agents/web/` — `contracts.py`, `service.py`, `tests/`
- `agents/weather/` — `contracts.py`, `service.py`, `tests/`
- `agents/browser/` — `contracts.py`, `service.py`, `tests/`
- `agents/image_search/` — `contracts.py`, `service.py`, `tests/`
- `agents/plot/` — `agent.py`, `contracts.py`, `data_loader.py`, `planner.py`, `renderer.py`, `tests/`

### REQ-2: Single FastAPI app no topo
`agents/app.py` é o único entry point do serviço. Agrega as rotas de todos os especialistas. O uvicorn aponta para `app:app`.

### REQ-3: pythonpath = ["."]
`pyproject.toml` usa `pythonpath = ["."]` para que os imports `from web.service import ...` funcionem com `agents/` como raiz.

### REQ-4: Todos os testes passam sem modificação comportamental
40/40 testes passando após o refactor. Nenhuma lógica alterada — apenas reorganização estrutural e atualização de imports.

### REQ-5: `agents/plot_service/` deletado
O diretório antigo é removido após migração completa e testes verdes.

### REQ-6: `.env` e `.env.example` movidos para `agents/`
Os arquivos de configuração saem de `agents/plot_service/` e vão para o root `agents/`.

## Import Mapping

| Old | New |
|-----|-----|
| `from plot_service.web_contracts import X` | `from web.contracts import X` |
| `from plot_service.web_service import X` | `from web.service import X` |
| `from plot_service.weather_contracts import X` | `from weather.contracts import X` |
| `from plot_service.weather_service import X` | `from weather.service import X` |
| `from plot_service.browser_contracts import X` | `from browser.contracts import X` |
| `from plot_service.browser_service import X` | `from browser.service import X` |
| `from plot_service.image_search_contracts import X` | `from image_search.contracts import X` |
| `from plot_service.image_search_service import X` | `from image_search.service import X` |
| `from plot_service.contracts import X` | `from plot.contracts import X` |
| `from plot_service.agents import X` | `from plot.agent import X` |
| `from plot_service.data_loader import X` | `from plot.data_loader import X` |
| `from plot_service.plot_planner import X` | `from plot.planner import X` |
| `from plot_service.plot_renderer import X` | `from plot.renderer import X` |
| `from plot_service.ai_provider_config import X` | `from shared.ai_provider_config import X` |
| `from plot_service.app import app` | `from app import app` |
| `from plot_service import app as app_module` | `import app as app_module` |
