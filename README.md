# Logos AI - Guia de execucao

Aplicacao web academica para chat conversacional com IA, envio de arquivos, historico de conversas, geracao de dashboards a partir de dados e integracoes opcionais com Metabase e ferramentas de busca web.

Este guia foi escrito para uma execucao local do projeto em uma maquina nova, como a maquina do professor avaliador.

## Visao geral

O repositorio tem quatro servicos:

```text
TCC/
  backend/   API Fastify + TypeScript + PostgreSQL
  frontend/  React + TypeScript + Vite
  agents/    Servico Python FastAPI (graficos, busca web, clima, browser, imagens)
  docker-compose.yml
```

URLs dos servicos:

- Frontend:  http://localhost:5173
- Backend:   http://localhost:3001
- Agentes:   http://localhost:8001
- PostgreSQL: localhost:5432

---

## Execucao com Docker (recomendado)

Esta e a forma mais simples para rodar o projeto. Requer apenas Docker Desktop instalado.

### Pre-requisitos

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (inclui Docker e Docker Compose)
- Uma chave de API de IA (Groq, OpenRouter ou Ollama local)

Para verificar:

```bash
docker --version
docker compose version
```

### 1. Clonar o repositorio

```bash
git clone <url-do-repositorio>
cd TCC
```

### 2. Configurar variaveis de ambiente

Crie os arquivos `.env` a partir dos exemplos:

No Linux/macOS:
```bash
cp backend/.env.example backend/.env
cp agents/.env.example agents/.env
cp frontend/.env.example frontend/.env
```

No Windows PowerShell:
```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item agents\.env.example agents\.env
Copy-Item frontend\.env.example frontend\.env
```

Abra `backend/.env` e preencha pelo menos a chave do provedor de IA.

#### Configuracao minima para Groq (recomendado)

```env
AI_PROVIDER=groq
GROQ_API_KEY=sua_chave_da_groq_aqui
```

#### Configuracao para OpenRouter

```env
AI_PROVIDER=openrouter
OPENROUTER_API_KEY=sua_chave_do_openrouter_aqui
```

#### Configuracao para Ollama local

```env
AI_PROVIDER=ollama
OLLAMA_BASE_URL=http://host.docker.internal:11434/v1
OLLAMA_MODEL=llama3.1:8b
OLLAMA_API_KEY=ollama
```

> **Nota:** Com Ollama e Docker, use `host.docker.internal` no lugar de `127.0.0.1` para que o container alcance o Ollama rodando na maquina host.

### 3. Subir todos os servicos

Na raiz do projeto:

```bash
docker compose up --build
```

O Docker vai construir as imagens e iniciar todos os servicos. Na primeira vez pode demorar alguns minutos para baixar as dependencias.

Para rodar em segundo plano:

```bash
docker compose up --build -d
```

Para ver os logs depois:

```bash
docker compose logs -f
```

### 4. Verificar se esta funcionando

Aguarde os servicos iniciarem e acesse:

- Backend health check: http://localhost:3001/health → deve retornar `{ "status": "ok" }`
- Agents health check: http://localhost:8001/health → deve retornar `{ "status": "ok" }`
- Frontend: http://localhost:5173

### 5. Primeiro uso

1. Acesse http://localhost:5173
2. Crie uma conta na tela de cadastro
3. Entre com o usuario criado
4. Crie ou abra um chat
5. Envie uma pergunta simples para validar a conexao com a IA
6. Para testar arquivos, anexe um CSV, XLSX, PDF, TXT, JSON ou imagem

Limites de upload:

- Ate 5 arquivos por mensagem
- Ate 10 MB por arquivo
- Extensoes: `.txt`, `.md`, `.pdf`, `.png`, `.jpg`, `.jpeg`, `.csv`, `.xlsx`, `.xlsb`, `.xls`, `.json`, `.parquet`

### 6. Parar os servicos

```bash
docker compose down
```

Para apagar tambem os dados do banco:

```bash
docker compose down -v
```

Use `-v` apenas se quiser zerar completamente o banco de dados.

---

## Execucao manual (alternativa sem Docker)

Use esta opcao somente se preferir rodar sem Docker ou se quiser desenvolver com hot-reload nativo.

### Pre-requisitos

- Node.js 22.x ou superior (com npm)
- Python 3.11 ou superior (com `venv` e `pip`)
- Docker Desktop (apenas para o PostgreSQL)
- Uma chave de API de IA

Para verificar:

```bash
node -v
npm -v
python3 --version
docker --version
```

### 1. Clonar e configurar `.env`

Mesmo processo descrito na secao Docker acima (passos 1 e 2).

### 2. Subir o PostgreSQL

```bash
docker compose up -d postgres
```

### 3. Instalar dependencias

Backend:
```bash
cd backend && npm install && cd ..
```

Frontend:
```bash
cd frontend && npm install && cd ..
```

Agentes Python:
```bash
cd agents
python3 -m venv .venv
source .venv/bin/activate        # Linux/macOS
# ou: .venv\Scripts\Activate.ps1  # Windows PowerShell
pip install -r requirements.txt
cd ..
```

### 4. Iniciar os servicos (3 terminais)

**Terminal 1 — Backend:**
```bash
cd backend && npm run dev
```

**Terminal 2 — Agentes Python:**
```bash
cd agents
source .venv/bin/activate
uvicorn app:app --host 0.0.0.0 --port 8001
```

**Terminal 3 — Frontend:**
```bash
cd frontend && npm run dev
```

### 5. Parar

`Ctrl+C` em cada terminal e depois:
```bash
docker compose down
```

---

## Variaveis de ambiente

### `backend/.env`

Variaveis completas em `backend/.env.example`.

Obrigatorias:

| Variavel | Descricao |
|---|---|
| `PORT` | Porta do backend. Padrao: `3001` |
| `DATABASE_URL` | String de conexao com o PostgreSQL |
| `JWT_SECRET` | Segredo para assinar tokens de login |
| `AI_PROVIDER` | `groq`, `openrouter` ou `ollama` |
| `GROQ_API_KEY` ou `OPENROUTER_API_KEY` | Chave do provedor escolhido |

Opcionais (integrações extras):

- `METABASE_SITE_URL`, `METABASE_API_KEY`, `METABASE_SECRET_KEY` — integracao com Metabase
- `WEB_SEARCH_PROVIDER`, `BRAVE_SEARCH_API_KEY`, `TAVILY_API_KEY` — busca web
- `AGENT_*_ENABLED` — ativa cada agente Python especializado

> **Com Docker:** as variaveis `DATABASE_URL`, `CORS_ORIGIN` e as URLs dos agentes (`*_AGENT_BASE_URL`) sao sobrescritas automaticamente pelo `docker-compose.yml`. Voce nao precisa ajusta-las manualmente.

### `agents/.env`

Variaveis completas em `agents/.env.example`.

Principais:

| Variavel | Descricao |
|---|---|
| `GROQ_API_KEY` | Chave Groq para o servico de agentes |
| `OPENROUTER_API_KEY` | Alternativa ao Groq |
| `WEB_SEARCH_PROVIDER`, `BRAVE_SEARCH_API_KEY` | Busca web opcional |

### `frontend/.env`

```env
VITE_API_URL=http://localhost:3001
```

> **Com Docker:** este valor e passado como argumento de build no `docker-compose.yml`. Voce nao precisa editar o arquivo.

---

## Problemas comuns

### Servicos nao sobem com Docker

Veja os logs para identificar o problema:

```bash
docker compose logs backend
docker compose logs agents
docker compose logs frontend
```

### Backend nao conecta ao banco (execucao manual)

Verifique se o PostgreSQL esta rodando:

```bash
docker compose ps
```

Confirme em `backend/.env`:

```env
DATABASE_URL=postgres://postgres:postgres@localhost:5432/logos_ai
DATABASE_SSL=false
```

### Chat retorna erro de chave de IA

Confirme que `AI_PROVIDER` bate com a chave preenchida:

- `AI_PROVIDER=groq` → precisa de `GROQ_API_KEY`
- `AI_PROVIDER=openrouter` → precisa de `OPENROUTER_API_KEY`
- `AI_PROVIDER=ollama` → precisa de `OLLAMA_BASE_URL` e `OLLAMA_MODEL`

Reinicie o backend ou reconstrua o container apos alterar `.env`.

### Porta ja esta em uso (execucao manual)

```bash
# macOS/Linux
lsof -i :5173
lsof -i :3001
lsof -i :8001
kill -9 <PID>
```

### Ollama local nao responde (execucao manual)

```bash
ollama serve
ollama pull llama3.1:8b
curl http://127.0.0.1:11434/api/tags
```

### Erro de CORS no navegador

Com execucao manual, confirme:

```env
# backend/.env
CORS_ORIGIN=http://localhost:5173

# frontend/.env
VITE_API_URL=http://localhost:3001
```

### Mudancas no `.env` nao surtiram efeito

Os arquivos `.env` sao lidos na inicializacao. Com Docker, reconstrua:

```bash
docker compose up --build
```

Com execucao manual, reinicie os processos.

---

## Autor

Joao Paulo Souza Dare da Silva
Sistemas de Informacao - UFLA
