import { chromium } from "@playwright/test";

/** docs/development.md에 적힌 더미 계정 */
export const DUMMY_ACCOUNTS = {
  admin: { name: "관리자", pin: "123456" },
  staff: { name: "직원", pin: "1234" },
  tempStaff: { name: "임시직원", pin: "1234" },
  readOnly: { name: "조회전용", pin: "1234" },
};

/**
 * 시스템 Chrome을 연다. Playwright 번들 브라우저는 쓰지 않는다.
 * CHROME_PATH 환경변수가 있으면 그 실행 파일을 우선 쓴다.
 */
export async function launchBrowser() {
  const chromePath = process.env.CHROME_PATH;
  const options = chromePath
    ? { executablePath: chromePath, headless: true }
    : { channel: "chrome", headless: true };
  return chromium.launch(options);
}

/**
 * console.error, pageerror, 실패한 요청, HTTP 5xx를 모은다.
 * 화면을 닫거나 로그아웃할 때 의도적으로 취소되는 /api/changes(SSE) ERR_ABORTED만 제외한다.
 */
export function attachErrorCollector(page) {
  const consoleErrors = [];
  const pageErrors = [];
  const requestFailures = [];
  const http5xx = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      // app/ui/index.html에 favicon 지정이 없어 Chrome이 자동으로 요청하는 /favicon.ico 404만 제외한다
      const locationUrl = msg.location()?.url ?? "";
      const isMissingFavicon =
        msg.text() ===
          "Failed to load resource: the server responded with a status of 404 (Not Found)" &&
        locationUrl.endsWith("/favicon.ico");
      if (isMissingFavicon) {
        return;
      }
      consoleErrors.push(
        locationUrl ? `${msg.text()} (${locationUrl})` : msg.text(),
      );
    }
  });

  page.on("pageerror", (error) => {
    pageErrors.push(error.message || String(error));
  });

  page.on("requestfailed", (request) => {
    const url = request.url();
    const errorText = request.failure()?.errorText ?? "unknown";
    if (url.includes("/api/changes") && errorText === "net::ERR_ABORTED") {
      return;
    }
    requestFailures.push(`${request.method()} ${url} (${errorText})`);
  });

  page.on("response", (response) => {
    if (response.status() >= 500) {
      http5xx.push(
        `${response.status()} ${response.request().method()} ${response.url()}`,
      );
    }
  });

  return {
    counts() {
      return {
        console: consoleErrors.length,
        pageerror: pageErrors.length,
        requestfailed: requestFailures.length,
        http5xx: http5xx.length,
      };
    },
    issues() {
      return [
        ...consoleErrors.map((text) => `[console.error] ${text}`),
        ...pageErrors.map((text) => `[pageerror] ${text}`),
        ...requestFailures.map((text) => `[requestfailed] ${text}`),
        ...http5xx.map((text) => `[http5xx] ${text}`),
      ];
    },
    hasErrors() {
      return (
        consoleErrors.length > 0 ||
        pageErrors.length > 0 ||
        requestFailures.length > 0 ||
        http5xx.length > 0
      );
    },
  };
}

/**
 * 로그인 화면에서 더미 계정으로 로그인하고 주 화면 메뉴가 뜰 때까지 기다린다.
 */
export async function loginAs(page, account = DUMMY_ACCOUNTS.admin) {
  await page.getByRole("heading", { name: "로그인", exact: true }).waitFor();
  const escapedName = account.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // 직원 선택 버튼은 radio를 감싼 label이다
  await page
    .locator("label", { hasText: new RegExp(`^${escapedName}$`) })
    .click();
  await page.getByLabel("PIN").fill(account.pin);
  await page.getByRole("button", { name: "로그인" }).click();
  await page.getByRole("navigation").waitFor();
}
