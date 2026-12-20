import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";

export const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const APP_DIR = path.join(REPO_ROOT, "app");

const READY_TIMEOUT_MS = 120_000;
const STOP_TIMEOUT_MS = 3_000;

/**
 * serve-dev 실행 파일을 먼저 빌드한다.
 * 테스트마다 컴파일 시간이 걸려 타임아웃이 나지 않게 시작 전에 한 번 부른다.
 */
export function buildServeDev() {
  const result = spawnSync(
    "cargo",
    [
      "build",
      "--manifest-path",
      "app/Cargo.toml",
      "-p",
      "baeum-server",
      "--features",
      "dev-seed",
      "--bin",
      "serve-dev",
    ],
    {
      cwd: REPO_ROOT,
      stdio: "inherit",
    },
  );
  if (result.status !== 0) {
    throw new Error(`serve-dev 빌드에 실패했습니다 (exit ${result.status})`);
  }
}

/**
 * 빈 임시 폴더에 더미 데이터를 넣은 실제 서버(serve-dev)를 띄운다.
 * 47800/47801 포트와 실제 데이터 폴더는 쓰지 않는다.
 */
export async function startServer({ logFile } = {}) {
  const tempRoot = mkdtempSync(path.join(os.tmpdir(), "baeum-e2e-"));
  const dataDir = path.join(tempRoot, "data");
  const stderrChunks = [];
  if (logFile) {
    mkdirSync(path.dirname(logFile), { recursive: true });
  }

  const child = spawn(
    "cargo",
    [
      "run",
      "--quiet",
      "-p",
      "baeum-server",
      "--features",
      "dev-seed",
      "--bin",
      "serve-dev",
      "--",
      dataDir,
    ],
    {
      cwd: APP_DIR,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env },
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

  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => {
    stderrChunks.push(chunk);
    if (logFile) {
      appendFileSync(logFile, chunk, "utf8");
    }
  });

  const getLogs = () => stderrChunks.join("");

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
    rmSync(tempRoot, { recursive: true, force: true });
  };

  let ready;
  try {
    ready = await waitForReadyLine(child, exitPromise, () => ({
      exitCode,
      exitSignal,
      logs: getLogs(),
    }));
  } catch (error) {
    await stop();
    throw error;
  }

  return {
    url: ready.url,
    port: ready.port,
    dataDir: ready.dataDir,
    tempRoot,
    pid: child.pid,
    getLogs,
    stop,
  };
}

function waitForReadyLine(child, exitPromise, getExitInfo) {
  return new Promise((resolve, reject) => {
    const rl = readline.createInterface({ input: child.stdout });
    let settled = false;

    const finish = (fn) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      rl.close();
      fn();
    };

    const timer = setTimeout(() => {
      const { logs } = getExitInfo();
      finish(() =>
        reject(
          new Error(
            `serve-dev 준비 신호를 ${READY_TIMEOUT_MS}ms 안에 받지 못했습니다.\n${logs}`,
          ),
        ),
      );
    }, READY_TIMEOUT_MS);

    rl.on("line", (line) => {
      const trimmed = line.trim();
      if (!trimmed) {
        return;
      }
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed?.ready === true && typeof parsed.url === "string") {
          finish(() => resolve(parsed));
        }
      } catch {
        // 준비 JSON 줄이 아닌 출력은 건너뛴다
      }
    });

    child.once("error", (error) => {
      finish(() => reject(error));
    });

    exitPromise.then(() => {
      const { exitCode, exitSignal, logs } = getExitInfo();
      finish(() =>
        reject(
          new Error(
            `serve-dev가 준비 전에 종료되었습니다 (code=${exitCode}, signal=${exitSignal}).\n${logs}`,
          ),
        ),
      );
    });
  });
}
