import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { REPO_ROOT } from "./server.mjs";

const UI_DIR = path.join(REPO_ROOT, "app/ui");
const VITE_BIN = path.join(
  UI_DIR,
  "node_modules",
  ".bin",
  process.platform === "win32" ? "vite.cmd" : "vite",
);

const READY_TIMEOUT_MS = 30_000;
const STOP_TIMEOUT_MS = 3_000;

/**
 * 127.0.0.1에서 빈 포트를 찾아 돌려준다.
 * just dev가 쓰는 5173 포트와 겹치지 않게 한다.
 */
function findFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") {
        server.close(() => reject(new Error("빈 포트를 찾지 못했습니다")));
        return;
      }
      const { port } = addr;
      server.close((error) => {
        if (error) {
          reject(error);
        } else {
          resolve(port);
        }
      });
    });
  });
}

async function waitForHttpOk(url, getExitInfo) {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const exitInfo = getExitInfo();
    if (exitInfo.exited) {
      throw new Error(
        `Vite가 준비 전에 종료되었습니다 (code=${exitInfo.code}, signal=${exitInfo.signal}).\n${exitInfo.logs}`,
      );
    }
    try {
      const res = await fetch(url);
      if (res.ok) {
        return;
      }
    } catch {
      // 아직 뜨는 중
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(
    `Vite(${url})가 ${READY_TIMEOUT_MS}ms 안에 응답하지 않았습니다.\n${getExitInfo().logs}`,
  );
}

/**
 * app/ui Vite 개발 서버를 빈 포트로 띄우고 /api 프록시를 apiTarget(serve-dev)으로 향하게 한다.
 */
export async function startVite({ apiTarget }) {
  const port = await findFreePort();
  const url = `http://127.0.0.1:${port}`;
  const logChunks = [];

  const child = spawn(
    VITE_BIN,
    ["--host", "127.0.0.1", "--port", String(port), "--strictPort"],
    {
      cwd: UI_DIR,
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        VITE_API_TARGET: apiTarget,
      },
      detached: process.platform !== "win32",
    },
  );

  let exited = false;
  let exitCode = null;
  let exitSignal = null;
  const exitPromise = new Promise((resolve) => {
    child.once("exit", (code, signal) => {
      exited = true;
      exitCode = code;
      exitSignal = signal;
      resolve();
    });
  });

  const onData = (chunk) => {
    logChunks.push(chunk);
  };
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", onData);
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", onData);

  const getLogs = () => logChunks.join("");

  const killTree = (signal) => {
    if (!child.pid) {
      return;
    }
    if (process.platform !== "win32") {
      try {
        process.kill(-child.pid, signal);
        return;
      } catch {
        // 프로세스 그룹이 이미 사라졌거나 지원되지 않으면 직접 종료로 폴백한다
      }
    }
    child.kill(signal);
  };

  let stopped = false;
  const stop = async () => {
    if (stopped) {
      return;
    }
    stopped = true;
    if (!exited && child.pid) {
      killTree("SIGTERM");
      const killTimer = setTimeout(() => {
        if (!exited) {
          killTree("SIGKILL");
        }
      }, STOP_TIMEOUT_MS);
      killTimer.unref();
      await exitPromise;
      clearTimeout(killTimer);
    }
  };

  try {
    await waitForHttpOk(`${url}/`, () => ({
      exited,
      code: exitCode,
      signal: exitSignal,
      logs: getLogs(),
    }));
  } catch (error) {
    await stop();
    throw error;
  }

  return {
    url,
    port,
    getLogs,
    stop,
  };
}
