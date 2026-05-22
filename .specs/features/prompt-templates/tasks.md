# Tasks: Biblioteca de Prompts — v2 (revisão de UX)

**Branch:** `feat/prompt-templates`
**Last updated:** 2026-05-21

---

## Contexto

A v1 entregou o backend completo (tabela, endpoints CRUD, seed de templates padrão) e a estrutura frontend (hook, TemplateDropdown, aba Templates no Settings). Os problemas abaixo são de UX identificados em teste manual — **nada implementado ainda**.

---

## Backlog

### Bug — Slash trigger não abre o menu

- [x] Verificar se a migration da tabela `prompt_templates` está aplicada no ambiente de dev (schema confirmado em `db.ts`; DB local não consultado)
- [x] Verificar se `seedDefaultTemplates` rodou para o usuário atual (seed garantido no login; checagem direta da tabela não executada)
- [x] Rever regex `SLASH_TRIGGER`: trocar de match no valor completo para detecção da palavra imediatamente antes do cursor (permite uso no meio de frases)
- [x] Garantir que `usePromptTemplates` é chamado mesmo que a lista venha vazia (não bloquear renderização do dropdown)

---

### UX — Formulário de criação contra-intuitivo

- [x] Renomear label `name` → **Atalho** com texto de ajuda: "Palavra após `/` no chat. Apenas letras minúsculas e hifens."
- [x] Adicionar placeholder no campo Atalho: `ex: analisar-csv`
- [x] Renomear label `title` → **Nome de exibição** com texto de ajuda: "Como aparece no menu de sugestões."
- [x] Fazer geração automática do Nome de exibição a partir do Atalho (capitaliza + troca hifens por espaços), editável manualmente
- [x] Renomear label `content` → **Prompt** com placeholder: `Analise o arquivo {arquivo} e destaque os principais padrões.`
- [x] Adicionar chips de variáveis detectadas em tempo real abaixo do campo Prompt
- [x] Validação visual do slug em tempo real (verde/vermelho conforme `SLUG_PATTERN`)

---

### UX — Gerenciamento de templates existentes

- [x] Mover lista de templates para **acima** do formulário de criação
- [x] Adicionar estado vazio: "Você ainda não tem templates. Crie um abaixo."
- [x] Exibir em cada linha: atalho (`/slug`), nome de exibição, badge "padrão", preview truncado do prompt (max ~60 chars)
- [x] Botões **Editar** e **Excluir** por linha
- [x] Edição inline: clicar Editar expande campos editáveis diretamente na linha (sem modal)
- [x] Confirmação de exclusão para templates com `is_default = true`: "Este é um template padrão. Tem certeza?"
- [x] Formulário de criação colapsado por padrão; expande ao clicar em "+ Novo template"
- [x] Badge visual (`padrão`) em templates com `is_default = true`

---

## Execução — 2026-05-21

- Testes focados passando: `frontend npm test -- ChatInput.test.tsx TemplateDropdown.test.tsx SettingsPage.test.tsx --run`
- Testes backend focados passando: `backend npx tsx --test tests/prompt-templates-db-schema.test.ts tests/prompt-templates-validation.test.ts`
- Builds globais ainda falham por erros TypeScript preexistentes fora da feature: `Sidebar.tsx`, `useVoiceInput.ts`, `spreadsheet-agent.client.ts`.

---

## Não fazer agora

- Drag-and-drop para reordenar
- Compartilhamento de templates entre usuários
- Import/export JSON
