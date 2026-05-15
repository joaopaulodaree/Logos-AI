# Agents Specialist Restructure — Tasks

**Spec:** `.specs/features/agents-specialist-restructure/spec.md`
**Status:** Completed (2026-05-15)

## T1: Criar estrutura de diretórios e __init__.py
- Status: Completed
- Done when:
  - [ ] `agents/shared/`, `web/`, `weather/`, `browser/`, `image_search/`, `plot/` existem
  - [ ] Cada pasta tem `__init__.py`
  - [ ] Cada pasta tem `tests/` com `__init__.py`

## T2: Migrar `shared` (ai_provider_config)
- Status: Completed
- Depends on: T1
- Done when:
  - [ ] `agents/shared/ai_provider_config.py` com imports atualizados (nenhum — sem deps internas)

## T3: Migrar especialista `web`
- Status: Completed
- Depends on: T2
- Done when:
  - [ ] `agents/web/contracts.py` (de `web_contracts.py`)
  - [ ] `agents/web/service.py` (de `web_service.py`, import `from web.contracts`)
  - [ ] `agents/web/tests/test_app.py` (de `test_web_app.py`, import `from app import app`)
  - [ ] `agents/web/tests/test_service.py` (de `test_web_service.py`, imports atualizados)

## T4: Migrar especialista `weather`
- Status: Completed
- Depends on: T2
- Done when:
  - [ ] `agents/weather/contracts.py`
  - [ ] `agents/weather/service.py` (import `from weather.contracts`)
  - [ ] `agents/weather/tests/test_app.py` (imports atualizados)

## T5: Migrar especialista `browser`
- Status: Completed
- Depends on: T2
- Done when:
  - [ ] `agents/browser/contracts.py`
  - [ ] `agents/browser/service.py` (import `from browser.contracts`)
  - [ ] `agents/browser/tests/test_app.py`

## T6: Migrar especialista `image_search`
- Status: Completed
- Depends on: T2, T3
- Done when:
  - [ ] `agents/image_search/contracts.py`
  - [ ] `agents/image_search/service.py` (imports `from shared`, `from web`, `from image_search.contracts`)
  - [ ] `agents/image_search/tests/test_app.py`

## T7: Migrar especialista `plot`
- Status: Completed
- Depends on: T2
- Done when:
  - [ ] `agents/plot/contracts.py`
  - [ ] `agents/plot/data_loader.py`
  - [ ] `agents/plot/planner.py`
  - [ ] `agents/plot/renderer.py`
  - [ ] `agents/plot/agent.py` (imports `from shared`, `from plot.*`)
  - [ ] `agents/plot/tests/test_agent.py`
  - [ ] `agents/plot/tests/test_contracts.py`
  - [ ] `agents/plot/tests/test_data_loader.py`
  - [ ] `agents/plot/tests/test_planner.py`
  - [ ] `agents/plot/tests/test_renderer.py`

## T8: Criar top-level `agents/app.py`
- Status: Completed
- Depends on: T3, T4, T5, T6, T7
- Done when:
  - [ ] `agents/app.py` com todas as rotas (plot, web, weather, browser, image_search, health)
  - [ ] `agents/plot/tests/test_app.py` (de `test_app.py`)
  - [ ] `agents/tests/test_health.py` (de `test_health.py`)

## T9: Atualizar `pyproject.toml`
- Status: Completed
- Depends on: T8
- Done when:
  - [ ] `pythonpath = ["."]`
  - [ ] `testpaths` lista todos os diretórios de testes dos especialistas + `tests/`
  - [ ] Nome do projeto atualizado para `logos-agents`

## T10: Mover `.env` e `.env.example` para `agents/`
- Status: Completed
- Depends on: T9
- Done when:
  - [ ] `agents/.env` existe (copiado de `agents/plot_service/.env`)
  - [ ] `agents/.env.example` atualizado

## T11: Rodar testes e verificar 40/40
- Status: Completed
- Depends on: T10
- Gate: `cd agents && source .venv/bin/activate && pytest -v` → 40 passed

## T12: Deletar `agents/plot_service/`
- Status: Completed
- Depends on: T11 (testes verdes)
- Done when:
  - [ ] `agents/plot_service/` removido

## T13: Atualizar STATE.md, ROADMAP.md, docs
- Status: Completed
- Depends on: T12
