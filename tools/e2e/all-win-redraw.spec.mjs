import { DUMMY_ACCOUNTS, expect, loginAs, test } from "./fixtures.mjs";

test("전원 당첨 뒤에도 마감 전에는 다시 추첨 버튼이 보이고 다시 실행할 수 있다", async ({ page }) => {
  await loginAs(page, DUMMY_ACCOUNTS.admin);
  await page.getByRole("button", { name: "추첨", exact: true }).click();
  await page.getByRole("button", { name: /^탁구 초급 / }).click();
  const lottery = page.getByRole("region", { name: "탁구 초급 추첨" });
  await expect(lottery.getByRole("region", { name: "신청자" })).toContainText("8명");

  await lottery.getByRole("button", { name: "전원 당첨" }).click();
  await expect(lottery.getByRole("button", { name: "선발 마감" })).toBeEnabled();

  const mentionsRedraw = (await lottery.innerText()).includes("'다시 추첨'할 수 있습니다");
  const redrawButton = lottery.getByRole("button", { name: "다시 추첨" });
  expect(mentionsRedraw).toBe(true);
  await expect(redrawButton).toBeVisible();
  await expect(redrawButton).toBeEnabled();

  // 마감 전 다시 추첨(BR-L4) 확인 후에도 전원 당첨 결과가 유지된다.
  await redrawButton.click();
  const redrawDialog = page.getByRole("dialog", { name: "탁구 초급을(를) 다시 추첨할까요?" });
  await redrawDialog.getByRole("button", { name: "다시 추첨" }).click();
  await expect(redrawDialog).toBeHidden();
  await expect(lottery.getByRole("region", { name: "당첨자" }).getByRole("listitem")).toHaveCount(8);
  await expect(lottery.getByRole("region", { name: "대기자" }).getByRole("listitem")).toHaveCount(0);
  await expect(redrawButton).toBeEnabled();
  await expect(lottery.getByRole("button", { name: "선발 마감" })).toBeEnabled();

  // 선발 마감 뒤에는 다시 추첨할 수 없다(BR-L5).
  await lottery.getByRole("button", { name: "선발 마감" }).click();
  const closeDialog = page.getByRole("dialog", { name: "탁구 초급의 선발을 마감할까요?" });
  await closeDialog.getByRole("button", { name: "선발 마감" }).click();
  await expect(closeDialog).toBeHidden();
  await expect(lottery.getByText("마감 완료")).toBeVisible();
  await expect(redrawButton).toBeHidden();
});
