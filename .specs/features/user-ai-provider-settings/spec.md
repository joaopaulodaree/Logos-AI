# Feature: User AI Provider & Model Settings

**Status:** COMPLETED — 2026-05-15
**Scope:** Large (multi-layer: DB + backend service + API + frontend tab)

---

## Problem

1. **Bug:** Mudar o provider no seletor não alterava o destino real das chamadas. `getAiClient()` era chamado sem `preferredProvider`, então o OpenAI client (baseURL + apiKey) sempre apontava para o provider padrão do `.env`. O model era resolvido corretamente, mas o HTTP client não.

2. **Ausência de UI:** Não havia forma de trocar provider/modelo/chave de API sem editar o `.env` manualmente, inviabilizando uso por múltiplos usuários ou ambientes.

---

## Requirements

| ID | Requirement |
|----|-------------|
| R-01 | Bug: `getAiClient` deve receber o `preferredProvider` para que baseURL e apiKey reflitam o provider selecionado. |
| R-02 | Bug: `userAiConfig` (api_key, model, base_url do usuário) deve ser propagado por toda a cadeia de chamada ao LLM. |
| R-03 | Configurações de provider são **por usuário** e persistem entre sessões (tabela `user_ai_configs`). |
| R-04 | Suporte aos 3 providers existentes: Ollama, Groq, OpenRouter. |
| R-05 | Usuário pode configurar **API key** e **modelo** (texto livre) para cada provider. |
| R-06 | Usuário pode configurar **URL base** (opcional) para cada provider — essencial para Ollama em host diferente. |
| R-07 | Config do usuário tem prioridade sobre variáveis de ambiente. Env vars são o fallback. |
| R-08 | Nova aba **"Modelos"** nas configurações com seletor de provider ativo + formulário de credenciais. |
| R-09 | Salvar a aba "Modelos" grava simultaneamente o `aiProvider` ativo (em `user_settings`) e as credenciais (em `user_ai_configs`). |
| R-10 | Validação de provider em `updateUserSettings` aceita qualquer nome válido ('groq' | 'openrouter' | 'ollama'), sem exigir que a env var correspondente esteja configurada. |

---

## Out of Scope

- Validação de conectividade/ping da API key no momento do save.
- Suporte a providers além de Ollama, Groq e OpenRouter.
- Gerenciamento de múltiplas chaves por provider.
- Criptografia adicional das API keys além da segurança do banco de dados.

---

## Architecture Decisions

Veja AD-015 e AD-016 em STATE.md.

---

## Files Changed

### Backend

| File | Change |
|------|--------|
| `src/services/ai.service.ts` | Bug fix: `getAiClient(context?.aiProvider, context?.userAiConfig)`; `userAiConfig` adicionado ao contexto. |
| `src/services/ai-provider.config.ts` | Novo tipo `UserAiConfigOverride`; `getAiProviderConfig` aceita override opcional — prioridade: userConfig > env vars. |
| `src/services/repair-tool-args.ts` | `repairToolArgs` recebe e propaga `userConfig` ao `getAiProviderConfig`. |
| `src/services/user-ai-config.service.ts` | **Novo.** CRUD da tabela `user_ai_configs`: `getUserAiConfig`, `listUserAiConfigs`, `upsertUserAiConfig`, `deleteUserAiConfig`. |
| `src/services/user-settings.service.ts` | Removida validação `getAvailableAiProviders()` em `updateUserSettings`; agora aceita qualquer provider válido. |
| `src/controllers/settings.controller.ts` | Novos handlers: `getAiConfigs`, `putAiConfig`, `deleteAiConfig`. |
| `src/routes/settings.routes.ts` | Novos endpoints: `GET /settings/ai/configs`, `PUT /settings/ai/configs/:provider`, `DELETE /settings/ai/configs/:provider`. |
| `src/controllers/chat.controller.ts` | Busca `userAiConfig` após selecionar `selectedAiProvider`; passa ao `streamAgentReplyWithTools`. |
| `src/database/db.ts` | Tabela `user_ai_configs` adicionada ao schema (CREATE TABLE IF NOT EXISTS + UNIQUE constraint). |

### Frontend

| File | Change |
|------|--------|
| `src/services/settings.service.ts` | Novos tipos e funções: `UserAiConfig`, `getAiConfigs`, `putAiConfig`, `deleteAiConfig`. |
| `src/pages/SettingsPage.tsx` | Nova aba `'ai'` com seletor de provider (radio cards), campos API key, modelo e URL base; handlers `handleAiProviderChange` e `handleSaveAiConfig`. |
| `src/i18n.ts` | 9 novas chaves de tradução em pt-BR e en-US para a aba de Modelos. |

---

## DB Schema (new table)

```sql
CREATE TABLE IF NOT EXISTS user_ai_configs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK(provider IN ('groq', 'openrouter', 'ollama')),
  api_key TEXT,
  model TEXT,
  base_url TEXT,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  UNIQUE(user_id, provider)
);
```

---

## API Endpoints (new)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/settings/ai/configs` | Lista todas as configs de IA do usuário autenticado. |
| PUT | `/settings/ai/configs/:provider` | Cria ou atualiza config para um provider (`apiKey`, `model`, `baseUrl`). |
| DELETE | `/settings/ai/configs/:provider` | Remove config para um provider. |

---

## Priority Chain (runtime)

```
userConfig.apiKey  >  env.PROVIDER_API_KEY  >  env.AI_API_KEY
userConfig.model   >  env.PROVIDER_MODEL    >  env.AI_MODEL
userConfig.baseUrl >  env.PROVIDER_BASE_URL >  env.AI_BASE_URL > default
```
