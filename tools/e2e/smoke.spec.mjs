import { DUMMY_ACCOUNTS, expect, expectAccessible, loginAs, test } from "./fixtures.mjs";

test("관리자 로그인 후 회원 화면이 열린다", async ({ page }) => {
  await loginAs(page, DUMMY_ACCOUNTS.admin);

  await expect(page.getByRole("heading", { name: "회원" })).toBeVisible();
  await expect(page.locator("tbody tr").first()).toBeVisible();

  await expect(page.getByRole("navigation")).toMatchAriaSnapshot(`
    - navigation "업무 메뉴":
      - paragraph: 수강 사무
      - list:
        - listitem:
          - button "회원"
        - listitem:
          - button "강좌"
        - listitem:
          - button "신청"
        - listitem:
          - button "신규 접수"
        - listitem:
          - button "추첨"
        - listitem:
          - button "선발 결과"
      - paragraph: 기관 운영
      - list:
        - listitem:
          - button "공용 메모"
        - listitem:
          - button "학기"
        - listitem:
          - button "기초 정보"
        - listitem:
          - button "직원 관리"
        - listitem:
          - button "기기·백업"
  `);

  await expect(page.getByRole("heading", { name: "회원" })).toMatchAriaSnapshot(`
    - heading "회원"
  `);

  await expectAccessible(page);
});
