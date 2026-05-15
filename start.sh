#!/bin/bash

# Script para iniciar frontend, backend e agentes Python em paralelo
# Uso: ./start.sh [--help]

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FRONTEND_DIR="$SCRIPT_DIR/frontend"
BACKEND_DIR="$SCRIPT_DIR/backend"
AGENTS_DIR="$SCRIPT_DIR/agents"

# Cores para output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# PIDs dos processos iniciados
declare -a PIDS

# Função para exibir ajuda
show_help() {
    cat << EOF
Uso: ./start.sh [opções]

Opções:
  --help, -h      Mostra esta mensagem de ajuda
  --skip-frontend Inicia sem o frontend
  --skip-backend  Inicia sem o backend
  --skip-agents   Inicia sem os agentes Python

Exemplo:
  ./start.sh                    # Inicia tudo
  ./start.sh --skip-frontend    # Inicia backend e agentes

Para parar todos os serviços: pressione Ctrl+C
EOF
}

# Parse argumentos
SKIP_FRONTEND=false
SKIP_BACKEND=false
SKIP_AGENTS=false

while [[ $# -gt 0 ]]; do
    case $1 in
        --help|-h)
            show_help
            exit 0
            ;;
        --skip-frontend)
            SKIP_FRONTEND=true
            shift
            ;;
        --skip-backend)
            SKIP_BACKEND=true
            shift
            ;;
        --skip-agents)
            SKIP_AGENTS=true
            shift
            ;;
        *)
            echo "Opção desconhecida: $1"
            show_help
            exit 1
            ;;
    esac
done

# Função para limpar (mata todos os processos filhos)
cleanup() {
    echo -e "\n${YELLOW}Parando todos os serviços...${NC}"
    for pid in "${PIDS[@]}"; do
        if kill -0 "$pid" 2>/dev/null; then
            kill "$pid" 2>/dev/null || true
        fi
    done
    wait "${PIDS[@]}" 2>/dev/null || true
    echo -e "${GREEN}Todos os serviços foram parados.${NC}"
    exit 0
}

# Trap para Ctrl+C
trap cleanup SIGINT SIGTERM

# Exibe header
echo -e "${BLUE}"
cat << "EOF"
╔════════════════════════════════════════════╗
║        Iniciando TCC Services...           ║
╚════════════════════════════════════════════╝
EOF
echo -e "${NC}"

# Inicia Frontend (Vite + React)
if [ "$SKIP_FRONTEND" = false ]; then
    echo -e "${GREEN}▶ Iniciando Frontend (Vite)...${NC}"
    cd "$FRONTEND_DIR"
    npm run dev > /tmp/tcc-frontend.log 2>&1 &
    FRONTEND_PID=$!
    PIDS+=($FRONTEND_PID)
    echo -e "${GREEN}  ✓ Frontend iniciado (PID: $FRONTEND_PID)${NC}"
fi

# Inicia Backend (TypeScript + Fastify)
if [ "$SKIP_BACKEND" = false ]; then
    echo -e "${GREEN}▶ Iniciando Backend (Fastify)...${NC}"
    cd "$BACKEND_DIR"
    npm run dev > /tmp/tcc-backend.log 2>&1 &
    BACKEND_PID=$!
    PIDS+=($BACKEND_PID)
    echo -e "${GREEN}  ✓ Backend iniciado (PID: $BACKEND_PID)${NC}"
fi

# Inicia Agentes Python (FastAPI)
if [ "$SKIP_AGENTS" = false ]; then
    echo -e "${GREEN}▶ Iniciando Agentes Python (FastAPI)...${NC}"
    cd "$AGENTS_DIR"
    
    # Verifica se há virtual environment
    if [ -d ".venv" ]; then
        source .venv/bin/activate
    fi
    
    python -m uvicorn app:app --reload --port 8001 > /tmp/tcc-agents.log 2>&1 &
    AGENTS_PID=$!
    PIDS+=($AGENTS_PID)
    echo -e "${GREEN}  ✓ Agentes Python iniciados (PID: $AGENTS_PID)${NC}"
fi

# Aguarda inicialização
sleep 2

# Exibe status
echo -e "\n${BLUE}════════════════════════════════════════════${NC}"
echo -e "${GREEN}Serviços iniciados com sucesso!${NC}\n"

[ "$SKIP_FRONTEND" = false ] && echo -e "  ${BLUE}Frontend:${NC}  http://localhost:5173"
[ "$SKIP_BACKEND" = false ] && echo -e "  ${BLUE}Backend:${NC}   http://localhost:3000"
[ "$SKIP_AGENTS" = false ] && echo -e "  ${BLUE}Agentes:${NC}   http://localhost:8001"

echo -e "\n${YELLOW}Pressione Ctrl+C para parar todos os serviços${NC}"
echo -e "${BLUE}════════════════════════════════════════════${NC}\n"

# Aguarda todos os processos
wait "${PIDS[@]}"
