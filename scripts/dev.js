import { spawn } from "node:child_process";

const children = [];

function start(name, cmd, args) {
  const proc = spawn(cmd, args, {
    stdio: "inherit",
    shell: true,
    env: process.env,
  });
  proc.on("exit", (code) => {
    if (code !== 0 && code !== null) {
      console.error(`[${name}] exited with code ${code}`);
    }
  });
  children.push(proc);
  return proc;
}

function shutdown() {
  for (const child of children) {
    try {
      child.kill();
    } catch {
      // ignore
    }
  }
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

start("server", "node", ["--watch", "server/index.js"]);
start("client", "npx", ["vite"]);
