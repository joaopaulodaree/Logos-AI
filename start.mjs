import { spawn } from "child_process";
import { join } from "path";
import { fileURLToPath } from "url";
import { dirname } from "path";
import { existsSync } from "fs";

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
const healthChecks = [];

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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForHttp(url, timeoutMs = 30000, intervalMs = 600) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // keep polling
    }
    await sleep(intervalMs);
  }
  throw new Error(`timeout aguardando ${url}`);
}

const startService = (name, dir, command, args) => {
  return new Promise((resolve) => {
    log.info(`Iniciando ${name}...`);

    const child = spawn(command, args, {
      cwd: dir,
      stdio: "inherit",
      shell: false,
    });

    children.push(child);

    child.on("error", (err) => {
      log.error(`Erro ao iniciar ${name}: ${err.message}`);
      resolve();
    });

    child.on("exit", (code) => {
      log.warn(`${name} finalizado com código ${code}`);
    });

    setTimeout(() => resolve(), 150);
  });
};

function registerHealthCheck(name, check) {
  healthChecks.push(async () => {
    await check();
    log.success(`${name} iniciado`);
  });
}

function resolveBackendPort() {
  const envPort = process.env.PORT?.trim();
  if (envPort) return Number(envPort);
  return 3001;
}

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

  const backendPort = resolveBackendPort();
  const agentsPort = 8001;
  const agentsPython = existsSync(join(AGENTS_DIR, ".venv", "bin", "python"))
    ? join(AGENTS_DIR, ".venv", "bin", "python")
    : "python3";

  if (!existsSync(join(AGENTS_DIR, ".venv", "bin", "python"))) {
    log.warn("agents/.venv/bin/python não encontrado. Tentando python3 global.");
  }

  // Inicia todos os serviços em paralelo
  await Promise.all([
    startService("Frontend", FRONTEND_DIR, "npm", ["run", "dev"]),
    startService("Backend", BACKEND_DIR, "npm", ["run", "dev"]),
    startService(
      "Agentes Python",
      AGENTS_DIR,
      agentsPython,
      [
        "-m",
        "uvicorn",
        "app:app",
        "--reload",
        "--port",
        String(agentsPort),
      ],
    ),
  ]);

  registerHealthCheck("Frontend", () => waitForHttp("http://localhost:5173", 30000, 700));
  registerHealthCheck("Backend", () => waitForHttp(`http://localhost:${backendPort}/health`, 30000, 700));
  registerHealthCheck("Agentes Python", () => waitForHttp(`http://localhost:${agentsPort}/health`, 30000, 700));

  try {
    for (const check of healthChecks) {
      await check();
    }
  } catch (error) {
    log.error(`Falha ao iniciar serviços: ${error instanceof Error ? error.message : String(error)}`);
    handleSignal();
    return;
  }

  console.log(
    `\n${colors.blue}════════════════════════════════════════════${colors.reset}`
  );
  console.log(`${colors.green}${colors.bright}Serviços iniciados com sucesso!${colors.reset}\n`);
  console.log(`  ${colors.cyan}Frontend:${colors.reset}  http://localhost:5173`);
  console.log(`  ${colors.cyan}Backend:${colors.reset}   http://localhost:${backendPort}`);
  console.log(
    `  ${colors.cyan}Agentes:${colors.reset}   http://localhost:${agentsPort}\n`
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
