import { DUMMY_ACCOUNTS, expect, expectAccessible, loginAs, test } from "./fixtures.mjs";

// 더미 회원. 더미 데이터(just seed)의 회원번호와 겹치지 않는다.
const MEMBER = { number: "90-90001", name: "시험회원", phone: "010-0000-9001" };

test("새 회원을 등록해 신청하고 추첨·선발 마감하면 선발 결과에 규칙대로 나온다", async ({
  page,
}) => {
  await loginAs(page, DUMMY_ACCOUNTS.admin);

  // 1. 회원 등록
  await page.getByRole("button", { name: "+ 회원 추가" }).click();
  const memberDialog = page.getByRole("dialog", { name: "새 회원 추가" });
  await memberDialog.getByRole("textbox", { name: "회원번호" }).fill(MEMBER.number);
  await memberDialog.getByRole("textbox", { name: "이름" }).fill(MEMBER.name);
  await memberDialog.getByRole("textbox", { name: "연락처" }).fill(MEMBER.phone);
  await memberDialog.getByRole("button", { name: "회원 추가" }).click();
  await expect(memberDialog).toBeHidden();

  // 2. 강좌 신청: 더미 노래교실은 정원 30명에 이미 30명이 신청해 있어, 한 명이 더하면 추첨이 필요하다
  await page.getByRole("button", { name: "신청", exact: true }).click();
  await page.getByRole("searchbox", { name: "회원 찾기" }).fill(MEMBER.number);
  await page.getByRole("row", { name: new RegExp(MEMBER.name) }).click();
  await page.getByRole("button", { name: /^1번째 강좌 고르기/ }).click();
  await page.getByRole("button", { name: /^노래교실 ·/ }).click();
  await page.getByRole("button", { name: "선택한 강좌 신청하기" }).click();
  await expect(page.getByText("이미 신청됨")).toBeVisible();

  // 3. 추첨
  await page.getByRole("button", { name: "추첨", exact: true }).click();
  await page.getByRole("button", { name: /^노래교실/ }).click();
  const lottery = page.getByRole("region", { name: "노래교실 추첨" });
  await expect(lottery.getByRole("region", { name: "신청자" })).toContainText("31명");
  await lottery.getByRole("button", { name: "추첨 시작" }).click();
  await lottery.getByRole("button", { name: "멈춤" }).click();

  const winners = lottery.getByRole("region", { name: "당첨자" });
  const waiting = lottery.getByRole("region", { name: "대기자" });
  const winnerItems = winners.getByRole("listitem");
  const waitingItems = waiting.getByRole("listitem");

  // 추첨이 멈추고 결과가 저장된 뒤(멈춤 버튼이 사라지고 다시 추첨 버튼이 보임)에 읽는다
  await expect(lottery.getByRole("button", { name: "멈춤" })).toBeHidden();
  await expect(lottery.getByRole("button", { name: "다시 추첨" })).toBeVisible();

  // 정원 30명 중 자리 보장(우선) 1명을 포함해 30명이 당첨하고, 나머지 1명이 대기 1번이다 (BR-S3, BR-S4, BR-S7)
  await expect(winnerItems).toHaveCount(30);
  await expect(waitingItems).toHaveCount(1);
  await expect(winners.getByText("우선", { exact: true })).toHaveCount(1);
  await expect(waitingItems.first()).toContainText(/^1/);
  // 새 회원은 추첨 결과(당첨 또는 대기)에 정확히 한 번 나온다
  const newMemberRows = lottery
    .getByRole("region", { name: /^(당첨자|대기자)$/ })
    .getByRole("listitem")
    .filter({ hasText: MEMBER.number });
  await expect(newMemberRows).toHaveCount(1);
  const gotSeat = (await winnerItems.filter({ hasText: MEMBER.number }).count()) === 1;

  // 4. 선발 마감
  await lottery.getByRole("button", { name: "선발 마감" }).click();
  const closeDialog = page.getByRole("dialog", { name: "노래교실의 선발을 마감할까요?" });
  await closeDialog.getByRole("button", { name: "선발 마감" }).click();
  await expect(closeDialog).toBeHidden();

  // 5. 선발 결과: 추첨 화면에서 본 것과 같은 결과가 마감한 강좌로 나온다
  await page.getByRole("button", { name: "선발 결과", exact: true }).click();
  await page.getByRole("button", { name: /^노래교실/ }).click();
  const result = page.getByRole("region", { name: "노래교실 선발 결과" });
  await expect(result.getByRole("heading", { name: "당첨자 30 / 30명" })).toBeVisible();
  await expect(result.getByRole("heading", { name: "대기자 1명" })).toBeVisible();
  const resultWinners = result.getByRole("region", { name: "당첨자" });
  const resultWaiting = result.getByRole("region", { name: "대기자" });
  await expect(resultWinners.getByRole("listitem")).toHaveCount(30);
  await expect(resultWaiting.getByRole("listitem")).toHaveCount(1);
  const resultSection = gotSeat ? resultWinners : resultWaiting;
  await expect(resultSection.getByRole("listitem").filter({ hasText: MEMBER.number })).toHaveCount(1);
  await expect(resultWinners.getByText("우선", { exact: true })).toHaveCount(1);
  await expectAccessible(page);
});
