import { DUMMY_ACCOUNTS, loginAs } from "../harness/session.mjs";

/**
 * just look <화면>에서 쓰는 시나리오 표.
 * 각 항목은 { name, description, run(page, helpers), tauriOverrides? } 모양이다.
 */
export const SCENARIOS = [
  {
    name: "login",
    description: "로그인 화면 (로그인 전 상태)",
    async run(page) {
      await page.getByRole("heading", { name: "로그인", exact: true }).waitFor();
      await page.getByLabel("PIN").waitFor();
    },
  },
  {
    name: "members",
    description: "회원 화면 (관리자 로그인 직후 기본 화면)",
    async run(page, { login }) {
      await login(DUMMY_ACCOUNTS.admin);
      await page.getByRole("heading", { name: "회원", exact: true }).waitFor();
      await page.locator("tbody tr").first().waitFor();
    },
  },
  {
    name: "courses",
    description: "강좌 화면 (관리자 로그인 후 왼쪽 메뉴 강좌)",
    async run(page, { login }) {
      await login(DUMMY_ACCOUNTS.admin);
      await page
        .getByRole("navigation")
        .getByRole("button", { name: "강좌" })
        .click();
      await page.getByRole("heading", { name: "강좌", exact: true }).waitFor();
      await page.locator("tbody tr").first().waitFor();
    },
  },
  {
    name: "shared-memos",
    description: "공용 메모 화면 (관리자 로그인 후 왼쪽 메뉴 공용 메모)",
    async run(page, { login }) {
      await login(DUMMY_ACCOUNTS.admin);
      await page
        .getByRole("navigation")
        .getByRole("button", { name: "공용 메모" })
        .click();
      await page
        .getByRole("heading", { name: "공용 메모", exact: true })
        .waitFor();
      await page.getByRole("textbox").first().waitFor();
    },
  },
];

export function findScenario(name) {
  return SCENARIOS.find((scenario) => scenario.name === name) ?? null;
}

export function createScenarioHelpers(page) {
  return {
    login: (account = DUMMY_ACCOUNTS.admin) => loginAs(page, account),
  };
}
