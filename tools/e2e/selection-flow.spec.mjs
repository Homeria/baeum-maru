import { DUMMY_ACCOUNTS, expect, expectAccessible, loginAs, test } from "./fixtures.mjs";

// 선발 흐름 화면 통합 테스트 두 번째 묶음 (#227): 전원 당첨, 마감 전 재추첨,
// 추첨 뒤 새 신청 막기(BR-L3), 우선 배정 사유가 여러 개인 신청.
// 추첨 순서는 무작위라 이름이 아니라 규칙(인원 수, 대기 순번, 우선, 서로 겹치지 않음)으로 단언한다.
// 더미 데이터(just seed)의 강좌는 정원·신청자 수가 정해져 있어 그 숫자를 쓴다.

const NEW_MEMBER = { number: "90-90002", name: "시험회원", phone: "010-0000-9002" };
const MEMBER_NUMBER = /\d{2}-\d{5}/;

async function addMember(page, member) {
  await page.getByRole("button", { name: "회원", exact: true }).click();
  await page.getByRole("button", { name: "+ 회원 추가" }).click();
  const dialog = page.getByRole("dialog", { name: "새 회원 추가" });
  await dialog.getByRole("textbox", { name: "회원번호" }).fill(member.number);
  await dialog.getByRole("textbox", { name: "이름" }).fill(member.name);
  await dialog.getByRole("textbox", { name: "연락처" }).fill(member.phone);
  await dialog.getByRole("button", { name: "회원 추가" }).click();
  await expect(dialog).toBeHidden();
}

/** 신청 탭에서 회원을 고르고 1번째 강좌 후보 목록을 연다. */
async function openCoursePicker(page, member) {
  await page.getByRole("button", { name: "신청", exact: true }).click();
  const search = page.getByRole("searchbox", { name: "회원 찾기" });
  await search.fill(member.number);
  await page.getByRole("row", { name: new RegExp(member.name) }).click();
  const pickerButton = page.getByRole("button", { name: /^1번째 강좌 고르기/ });
  await pickerButton.click();
  return page.getByRole("region", { name: "1번째 강좌 후보" });
}

/** 추첨 탭에서 강좌를 열고, 화면이 그 강좌의 신청자로 바뀔 때까지 기다린다. */
async function openLottery(page, courseName, applicantCount) {
  await page.getByRole("button", { name: "추첨", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(`^${courseName} `) }).click();
  const lottery = page.getByRole("region", { name: `${courseName} 추첨` });
  await expect(lottery.getByRole("region", { name: "신청자" })).toContainText(`${applicantCount}명`);
  return lottery;
}

/** 멈춤을 눌러 결과가 저장되고 다시 추첨 버튼이 나올 때까지 기다린다. */
async function drawAndStop(lottery) {
  await lottery.getByRole("button", { name: "추첨 시작" }).click();
  await lottery.getByRole("button", { name: "멈춤" }).click();
  await expect(lottery.getByRole("button", { name: "멈춤" })).toBeHidden();
  await expect(lottery.getByText(/결과가 저장되었습니다/)).toBeVisible();
  await expect(lottery.getByRole("button", { name: "다시 추첨" })).toBeVisible();
}

async function numbersOf(listItems) {
  const texts = await listItems.allInnerTexts();
  return texts.map((text) => text.match(MEMBER_NUMBER)[0]);
}

/**
 * 추첨 화면의 결과가 규칙대로인지 본다 (BR-S3, BR-S4, BR-S7).
 * 정원만큼 당첨, 나머지는 대기, 우선 신청은 모두 당첨, 대기 순번은 1부터 차례로, 한 사람이 두 곳에 없다.
 */
async function expectDrawFollowsRules(lottery, { applicants, seats, priority }) {
  const applicantItems = lottery.getByRole("region", { name: "신청자" }).getByRole("listitem");
  const winners = lottery.getByRole("region", { name: "당첨자" });
  const waiting = lottery.getByRole("region", { name: "대기자" });
  const winnerItems = winners.getByRole("listitem");
  const waitingItems = waiting.getByRole("listitem");

  await expect(applicantItems).toHaveCount(applicants);
  await expect(winnerItems).toHaveCount(seats);
  await expect(waitingItems).toHaveCount(applicants - seats);

  const priorityNumbers = await numbersOf(applicantItems.filter({ hasText: "우선" }));
  expect(priorityNumbers).toHaveLength(priority);
  const winnerNumbers = await numbersOf(winnerItems);
  const waitingNumbers = await numbersOf(waitingItems);

  for (const number of priorityNumbers) {
    expect(winnerNumbers, `우선 신청 ${number}는 당첨이어야 한다`).toContain(number);
  }
  await expect(winners.getByText("우선", { exact: true })).toHaveCount(priority);
  await expect(waiting.getByText("우선", { exact: true })).toHaveCount(0);

  const waitingTexts = await waitingItems.allInnerTexts();
  waitingTexts.forEach((text, index) => {
    expect(text.trim(), "대기 순번은 1부터 차례로 붙는다").toMatch(new RegExp(`^${index + 1}\\s`));
  });

  const everyone = [...winnerNumbers, ...waitingNumbers];
  expect(new Set(everyone).size, "한 사람이 당첨과 대기에 겹치지 않는다").toBe(everyone.length);
  expect([...everyone].sort()).toEqual([...(await numbersOf(applicantItems))].sort());
  return { winnerNumbers, waitingNumbers };
}

async function closeSelection(page, lottery, courseName) {
  await lottery.getByRole("button", { name: "선발 마감" }).click();
  const dialog = page.getByRole("dialog", { name: `${courseName}의 선발을 마감할까요?` });
  await dialog.getByRole("button", { name: "선발 마감" }).click();
  await expect(dialog).toBeHidden();
  await expect(lottery.getByText("마감 완료")).toBeVisible();
}

async function openResult(page, courseName) {
  await page.getByRole("button", { name: "선발 결과", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(`^${courseName} `) }).click();
  return page.getByRole("region", { name: `${courseName} 선발 결과` });
}

test("신청자가 정원 이하면 전원 당첨으로 마감하고 선발 결과에 모두 당첨으로 나온다", async ({ page }) => {
  await loginAs(page, DUMMY_ACCOUNTS.admin);

  // 더미 탁구 초급: 정원 12명에 8명 신청(우선 1명 포함)이라 추첨이 필요 없다 (BR-S6)
  const lottery = await openLottery(page, "탁구 초급", 8);
  await expect(lottery.getByRole("button", { name: "전원 당첨" })).toBeVisible();
  await expect(lottery.getByRole("button", { name: "추첨 시작" })).toBeHidden();
  const applicantNumbers = await numbersOf(lottery.getByRole("region", { name: "신청자" }).getByRole("listitem"));

  await lottery.getByRole("button", { name: "전원 당첨" }).click();
  await expect(lottery.getByText(/결과가 저장되었습니다/)).toBeVisible();

  const winners = lottery.getByRole("region", { name: "당첨자" });
  await expect(winners.getByRole("listitem")).toHaveCount(8);
  await expect(lottery.getByRole("region", { name: "대기자" }).getByRole("listitem")).toHaveCount(0);
  await expect(winners.getByText("우선", { exact: true })).toHaveCount(1);
  expect((await numbersOf(winners.getByRole("listitem"))).sort()).toEqual([...applicantNumbers].sort());

  await closeSelection(page, lottery, "탁구 초급");

  const result = await openResult(page, "탁구 초급");
  await expect(result.getByRole("heading", { name: "당첨자 8 / 12명" })).toBeVisible();
  const resultWinners = result.getByRole("region", { name: "당첨자" });
  await expect(resultWinners.getByRole("listitem")).toHaveCount(8);
  await expect(result.getByRole("region", { name: "대기자" }).getByRole("listitem")).toHaveCount(0);
  expect((await numbersOf(resultWinners.getByRole("listitem"))).sort()).toEqual([...applicantNumbers].sort());
  await expectAccessible(page);
});

test("마감 전에 다시 추첨해도 정원, 대기 순번, 우선 규칙이 지켜지고 마감 결과는 마지막 추첨이다", async ({ page }) => {
  await loginAs(page, DUMMY_ACCOUNTS.admin);

  // 더미 요가 초급 2반: 정원 20명에 22명 신청(우선 1명 포함)
  const lottery = await openLottery(page, "요가 초급 2반", 22);
  const rules = { applicants: 22, seats: 20, priority: 1 };

  await drawAndStop(lottery);
  await expectDrawFollowsRules(lottery, rules);

  // 마감 전이라 다시 추첨할 수 있다 (BR-L4). 대화상자에서 확인하면 다시 섞기가 시작된다
  await lottery.getByRole("button", { name: "다시 추첨" }).click();
  const redrawDialog = page.getByRole("dialog", { name: "요가 초급 2반을(를) 다시 추첨할까요?" });
  await redrawDialog.getByRole("button", { name: "다시 추첨" }).click();
  await expect(redrawDialog).toBeHidden();
  await expect(lottery.getByRole("button", { name: "멈춤" })).toBeVisible();
  await lottery.getByRole("button", { name: "멈춤" }).click();
  await expect(lottery.getByRole("button", { name: "멈춤" })).toBeHidden();
  await expect(lottery.getByText(/결과가 저장되었습니다/)).toBeVisible();
  await expect(lottery.getByRole("button", { name: "다시 추첨" })).toBeVisible();
  const second = await expectDrawFollowsRules(lottery, rules);

  // 마감하면 마지막 추첨 결과가 선발 결과로 나오고, 더는 다시 추첨할 수 없다 (BR-L5)
  await closeSelection(page, lottery, "요가 초급 2반");
  await expect(lottery.getByRole("button", { name: "다시 추첨" })).toBeHidden();

  const result = await openResult(page, "요가 초급 2반");
  await expect(result.getByRole("heading", { name: "당첨자 20 / 20명" })).toBeVisible();
  await expect(result.getByRole("heading", { name: "대기자 2명" })).toBeVisible();
  const resultWinnerItems = result.getByRole("region", { name: "당첨자" }).getByRole("listitem");
  const resultWaitingItems = result.getByRole("region", { name: "대기자" }).getByRole("listitem");
  await expect(resultWinnerItems).toHaveCount(20);
  await expect(resultWaitingItems).toHaveCount(2);
  const resultWinners = await numbersOf(resultWinnerItems);
  const resultWaiting = await numbersOf(resultWaitingItems);
  expect([...resultWinners].sort()).toEqual([...second.winnerNumbers].sort());
  expect(resultWaiting).toEqual(second.waitingNumbers);
});

test("추첨한 강좌는 마감 전까지 새 신청을 받지 않고, 마감하면 추가 신청으로 대기 맨 뒤에 받는다", async ({ page }) => {
  await loginAs(page, DUMMY_ACCOUNTS.admin);
  await addMember(page, NEW_MEMBER);

  // 추첨 전에는 요가 초급 2반이 신청 후보에 있다
  let candidates = await openCoursePicker(page, NEW_MEMBER);
  await expect(candidates.getByRole("button", { name: /^요가 초급 2반 ·/ })).toBeVisible();

  const lottery = await openLottery(page, "요가 초급 2반", 22);
  await drawAndStop(lottery);

  // 추첨했으니 신청 탭 후보에서 빠지고, 규칙에 걸린 강좌도 보기를 켜도 나오지 않는다 (BR-L3)
  candidates = await openCoursePicker(page, NEW_MEMBER);
  await expect(candidates.getByRole("button", { name: /^스마트폰 활용 기초 ·/ })).toBeVisible();
  await expect(candidates.getByRole("button", { name: /^요가 초급 2반/ })).toHaveCount(0);
  const includeBlocked = page.getByRole("checkbox", { name: "규칙에 걸린 강좌도 보기" });
  await includeBlocked.check();
  // 켠 상태로 목록이 다시 그려진 뒤(다른 강좌가 그대로 보임)에 요가 초급 2반이 없음을 확인한다
  await expect(includeBlocked).toBeChecked();
  await expect(candidates.getByRole("button", { name: /^스마트폰 활용 기초 ·/ })).toBeVisible();
  await expect(candidates.getByRole("button", { name: /^요가 초급 2반/ })).toHaveCount(0);

  // 신규 접수 탭의 후보에서도 빠진다
  await page.getByRole("button", { name: "신규 접수", exact: true }).click();
  await page.getByRole("button", { name: /^1번째 강좌 고르기/ }).click();
  const intakeCandidates = page.getByRole("region", { name: "1번째 강좌 후보" });
  await expect(intakeCandidates.getByRole("button", { name: /^스마트폰 활용 기초 ·/ })).toBeVisible();
  await expect(intakeCandidates.getByRole("button", { name: /^요가 초급 2반/ })).toHaveCount(0);

  // 선발 마감 뒤에는 추가 신청으로 받는다. 대기자가 2명 남아 있으니 대기 3번째다 (BR-X2)
  await page.getByRole("button", { name: "추첨", exact: true }).click();
  await page.getByRole("button", { name: /^요가 초급 2반 / }).click();
  await closeSelection(page, lottery, "요가 초급 2반");

  candidates = await openCoursePicker(page, NEW_MEMBER);
  const additional = candidates.getByRole("button", { name: /^요가 초급 2반 ·.*추가 신청: 대기 3번째/ });
  await expect(additional).toBeVisible();
  await additional.click();
  await page.getByRole("button", { name: "선택한 강좌 신청하기" }).click();
  await expect(page.getByText("이미 신청됨")).toBeVisible();

  const result = await openResult(page, "요가 초급 2반");
  const waiting = result.getByRole("region", { name: "대기자" });
  await expect(waiting.getByRole("listitem")).toHaveCount(3);
  await expect(waiting.getByRole("listitem").filter({ hasText: NEW_MEMBER.number })).toContainText(/^3/);
});

test("우선 배정 사유가 여럿 붙은 신청도 한 자리만 차지하고 사유 이름은 추첨 화면에 나오지 않는다", async ({ page }) => {
  await loginAs(page, DUMMY_ACCOUNTS.admin);
  await addMember(page, NEW_MEMBER);

  // 더미 스마트폰 활용 기초: 정원 20명에 36명 신청, 우선 1명. 새 회원이 신청하고 사유 두 개를 붙인다 (BR-S12)
  const candidates = await openCoursePicker(page, NEW_MEMBER);
  await candidates.getByRole("button", { name: /^스마트폰 활용 기초 ·/ }).click();
  await page.getByRole("button", { name: "선택한 강좌 신청하기" }).click();
  await expect(page.getByText("이미 신청됨")).toBeVisible();

  const reasonButton = page.getByRole("button", { name: /^스마트폰 활용 기초 우선 배정:/ });
  await expect(reasonButton).toHaveAccessibleName("스마트폰 활용 기초 우선 배정: 없음");
  await reasonButton.click();
  const reasons = page.getByRole("group", { name: "스마트폰 활용 기초 우선 배정" });
  // 저장이 끝난 뒤에야 체크가 바뀌므로 check() 대신 누르고 바뀜을 기다린다
  await reasons.getByRole("checkbox", { name: "반장" }).click();
  await expect(reasons.getByRole("checkbox", { name: "반장" })).toBeChecked();
  await expect(reasonButton).toHaveAccessibleName("스마트폰 활용 기초 우선 배정: 반장");
  await reasons.getByRole("checkbox", { name: "국가유공자" }).click();
  await expect(reasons.getByRole("checkbox", { name: "국가유공자" })).toBeChecked();
  await expect(reasonButton).toHaveAccessibleName("스마트폰 활용 기초 우선 배정: 국가유공자 외 1건");

  // 사유가 둘이어도 우선 신청은 한 명으로 센다: 더미 1명 + 새 회원 = 우선 2명
  const lottery = await openLottery(page, "스마트폰 활용 기초", 37);
  await expect(lottery.getByText("우선 2 · 일반 35")).toBeVisible();
  await drawAndStop(lottery);
  const { winnerNumbers } = await expectDrawFollowsRules(lottery, { applicants: 37, seats: 20, priority: 2 });
  expect(winnerNumbers).toContain(NEW_MEMBER.number);
  // 신청자 앞에서 띄우는 화면이라 사유 이름은 보이지 않는다 (BR-S15)
  await expect(lottery.getByText(/반장|국가유공자/)).toHaveCount(0);

  await closeSelection(page, lottery, "스마트폰 활용 기초");
  const result = await openResult(page, "스마트폰 활용 기초");
  await expect(result.getByRole("heading", { name: "당첨자 20 / 20명" })).toBeVisible();
  const resultWinners = result.getByRole("region", { name: "당첨자" });
  await expect(resultWinners.getByRole("listitem").filter({ hasText: NEW_MEMBER.number })).toContainText("우선");
  await expect(resultWinners.getByText("우선", { exact: true })).toHaveCount(2);
  await expect(result.getByRole("region", { name: "대기자" }).getByText("우선", { exact: true })).toHaveCount(0);
  await expect(result.getByText(/반장|국가유공자/)).toHaveCount(0);
});

test("더미에 사유가 둘 붙은 신청이 있는 강좌는 우선 신청 두 명이 모두 당첨한다", async ({ page }) => {
  await loginAs(page, DUMMY_ACCOUNTS.admin);

  // 더미 요가 초급 1반: 정원 20명에 40명 신청. 우선 2명 중 한 명(10-10001)은 사유가 둘이다
  const lottery = await openLottery(page, "요가 초급 1반", 40);
  await expect(lottery.getByText("우선 2 · 일반 38")).toBeVisible();
  await drawAndStop(lottery);
  const { winnerNumbers } = await expectDrawFollowsRules(lottery, { applicants: 40, seats: 20, priority: 2 });
  expect(winnerNumbers).toContain("10-10001");
  await expect(lottery.getByText(/반장|국가유공자/)).toHaveCount(0);
});
