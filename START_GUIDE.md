# Scripts de Inicializacao - TCC

> **Avaliador:** se quiser rodar o projeto de forma simples, use Docker. Veja o `README.md` — basta um `docker compose up --build`.
>
> Este guia e voltado para desenvolvimento local sem Docker.

## Componentes

- **Frontend** (Vite + React) — porta 5173
- **Backend** (TypeScript + Fastify) — porta 3001
- **Agentes Python** (FastAPI) — porta 8001

## Formas de usar (sem Docker)

### Com npm

```bash
npm start
```

Instala `concurrently` na raiz e inicia os tres servicos em paralelo.

### Com Bash (Linux/macOS)

```bash
./start.sh
```

Opcoes:

```bash
./start.sh --help
./start.sh --skip-frontend
./start.sh --skip-backend
./start.sh --skip-agents
```

## Pre-requisitos

**Node.js (backend e frontend):**

```bash
cd frontend && npm install
cd ../backend && npm install
```

**Python (agentes):**

```bash
cd agents
python3 -m venv .venv
source .venv/bin/activate       # Linux/macOS
# ou: .venv\Scripts\Activate.ps1  # Windows PowerShell
pip install -r requirements.txt
```

## Endpoints

| Servico  | URL                    |
|----------|------------------------|
| Frontend | http://localhost:5173  |
| Backend  | http://localhost:3001  |
| Agentes  | http://localhost:8001  |

## Parar os servicos

`Ctrl+C` no terminal. Com Bash, todos os processos sao encerrados juntos.

## Troubleshooting

### Porta ja em uso

```bash
# macOS/Linux
lsof -i :5173
lsof -i :3001
lsof -i :8001
kill -9 <PID>
```

### "Permission denied" no start.sh

```bash
chmod +x start.sh
```

### Python venv nao encontrado

```bash
cd agents
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```
