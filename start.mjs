import { spawn } from "child_process";
import { join } from "path";
import { fileURLToPath } from "url";
import { dirname } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const ROOT_DIR = __dirname;
const FRONTEND_DIR = join(ROOT_DIR, "frontend");
const BACKEND_DIR = join(ROOT_DIR, "backend");
const AGENTS_DIR = join(ROOT_DIR, "agents");

const colors = {
  reset: "\x1b[0m",
  bright: "\x1b[1m",
  dim: "\x1b[2m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  cyan: "\x1b[36m",
};

const log = {
  info: (msg) => console.log(`${colors.blue}ℹ${colors.reset} ${msg}`),
  success: (msg) => console.log(`${colors.green}✓${colors.reset} ${msg}`),
  warn: (msg) => console.log(`${colors.yellow}⚠${colors.reset} ${msg}`),
  error: (msg) => console.log(`${colors.red}✗${colors.reset} ${msg}`),
};

const children = [];

const handleSignal = () => {
  console.log(`\n${colors.yellow}Parando todos os serviços...${colors.reset}`);
  children.forEach((child) => {
    if (!child.killed) {
      child.kill("SIGTERM");
    }
  });
  process.exit(0);
};

process.on("SIGINT", handleSignal);
process.on("SIGTERM", handleSignal);

const startService = (name, dir, command, args, port) => {
  return new Promise((resolve) => {
    log.info(`Iniciando ${name}...`);

    const child = spawn(command, args, {
      cwd: dir,
      stdio: "inherit",
      shell: true,
    });

    children.push(child);

    child.on("error", (err) => {
      log.error(`Erro ao iniciar ${name}: ${err.message}`);
      resolve();
    });

    child.on("exit", (code) => {
      log.warn(`${name} finalizado com código ${code}`);
    });

    // Aguarda um pouco e considera iniciado
    setTimeout(() => {
      log.success(`${name} iniciado (PID: ${child.pid}, Port: ${port})`);
      resolve();
    }, 1000);
  });
};

const main = async () => {
  console.clear();
  console.log(
    `${colors.blue}${colors.bright}╔════════════════════════════════════════════╗${colors.reset}`
  );
  console.log(
    `${colors.blue}${colors.bright}║        Iniciando TCC Services...           ║${colors.reset}`
  );
  console.log(
    `${colors.blue}${colors.bright}╚════════════════════════════════════════════╝${colors.reset}\n`
  );

  // Inicia todos os serviços em paralelo
  await Promise.all([
    startService("Frontend", FRONTEND_DIR, "npm", ["run", "dev"], 5173),
    startService("Backend", BACKEND_DIR, "npm", ["run", "dev"], 3000),
    startService(
      "Agentes Python",
      AGENTS_DIR,
      "bash",
      [
        "-c",
        'source .venv/bin/activate 2>/dev/null || true && python -m uvicorn app:app --reload --port 8001',
      ],
      8001
    ),
  ]);

  console.log(
    `\n${colors.blue}════════════════════════════════════════════${colors.reset}`
  );
  console.log(`${colors.green}${colors.bright}Serviços iniciados com sucesso!${colors.reset}\n`);
  console.log(`  ${colors.cyan}Frontend:${colors.reset}  http://localhost:5173`);
  console.log(`  ${colors.cyan}Backend:${colors.reset}   http://localhost:3000`);
  console.log(
    `  ${colors.cyan}Agentes:${colors.reset}   http://localhost:8001\n`
  );
  console.log(`${colors.yellow}Pressione Ctrl+C para parar todos os serviços${colors.reset}`);
  console.log(
    `${colors.blue}════════════════════════════════════════════${colors.reset}\n`
  );
};

main().catch((err) => {
  log.error(`Erro: ${err.message}`);
  process.exit(1);
});
