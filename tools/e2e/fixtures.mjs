import { test as base, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { startServer } from "../harness/server.mjs";
import { attachErrorCollector } from "../harness/session.mjs";
import { injectTauriMock } from "../harness/tauriMock.mjs";
import { startVite } from "../harness/vite.mjs";

/**
 * axe-core 접근성 검사를 실행한다.
 * 기존 화면 위반을 잠시 걸러야 할 때만 disableRules를 명시적으로 넘긴다.
 */
export async function expectAccessible(page, { disableRules = [] } = {}) {
  let builder = new AxeBuilder({ page });
  if (disableRules.length > 0) {
    builder = builder.disableRules(disableRules);
  }
  const results = await builder.analyze();
  const summary = results.violations.map((v) => {
    const targets = v.nodes
      .slice(0, 3)
      .map((n) => n.target.join(" "))
      .join(", ");
    return `${v.id} (${v.impact ?? "unknown"}): ${v.help} -> ${targets}`;
  });
  expect(summary, `axe 접근성 위반이 발견되었습니다:\n${summary.join("\n")}`).toEqual(
    [],
  );
}

/**
 * 실제 serve-dev + 빈 포트 Vite + Tauri invoke 가짜 주입 + 오류 감시 + 서버 로그 첨부가
 * 기본으로 켜진 화면 통합 테스트 픽스처.
 */
export const test = base.extend({
  tauriOverrides: [{}, { option: true }],

  appServer: async ({}, use, testInfo) => {
    const logFile = testInfo.outputPath("server.log");
    const server = await startServer({ logFile });
    try {
      await use(server);
    } finally {
      const logs = server.getLogs();
      await server.stop();
      if (logs.length > 0) {
        await testInfo.attach("server-log", {
          body: logs,
          contentType: "text/plain",
        });
      }
    }
  },

  appUrl: async ({ appServer }, use) => {
    const vite = await startVite({ apiTarget: appServer.url });
    try {
      await use(vite.url);
    } finally {
      await vite.stop();
    }
  },

  page: async ({ page, appUrl, tauriOverrides }, use) => {
    const errors = attachErrorCollector(page);
    await injectTauriMock(page, tauriOverrides);
    await page.goto(appUrl, { waitUntil: "domcontentloaded" });
    await use(page);
    expect(
      errors.issues(),
      `브라우저·요청 오류가 발생했습니다:\n${errors.issues().join("\n")}`,
    ).toEqual([]);
  },
});

export { expect };
export { DUMMY_ACCOUNTS, loginAs } from "../harness/session.mjs";
