# Tools-multiagent-migration Specification

## Problem Statement

Atualmente quase todas as tools ainda rodam direto no backend TypeScript. O projeto precisa padronizar a migração para arquitetura multiagente, reaproveitando o padrão já validado em `generate_plot`, sem migrar `generate_dashboard` por agora (redundante neste ciclo).

Também existe acoplamento de ambiente Python dentro de `agents/plot_service` (`.venv`, `requirements.txt`, `pyproject.toml`), o que dificulta escalar múltiplos agentes.

## Goals

- [ ] Definir plano completo para migrar tools para especialistas multiagente.
- [ ] Excluir `generate_dashboard` do escopo desta migração.
- [ ] Definir arquitetura de comunicação entre agentes (ex.: web-search <-> image-search).
- [ ] Definir quando usar AG-UI + Microsoft Agent Framework para tools que exigem UX interativa.
- [ ] Mover artefatos de ambiente/dependências Python para `agents/` (escopo comum), mantendo nas subpastas apenas código/sensível do agente.
- [ ] Atualizar documentação do projeto e estado de roadmap.

## Out of Scope

- Implementar todos os novos agentes agora.
- Migrar `generate_dashboard` agora.
- Trocar frontend atual por cliente AG-UI nativo completo neste ciclo.

## Requirements

### MIG-01: Planejamento por ferramenta

Cada tool atual deve ter destino definido: manter local temporariamente, migrar para agente especialista, ou descontinuar.

### MIG-02: Exclusão explícita de generate_dashboard

`generate_dashboard` permanece no backend atual até decisão futura.

### MIG-03: Arquitetura de comunicação inter-agentes

Definir padrão primário para cooperação entre especialistas sem acoplamento forte.

### MIG-04: Diretriz AG-UI + Microsoft Agent Framework

Documentar quais classes de tool exigem AG-UI (HITL, estado compartilhado, tool rendering, streaming de progresso) e quais podem seguir apenas request/response via gateway.

### MIG-05: Reorganização de ambiente Python

Centralizar `.venv`, `requirements.txt` e `pyproject.toml` em `agents/`.

### MIG-06: Documentação atualizada

Atualizar `.specs/project/*.md` e `README.md` com a nova base estrutural e roadmap.

## Success Criteria

- [ ] Existe `spec/design/tasks` para migração global de tools.
- [ ] Existe decisão clara de comunicação entre agentes.
- [ ] Existe mapeamento AG-UI por tipo de tool.
- [ ] Arquivos de ambiente Python migrados para `agents/`.
- [ ] README e docs de projeto refletem a nova estrutura.
