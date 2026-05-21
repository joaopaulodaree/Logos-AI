# Feature: Biblioteca de Prompts (Prompt Templates)

**Branch:** `feat/prompt-templates`
**Last updated:** 2026-05-21
**Status:** Em revisão — implementação v1 entregue, problemas de UX identificados

---

## Problem

Usuários precisam redigitar os mesmos prompts repetidamente (ex.: "analise este CSV", "resuma o PDF em tópicos"). Não existe atalho para reutilizar prompts frequentes sem sair do chat.

---

## Solution

Uma **Biblioteca de Prompts** acessível via atalho de barra (`/`) no ChatInput. O usuário digita `/` e um menu de autocomplete exibe templates salvos; ao selecionar, o conteúdo é inserido no textarea com cursor posicionado na primeira variável `{nome}`. Templates são gerenciados em `/settings?tab=templates`.

---

## Problemas identificados na v1 (não implementados ainda)

### 1. Slash trigger não funciona em produção

**Sintoma:** Digitar `/` no ChatInput não abre nenhum menu.

**Causa raiz provável:** O `SLASH_TRIGGER = /^\/(\w*)$/` exige que o valor completo do textarea seja somente `/` ou `/slug`. Se o cursor não estiver no início ou houver espaço antes, o regex não bate. Além disso, os templates padrão (`seedDefaultTemplates`) são inseridos apenas na criação de conta, mas o banco de produção pode não ter rodado a migração da tabela `prompt_templates` ainda — logo `usePromptTemplates` retorna lista vazia e o dropdown não aparece mesmo que o trigger funcione.

**Correção esperada:**
- Verificar que a migration da tabela foi aplicada no ambiente de desenvolvimento.
- Confirmar que `seedDefaultTemplates` rodou para o usuário atual (ou expor botão de "restaurar templates padrão" nas Settings).
- Rever o regex de trigger: considerar disparar quando o cursor está precedido por `/` em qualquer posição (não só quando o valor inteiro é `/slug`).

---

### 2. Formulário de criação contra-intuitivo

**Sintoma:** O formulário tem três campos — **Nome**, **Título** e **Conteúdo** — sem explicação do que cada um significa. O usuário não sabe a diferença entre "nome" e "título", nem o que escrever em "conteúdo".

**Causa raiz:** Ausência de labels descritivos, placeholders e texto de ajuda.

**Redesign esperado:**

| Campo atual | Novo label | Placeholder | Texto de ajuda |
|-------------|-----------|-------------|----------------|
| `name` (slug) | **Atalho** | `analisar-csv` | "Palavra que você digitará após `/` no chat. Apenas letras minúsculas e hifens." |
| `title` | **Nome de exibição** | `Analisar CSV` | "Nome legível que aparece no menu de sugestões." |
| `content` | **Prompt** | `Analise o arquivo {arquivo} e destaque os principais padrões.` | "Texto enviado ao AI. Use `{variável}` para marcar partes que você preencherá na hora." |

- Remover o campo `title` do formulário simplificado: gerar o title automaticamente a partir do name (capitaliza e substitui hifens por espaços), permitindo edição apenas na tela de edição avançada.
- Alternativamente, manter os dois campos mas mostrar preview em tempo real: "ao digitar `/analisar-csv` você verá → **Analisar CSV**".

---

### 3. Sem seção de gerenciamento de templates existentes

**Sintoma:** Após criar um template, não há como visualizá-lo, editá-lo ou apagá-lo na mesma tela. A lista de templates existentes precisa ser rolada e encontrada, sem estado visual claro.

**Redesign esperado — SettingsPage > aba Templates:**

```
┌─────────────────────────────────────────────────────┐
│  Templates de prompt                                │
│                                                     │
│  [+ Novo template]  ← botão no topo, abre form     │
│                       colapsável abaixo             │
├─────────────────────────────────────────────────────┤
│  Seus templates (3)                                 │
│                                                     │
│  ┌─────────────────────────────────────────────┐   │
│  │ /analisar-csv   Analisar CSV         padrão │   │
│  │ Analise o arquivo {arquivo} e…              │   │
│  │                      [Editar]  [Excluir]    │   │
│  ├─────────────────────────────────────────────┤   │
│  │ /resumir-pdf    Resumir PDF          padrão │   │
│  │ Resuma {documento} em tópicos…              │   │
│  │                      [Editar]  [Excluir]    │   │
│  └─────────────────────────────────────────────┘   │
│                                                     │
│  ┌── Novo template ──────────────────────────────┐  │
│  │ Atalho:          [analisar-csv          ]     │  │
│  │ Nome de exibição:[Analisar CSV          ]     │  │
│  │ Prompt:          [                      ]     │  │
│  │                  [Criar template]             │  │
│  └───────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────┘
```

**Comportamento:**
- A lista de templates vem **acima** do formulário de criação, com estado vazio bem comunicado ("Você ainda não tem templates. Crie um abaixo.").
- Cada linha da lista mostra: atalho (`/slug`), nome de exibição, badge "padrão" se `is_default = true`, preview truncado do prompt, e botões **Editar** / **Excluir**.
- Clicar em **Editar** expande inline os campos editáveis (nome de exibição e prompt) diretamente na linha, sem abrir modal.
- Clicar em **Excluir** em template padrão exibe aviso: "Este é um template padrão. Tem certeza?" e remove após confirmação.
- O formulário de criação fica **colapsado** por padrão (mostrado apenas quando o usuário clica em "+ Novo template").
- Variáveis detectadas no conteúdo são exibidas como chips abaixo do campo de prompt: `{arquivo}` `{documento}`.

---

## Requirements (revisados)

### Slash trigger
- `R1` — Digitar `/` em qualquer posição do texto (não só valor completo) dispara o autocomplete.
- `R2` — O menu exibe os templates do usuário filtrados pelo texto após `/`.
- `R3` — Sem templates cadastrados, o menu exibe mensagem "Nenhum template encontrado" + link para Settings.
- `R4` — Templates padrão já estão disponíveis ao abrir o chat pela primeira vez (verificação no login, não só no cadastro).

### Formulário de criação
- `R5` — Campo **Atalho** com placeholder e texto de ajuda; validação de slug em tempo real com feedback visual.
- `R6` — Campo **Nome de exibição** pode ser omitido e gerado automaticamente a partir do atalho.
- `R7` — Campo **Prompt** com placeholder de exemplo com variável.
- `R8` — Preview das variáveis detectadas atualiza em tempo real abaixo do campo.

### Gerenciamento de templates existentes
- `R9` — Lista de templates visível acima do formulário de criação.
- `R10` — Edição inline sem modal; salva com `PUT /api/templates/:id`.
- `R11` — Exclusão com confirmação para templates padrão.
- `R12` — Estado vazio com mensagem orientadora.
- `R13` — Badge visual distingue templates padrão de templates do usuário.

---

## Out of scope

- Compartilhamento de templates entre usuários.
- Importação/exportação de templates em JSON.
- Ordenação manual (drag-and-drop).
