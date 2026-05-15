# 🚀 Scripts de Inicialização - TCC

Este diretório contém scripts para iniciar todos os componentes da aplicação de forma simples.

## 📋 Componentes

- **Frontend** (Vite + React) - Porta 5173
- **Backend** (TypeScript + Fastify) - Porta 3000  
- **Agentes Python** (FastAPI) - Porta 8001

## 🎯 Formas de Usar

### 1️⃣ Com npm (Recomendado - Node.js)

```bash
npm start
```

Ou instale as dependências primeiro:
```bash
npm install  # Instala concurrently (opcional, apenas documentação)
npm start
```

**Vantagens:**
- Mais moderno e portável
- Funciona em Windows, macOS e Linux
- Suporta hot-reload em todos os serviços

### 2️⃣ Com Bash (Linux/macOS)

```bash
./start.sh
```

**Opções do script bash:**
```bash
./start.sh --help                # Mostra ajuda
./start.sh --skip-frontend       # Inicia sem o frontend
./start.sh --skip-backend        # Inicia sem o backend
./start.sh --skip-agents         # Inicia sem os agentes Python
```

Exemplo:
```bash
./start.sh --skip-frontend  # Só backend + agentes
```

## 📍 Endpoints Após Iniciar

Uma vez que os serviços estejam rodando, acesse:

| Componente | URL | Descrição |
|-----------|-----|----------|
| Frontend | http://localhost:5173 | Interface web (Vite Dev Server) |
| Backend | http://localhost:3000 | API REST (Fastify) |
| Agentes | http://localhost:8001 | API FastAPI + Docs em `/docs` |

## ⏹️ Parar os Serviços

Pressione `Ctrl+C` em seu terminal. Todos os serviços serão parados automaticamente.

## 🐍 Requisitos Python

Certifique-se de ter um ambiente virtual em `agents/.venv`:

```bash
cd agents

# Se não tiver o venv, crie um
python -m venv .venv

# Ative o venv
source .venv/bin/activate  # macOS/Linux
# ou
.venv\Scripts\activate     # Windows

# Instale as dependências
pip install -e .
```

## 📦 Requisitos Node.js

Certifique-se de ter as dependências instaladas em cada diretório:

```bash
# Frontend
cd frontend
npm install

# Backend
cd backend
npm install

# Raiz (opcional, só para documentação)
cd ..
npm install
```

## 🔍 Troubleshooting

### "Porta já está em uso"
Se alguma porta já estiver em uso, você pode:

1. **Iniciar apenas um serviço** (bash):
   ```bash
   ./start.sh --skip-frontend --skip-agents  # Só backend
   ```

2. **Mudar as portas** manualmente na config de cada serviço

3. **Matar processos** que estão usando a porta:
   ```bash
   # macOS/Linux
   lsof -i :5173  # Frontend
   lsof -i :3000  # Backend
   lsof -i :8001  # Agentes
   
   kill -9 <PID>
   ```

### "Permission denied" no start.sh
```bash
chmod +x start.sh
./start.sh
```

### Python venv não encontrado
```bash
cd agents
python -m venv .venv
source .venv/bin/activate
pip install -e .
```

## 🎨 Features

✅ Inicia todos os 3 serviços em paralelo  
✅ Hot-reload habilitado em todos os serviços  
✅ Logs coloridos e informativos  
✅ Suporta Ctrl+C para parar tudo de uma vez  
✅ Compatível com Windows, macOS e Linux  
✅ Opções de skip para iniciar seletivamente  

## 📝 Notas

- Os logs são exibidos em tempo real no terminal
- Cada serviço roda com hot-reload ativado
- Pressione `Ctrl+C` para parar todos os serviços de forma segura
- Os scripts assumem que npm/node e python estão no PATH
