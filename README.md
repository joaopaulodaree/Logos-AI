# Logos AI - Guia de execucao local

Aplicacao web academica para chat conversacional com IA, envio de arquivos, historico de conversas, geracao de dashboards a partir de dados e integracoes opcionais com Metabase e ferramentas de busca web.

Este guia foi escrito para uma execucao local do projeto em uma maquina nova, como a maquina do professor avaliador.

## Visao geral

O repositorio tem dois projetos Node separados e um servico Python para geracao de graficos:

```text
TCC/
  backend/              API Fastify + TypeScript + PostgreSQL
  frontend/             React + TypeScript + Vite
  agents/plot_service/  Servico Python FastAPI para graficos
  docker-compose.yml
  README.md
```

Servicos locais usados:

- Frontend: http://localhost:5173
- Backend: http://localhost:3001
- Plot agent Python: http://localhost:8000
- PostgreSQL: localhost:5432

## Pre-requisitos

Instale antes de rodar:

- Git.
- Node.js compativel com o projeto. Recomendado: Node 24.x. Minimo aceito pelas dependencias atuais: Node 20.19.0, Node 22.13.0 ou superior.
- npm, instalado junto com o Node.
- Python 3.11 ou superior, com `venv` e `pip`.
- Docker Desktop, para subir o PostgreSQL local via `docker compose`.
- Uma chave de IA para conversar com o modelo:
  - Groq, recomendado para a configuracao padrao; ou
  - OpenRouter, se preferir usar outro provedor; ou
  - Ollama local, se preferir rodar modelo local.

Para conferir as versoes:

```bash
node -v
npm -v
python3 --version
docker --version
docker compose version
```

## 1. Clonar o repositorio

```bash
git clone <url-do-repositorio>
cd TCC
```

Substitua `<url-do-repositorio>` pela URL real do GitHub ou do arquivo entregue.

## 2. Configurar o PostgreSQL local

O projeto ja tem um `docker-compose.yml` com um PostgreSQL pronto para desenvolvimento.

Na raiz do projeto:

```bash
docker compose up -d postgres
```

Para verificar se o container subiu:

```bash
docker compose ps
```

O banco criado pelo Docker usa:

- Usuario: `postgres`
- Senha: `postgres`
- Database: `logos_ai`
- Porta local: `5432`

As tabelas sao criadas automaticamente quando o backend inicia. Nao ha comando manual de migracao para rodar.

## 3. Configurar variaveis de ambiente

Crie os arquivos `.env` a partir dos exemplos.

No Windows PowerShell:

```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
Copy-Item agents\plot_service\.env.example agents\plot_service\.env
```

No Linux/macOS/Git Bash:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
cp agents/plot_service/.env.example agents/plot_service/.env
```

Depois, abra `backend/.env` e preencha pelo menos a chave do provedor de IA.

### Configuracao minima recomendada para Groq

```env
AI_PROVIDER=groq
GROQ_API_KEY=sua_chave_da_groq_aqui
GROQ_MODEL=meta-llama/llama-4-scout-17b-16e-instruct
```

Tambem pode usar `AI_API_KEY` no lugar de `GROQ_API_KEY`, mas `GROQ_API_KEY` deixa mais claro qual provedor esta sendo usado.

### Opcao com OpenRouter

No `backend/.env`, altere:

```env
AI_PROVIDER=openrouter
OPENROUTER_API_KEY=sua_chave_do_openrouter_aqui
OPENROUTER_MODEL=qwen/qwen3.5-9b
```

As variaveis de Metabase e busca web sao opcionais. O chat principal funciona sem elas, mas as ferramentas de Metabase e busca externa so funcionam quando suas chaves forem preenchidas.

O backend chama o servico Python de graficos em `PLOT_AGENT_BASE_URL`. O valor padrao local e `http://localhost:8000`, igual ao comando recomendado neste guia.

### Opcao com Ollama local

No `backend/.env`, altere:

```env
AI_PROVIDER=ollama
OLLAMA_BASE_URL=http://127.0.0.1:11434/v1
OLLAMA_MODEL=llama3.1:8b
OLLAMA_API_KEY=ollama
```

`OLLAMA_API_KEY` e opcional em termos do servidor Ollama, mas o SDK OpenAI compativel do backend espera um valor; mantenha `ollama`.

## 4. Instalar dependencias

O backend e o frontend possuem `package.json` separados. Os agentes Python compartilham ambiente em `agents/` e o codigo sensivel fica em subpastas como `agents/plot_service`.

Backend:

```bash
cd backend
npm install
```

Frontend:

```bash
cd ../frontend
npm install
```

Agentes Python (ambiente compartilhado):

```bash
cd ../agents
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
```

No Windows PowerShell, ative o ambiente Python com:

```powershell
cd ..\agents
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

Volte para a raiz se quiser:

```bash
cd ../..
```

## 5. Rodar o backend

Em um terminal, dentro de `backend/`:

```bash
npm run dev
```

Saida esperada:

```text
PostgreSQL database initialized
Backend running on http://localhost:3001
```

Para testar rapidamente:

```bash
curl http://localhost:3001/health
```

No Windows PowerShell, se `curl` nao estiver disponivel:

```powershell
Invoke-RestMethod http://localhost:3001/health
```

Resposta esperada:

```json
{ "status": "ok" }
```

## 6. Rodar o plot agent Python

Em outro terminal, dentro de `agents/plot_service/`, com a virtualenv `agents/.venv` ativa:

```bash
uvicorn app:app --host 0.0.0.0 --port 8000
```

Para testar rapidamente:

```bash
curl http://localhost:8000/health
```

Resposta esperada:

```json
{ "status": "ok" }
```

No MVP, o `docker-compose.yml` sobe apenas o PostgreSQL. O plot agent Python continua manual e precisa ficar rodando em um terminal separado para a ferramenta de graficos do backend funcionar.

## 7. Rodar o frontend

Em outro terminal, dentro de `frontend/`:

```bash
npm run dev
```

O Vite deve mostrar uma URL parecida com:

```text
http://localhost:5173
```

Abra essa URL no navegador. Se o backend tambem estiver rodando, a aplicacao conseguira cadastrar usuario, autenticar e conversar com a IA.

## 8. Primeiro uso da aplicacao

1. Acesse http://localhost:5173.
2. Crie uma conta na tela de cadastro.
3. Entre com o usuario criado.
4. Crie ou abra um chat.
5. Envie uma pergunta simples para validar a conexao com a IA.
6. Para testar arquivos, anexe um CSV, XLSX, PDF, TXT, JSON ou imagem aceita pelo sistema.

Limites atuais de upload:

- Ate 5 arquivos por mensagem.
- Ate 10 MB por arquivo.
- Extensoes aceitas incluem `.txt`, `.md`, `.pdf`, `.png`, `.jpg`, `.jpeg`, `.csv`, `.xlsx`, `.xlsb`, `.xls`, `.json` e `.parquet`.

## Variaveis de ambiente

### Backend: `backend/.env`

As variaveis completas estao em `backend/.env.example`.

Obrigatorias para a execucao local basica:

- `PORT`: porta do backend. Padrao local: `3001`.
- `DATABASE_URL`: conexao com PostgreSQL.
- `JWT_SECRET`: segredo usado para assinar tokens de login.
- `AI_PROVIDER`: `groq`, `openrouter` ou `ollama`.
- `GROQ_API_KEY`, `OPENROUTER_API_KEY` ou `AI_API_KEY`: chave do provedor de IA remoto escolhido.

Opcionais:

- `CORS_ORIGIN`: origem permitida para o frontend, normalmente `http://localhost:5173`.
- `AI_BASE_URL` e `AI_MODEL`: sobrescrevem URL/modelo de forma generica.
- `GROQ_BASE_URL` e `GROQ_MODEL`: sobrescrevem configuracao da Groq.
- `OPENROUTER_BASE_URL`, `OPENROUTER_MODEL`, `OPENROUTER_SITE_URL`, `OPENROUTER_APP_NAME`: configuracoes especificas do OpenRouter.
- `OLLAMA_API_KEY`, `OLLAMA_BASE_URL`, `OLLAMA_MODEL`: configuracoes do Ollama local.
- `METABASE_SITE_URL`, `METABASE_API_KEY`, `METABASE_SECRET_KEY`, `METABASE_EMBED_EXP_SECONDS`: integracao com Metabase.
- `WEB_SEARCH_PROVIDER`, `BRAVE_SEARCH_API_KEY`, `TAVILY_API_KEY`: busca web via Brave ou Tavily.
- `WEB_FETCH_TIMEOUT_MS`, `WEB_EXTRACT_MAX_CHARS`, `WEB_EXTRACT_MAX_BYTES`, `WEB_USER_AGENT`: limites e identificacao da ferramenta de extracao web.
- `AGENT_WEB_ENABLED`, `AGENT_WEB_FALLBACK_LEGACY`, `WEB_AGENT_BASE_URL`, `WEB_AGENT_TIMEOUT_MS`: roteamento opcional de `web_search`/`web_extract` para especialista Python com fallback legado.
- `AGENT_IMAGE_WEB_DELEGATION_ENABLED`, `AGENT_IMAGE_WEB_FALLBACK_LEGACY`: permite ao fluxo de `image_search` delegar evidencias web ao especialista de busca web.
- `AGENT_IMAGE_ENABLED`, `AGENT_IMAGE_FALLBACK_LEGACY`, `IMAGE_AGENT_BASE_URL`, `IMAGE_AGENT_TIMEOUT_MS`: roteamento opcional do `image_search` para especialista Python dedicado, com fallback para a implementacao TypeScript.
- `AGENT_BROWSER_ENABLED`, `AGENT_BROWSER_FALLBACK_LEGACY`, `BROWSER_AGENT_BASE_URL`, `BROWSER_AGENT_TIMEOUT_MS`: roteamento opcional da tool `open_browser` para especialista Python, com fallback para o comportamento legado.
- `AGENT_WEATHER_ENABLED`, `AGENT_WEATHER_FALLBACK_LEGACY`, `WEATHER_AGENT_BASE_URL`, `WEATHER_AGENT_TIMEOUT_MS`: roteamento opcional da tool `get_weather` para especialista Python, com fallback para o comportamento legado.
- `PLOT_AGENT_BASE_URL`: URL base do servico Python de graficos. Padrao local: `http://localhost:8000`.
- `PLOT_AGENT_TIMEOUT_MS`: timeout das chamadas do backend para o plot agent. Padrao local: `30000`.
- `GENERATED_DASHBOARD_ARTIFACT_TTL_HOURS`: tempo de vida, em horas, para artefatos temporarios de dashboard.

### Frontend: `frontend/.env`

```env
VITE_API_URL=http://localhost:3001
```

Essa URL deve apontar para o backend. Se mudar a porta do backend, ajuste tambem o frontend.

### Plot agent Python: `agents/plot_service/.env`

As variaveis completas estao em `agents/plot_service/.env.example`.

- `PLOT_AGENT_HOST` e `PLOT_AGENT_PORT`: host e porta usados ao iniciar o Uvicorn manualmente.
- `PLOT_AGENT_PROVIDER`: provedor de modelo planejado para o cliente do agente.
- `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL`: configuracao OpenAI ou endpoint compativel.
- `GROQ_API_KEY`, `GROQ_BASE_URL`, `GROQ_MODEL`: configuracao Groq.
- `OPENROUTER_API_KEY`, `OPENROUTER_BASE_URL`, `OPENROUTER_MODEL`, `OPENROUTER_SITE_URL`, `OPENROUTER_APP_NAME`: configuracao OpenRouter.
- `OLLAMA_API_KEY`, `OLLAMA_BASE_URL`, `OLLAMA_MODEL`: configuracao Ollama local (OpenAI compativel).

## Scripts uteis

Backend:

```bash
cd backend
npm run dev
npm run build
npm test
npm run test:generate-dashboard
```

Frontend:

```bash
cd frontend
npm run dev
npm run build
npm run lint
npm test
```

## Parar o projeto

Pare os servidores `npm run dev` com `Ctrl+C` nos terminais.

Para parar o PostgreSQL:

```bash
docker compose down
```

Para apagar tambem os dados do banco local:

```bash
docker compose down -v
```

Use `-v` apenas se quiser zerar o banco.

## Problemas comuns

### Backend nao conecta ao banco

Verifique se o PostgreSQL esta rodando:

```bash
docker compose ps
```

Confirme se `backend/.env` tem:

```env
DATABASE_URL=postgres://postgres:postgres@localhost:5432/logos_ai
DATABASE_SSL=false
```

### Porta 3001 ou 5173 ocupada

Altere `PORT` no `backend/.env`. Se mudar o backend para outra porta, altere `VITE_API_URL` no `frontend/.env`.

### Chat retorna erro de chave de IA

Confirme se `AI_PROVIDER` corresponde a chave preenchida:

- `AI_PROVIDER=groq` usa `GROQ_API_KEY` ou `AI_API_KEY`.
- `AI_PROVIDER=openrouter` usa `OPENROUTER_API_KEY` ou `AI_API_KEY`.
- `AI_PROVIDER=ollama` usa `OLLAMA_BASE_URL` + `OLLAMA_MODEL`. `OLLAMA_API_KEY` pode ficar como `ollama`.

Depois de alterar `.env`, reinicie o backend.

### Ollama local nao responde

Suba servidor Ollama:

```bash
ollama serve
```

Em outro terminal, baixe modelo escolhido:

```bash
ollama pull llama3.1:8b
```

Teste endpoint compativel:

```bash
curl http://127.0.0.1:11434/api/tags
curl http://127.0.0.1:11434/v1/models
```

Se ambos responderem, reinicie backend e teste chat novamente.

### Erro de CORS no navegador

Confirme:

```env
CORS_ORIGIN=http://localhost:5173
VITE_API_URL=http://localhost:3001
```

Depois reinicie backend e frontend.

### Mudancas no `.env` nao surtiram efeito

Os arquivos `.env` sao lidos na inicializacao. Sempre reinicie o processo depois de alterar variaveis.

## Validacao rapida antes da demonstracao

Com PostgreSQL, backend e frontend rodando:

1. Abra http://localhost:3001/health e confirme `{ "status": "ok" }`.
2. Abra http://localhost:5173.
3. Cadastre um usuario novo.
4. Envie uma mensagem simples no chat.
5. Se for demonstrar dashboards, anexe um CSV ou XLSX pequeno e peca um grafico.

## Autor

Joao Paulo Souza Dare da Silva  
Sistemas de Informacao - UFLA
