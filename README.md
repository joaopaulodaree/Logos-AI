# Logos AI - Guia de execucao local

Aplicacao web academica para chat conversacional com IA, envio de arquivos, historico de conversas, geracao de dashboards a partir de dados e integracoes opcionais com Metabase e ferramentas de busca web.

Este guia foi escrito para uma execucao local do projeto em uma maquina nova, como a maquina do professor avaliador.

## Visao geral

O repositorio tem dois projetos Node separados:

```text
TCC/
  backend/    API Fastify + TypeScript + PostgreSQL
  frontend/   React + TypeScript + Vite
  docker-compose.yml
  README.md
```

Servicos locais usados:

- Frontend: http://localhost:5173
- Backend: http://localhost:3001
- PostgreSQL: localhost:5432

## Pre-requisitos

Instale antes de rodar:

- Git.
- Node.js compativel com o projeto. Recomendado: Node 24.x. Minimo aceito pelas dependencias atuais: Node 20.19.0, Node 22.13.0 ou superior.
- npm, instalado junto com o Node.
- Docker Desktop, para subir o PostgreSQL local via `docker compose`.
- Uma chave de IA para conversar com o modelo:
  - Groq, recomendado para a configuracao padrao; ou
  - OpenRouter, se preferir usar outro provedor.

Para conferir as versoes:

```bash
node -v
npm -v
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
```

No Linux/macOS/Git Bash:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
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

## 4. Instalar dependencias

O backend e o frontend possuem `package.json` separados. Rode os comandos nos dois diretorios.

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

Volte para a raiz se quiser:

```bash
cd ..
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

## 6. Rodar o frontend

Em outro terminal, dentro de `frontend/`:

```bash
npm run dev
```

O Vite deve mostrar uma URL parecida com:

```text
http://localhost:5173
```

Abra essa URL no navegador. Se o backend tambem estiver rodando, a aplicacao conseguira cadastrar usuario, autenticar e conversar com a IA.

## 7. Primeiro uso da aplicacao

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
- `AI_PROVIDER`: `groq` ou `openrouter`.
- `GROQ_API_KEY`, `OPENROUTER_API_KEY` ou `AI_API_KEY`: chave do provedor de IA escolhido.

Opcionais:

- `CORS_ORIGIN`: origem permitida para o frontend, normalmente `http://localhost:5173`.
- `AI_BASE_URL` e `AI_MODEL`: sobrescrevem URL/modelo de forma generica.
- `GROQ_BASE_URL` e `GROQ_MODEL`: sobrescrevem configuracao da Groq.
- `OPENROUTER_BASE_URL`, `OPENROUTER_MODEL`, `OPENROUTER_SITE_URL`, `OPENROUTER_APP_NAME`: configuracoes especificas do OpenRouter.
- `METABASE_SITE_URL`, `METABASE_API_KEY`, `METABASE_SECRET_KEY`, `METABASE_EMBED_EXP_SECONDS`: integracao com Metabase.
- `WEB_SEARCH_PROVIDER`, `BRAVE_SEARCH_API_KEY`, `TAVILY_API_KEY`: busca web via Brave ou Tavily.
- `WEB_FETCH_TIMEOUT_MS`, `WEB_EXTRACT_MAX_CHARS`, `WEB_EXTRACT_MAX_BYTES`, `WEB_USER_AGENT`: limites e identificacao da ferramenta de extracao web.
- `GENERATED_DASHBOARD_ARTIFACT_TTL_HOURS`: tempo de vida, em horas, para artefatos temporarios de dashboard.

### Frontend: `frontend/.env`

```env
VITE_API_URL=http://localhost:3001
```

Essa URL deve apontar para o backend. Se mudar a porta do backend, ajuste tambem o frontend.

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

Depois de alterar `.env`, reinicie o backend.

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

