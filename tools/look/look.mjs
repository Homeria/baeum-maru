import { mkdirSync } from "node:fs";
import path from "node:path";
import { buildServeDev, REPO_ROOT, startServer } from "../harness/server.mjs";
import {
  attachErrorCollector,
  launchBrowser,
} from "../harness/session.mjs";
import { injectTauriMock } from "../harness/tauriMock.mjs";
import { startVite } from "../harness/vite.mjs";
import { inspectLayout } from "./inspect.mjs";
import {
  createScenarioHelpers,
  findScenario,
  SCENARIOS,
} from "./scenarios.mjs";

const DEFAULT_VIEWPORT = { width: 1280, height: 680 };
const DEFAULT_MAX_ARIA_LINES = 120;
const DEFAULT_MAX_TEXT_CHARS = 1500;

function parseArgs(argv) {
  let screen = null;
  let list = false;
  let full = false;
  let viewport = DEFAULT_VIEWPORT;
  let out = null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--list") {
      list = true;
    } else if (arg === "--full") {
      full = true;
    } else if (arg === "--viewport") {
      const value = argv[++i];
      const match = /^(\d+)x(\d+)$/.exec(value ?? "");
      if (!match) {
        throw new Error(`--viewport 형식이 맞지 않습니다: ${value} (예: 1280x680)`);
      }
      viewport = {
        width: Number.parseInt(match[1], 10),
        height: Number.parseInt(match[2], 10),
      };
    } else if (arg === "--out") {
      const value = argv[++i];
      if (!value) {
        throw new Error("--out 뒤에 경로를 적어 주세요");
      }
      out = path.resolve(value);
    } else if (!arg.startsWith("-")) {
      screen = arg;
    } else {
      throw new Error(`알 수 없는 옵션입니다: ${arg}`);
    }
  }

  return { screen, list, full, viewport, out };
}

function truncateLines(text, maxLines, full) {
  const lines = text.split("\n");
  if (full || lines.length <= maxLines) {
    return { body: text, header: `${lines.length} lines` };
  }
  const omitted = lines.length - maxLines;
  return {
    body: `${lines.slice(0, maxLines).join("\n")}\n... (${omitted}줄 생략, --full로 전체 보기)`,
    header: `max ${maxLines} lines, total ${lines.length}`,
  };
}

function truncateChars(text, maxChars, full) {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (full || normalized.length <= maxChars) {
    return { body: normalized, header: `${normalized.length} chars` };
  }
  const omitted = normalized.length - maxChars;
  return {
    body: `${normalized.slice(0, maxChars)}… (${omitted}자 생략, --full로 전체 보기)`,
    header: `max ${maxChars} chars, total ${normalized.length}`,
  };
}

function formatList(title, items) {
  if (items.length === 0) {
    return `${title} (0): 없음`;
  }
  return [`${title} (${items.length}):`, ...items.map((item) => `- ${item}`)].join(
    "\n",
  );
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.list) {
    for (const scenario of SCENARIOS) {
      console.log(`${scenario.name}\t${scenario.description}`);
    }
    return;
  }

  const scenarioName = args.screen ?? "members";
  const scenario = findScenario(scenarioName);
  if (!scenario) {
    const names = SCENARIOS.map((s) => s.name).join(", ");
    throw new Error(
      `알 수 없는 화면입니다: ${scenarioName} (가능한 값: ${names})`,
    );
  }

  const screenshotPath =
    args.out ?? path.join(REPO_ROOT, ".drafts/look", `${scenario.name}.png`);
  mkdirSync(path.dirname(screenshotPath), { recursive: true });

  buildServeDev();

  let server = null;
  let vite = null;
  let browser = null;
  let cleaning = false;

  const cleanup = async () => {
    if (cleaning) {
      return;
    }
    cleaning = true;
    await browser?.close().catch(() => {});
    await vite?.stop().catch(() => {});
    await server?.stop().catch(() => {});
  };

  const onSignal = (signal) => {
    void cleanup().finally(() => {
      process.exit(signal === "SIGINT" ? 130 : 143);
    });
  };
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);

  try {
    server = await startServer();
    vite = await startVite({ apiTarget: server.url });
    browser = await launchBrowser();

    const context = await browser.newContext({ viewport: args.viewport });
    const page = await context.newPage();
    const errors = attachErrorCollector(page);
    await injectTauriMock(page, scenario.tauriOverrides);

    await page.goto(vite.url, { waitUntil: "domcontentloaded" });
    await scenario.run(page, createScenarioHelpers(page));
    // 비동기 레이아웃(글꼴, 크기 조정 등) 반영을 잠시 기다린다
    await page.waitForTimeout(200);

    const layout = await inspectLayout(page);
    const ariaRaw = await page.locator("body").ariaSnapshot();
    const textRaw = await page.locator("body").innerText();
    await page.screenshot({ path: screenshotPath, fullPage: false });

    const counts = errors.counts();
    const aria = truncateLines(ariaRaw, DEFAULT_MAX_ARIA_LINES, args.full);
    const text = truncateChars(textRaw, DEFAULT_MAX_TEXT_CHARS, args.full);

    console.log(
      `[look] screen=${scenario.name} viewport=${args.viewport.width}x${args.viewport.height}`,
    );
    console.log(`screenshot: ${screenshotPath}`);
    console.log(
      `errors: console=${counts.console} pageerror=${counts.pageerror} requestfailed=${counts.requestfailed} http5xx=${counts.http5xx}`,
    );
    if (errors.hasErrors()) {
      for (const issue of errors.issues()) {
        console.log(`  ! ${issue}`);
      }
    }
    console.log(formatList("overflow", layout.overflow));
    console.log(formatList("overlap", layout.overlap));
    console.log(`--- aria (${aria.header}) ---`);
    console.log(aria.body);
    console.log(`--- text (${text.header}) ---`);
    console.log(text.body);
  } finally {
    process.off("SIGINT", onSignal);
    process.off("SIGTERM", onSignal);
    await cleanup();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
