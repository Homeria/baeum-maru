import { DUMMY_ACCOUNTS, expect, loginAs, test } from "./fixtures.mjs";

// 역할별 접근과 포기·대기자 승격 화면 통합 테스트 세 번째 묶음 (#231).
// 업무 규칙: "직원과 접근"의 역할별 표(BR-K3), 확정·포기(BR-C3), 대기자와 승격(BR-W1~W8).
// 추첨 순서는 무작위라 이름이 아니라 규칙(인원 수, 대기 순번, 연락 차례)으로 단언한다.
// 더미 데이터(just seed)에는 선발을 마감한 서예(빈자리 1, 대기 2, 포기 2)가 있어 역할 검사에 쓴다.

const MEMBER_NUMBER = /\d{2}-\d{5}/;

/** 역할마다 화면에서 되어야 하는 것(true)과 안 되어야 하는 것(false). */
const ROLES = {
  admin: {
    label: "관리자",
    account: DUMMY_ACCOUNTS.admin,
    adminMenus: true, // 직원 관리, 기기·백업, 기관 이름 고치기
    registerMember: true,
    deleteMember: true,
    editCourse: true,
    drawAndClose: true,
    addPriorityReason: true,
    contactAndAbandon: true,
    correctAbandon: true,
    rawExport: true,
    writeMemo: true,
    deleteApplication: true,
    intake: true,
  },
  staff: {
    label: "직원",
    account: DUMMY_ACCOUNTS.staff,
    adminMenus: false,
    registerMember: true,
    deleteMember: true,
    editCourse: true,
    drawAndClose: true,
    addPriorityReason: false,
    contactAndAbandon: true,
    correctAbandon: false,
    rawExport: true,
    writeMemo: true,
    deleteApplication: true,
    intake: true,
  },
  tempStaff: {
    label: "임시 직원",
    account: DUMMY_ACCOUNTS.tempStaff,
    adminMenus: false,
    registerMember: true,
    deleteMember: false,
    editCourse: false,
    drawAndClose: false,
    addPriorityReason: false,
    contactAndAbandon: false,
    correctAbandon: false,
    rawExport: false,
    writeMemo: true,
    deleteApplication: true,
    intake: true,
  },
  readOnly: {
    label: "조회 전용",
    account: DUMMY_ACCOUNTS.readOnly,
    adminMenus: false,
    registerMember: false,
    deleteMember: false,
    editCourse: false,
    drawAndClose: false,
    addPriorityReason: false,
    contactAndAbandon: false,
    correctAbandon: false,
    rawExport: false,
    writeMemo: false,
    deleteApplication: false,
    intake: false,
  },
};

/** 있어야 하면 보이고, 없어야 하면 화면에 아예 없다. */
async function expectPresence(locator, allowed, message) {
  if (allowed) {
    await expect(locator.first(), `${message}: 보여야 한다`).toBeVisible();
  } else {
    await expect(locator, `${message}: 없어야 한다`).toHaveCount(0);
  }
}

function menu(page, name) {
  return page.getByRole("navigation").getByRole("button", { name, exact: true });
}

for (const [key, role] of Object.entries(ROLES)) {
  test(`${role.label} 계정은 역할표대로 메뉴와 버튼이 보인다 (BR-K3)`, async ({ page }) => {
    await loginAs(page, role.account);

    // 모두 볼 수 있는 메뉴는 누구에게나 있다 (메뉴가 다 그려졌다는 신호이니 없는 것을 보기 전에 먼저 본다)
    for (const name of ["회원", "강좌", "신청", "추첨", "선발 결과", "공용 메모", "학기", "기초 정보"]) {
      await expect(menu(page, name)).toBeVisible();
    }
    // 기관 이름이 보이면 헤더 영역도 그려진 것이다 (기관 이름 고치기 버튼 부재를 보기 전 신호)
    await expect(page.getByRole("complementary", { name: "주 메뉴" }).getByText("배움 문화센터")).toBeVisible();
    // 메뉴: 직원 관리, 기기·백업, 기관 이름 고치기는 관리자만, 신규 접수는 조회 전용에게 없다
    await expectPresence(menu(page, "직원 관리"), role.adminMenus, "직원 관리 메뉴");
    await expectPresence(menu(page, "기기·백업"), role.adminMenus, "기기·백업 메뉴");
    await expectPresence(page.getByRole("button", { name: "기관 이름 고치기" }), role.adminMenus, "기관 이름 고치기");
    await expectPresence(menu(page, "신규 접수"), role.intake, "신규 접수 메뉴");

    // 회원: 추가는 조회 전용만 못 하고, 회원 삭제는 관리자·직원만 한다
    await menu(page, "회원").click();
    await page.getByRole("searchbox", { name: "회원 찾기" }).fill("10-10001");
    const memberRow = page.getByRole("row", { name: /10-10001/ });
    await expect(memberRow).toBeVisible();
    await expectPresence(page.getByRole("button", { name: "+ 회원 추가" }), role.registerMember, "회원 추가 버튼");
    if (role.registerMember) {
      await memberRow.getByRole("button", { name: "고치기" }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByRole("button", { name: "회원 저장" })).toBeVisible();
      await expectPresence(dialog.getByRole("button", { name: "회원 삭제" }), role.deleteMember, "회원 삭제 버튼");
      await dialog.getByRole("button", { name: "취소" }).click();
      await expect(dialog).toBeHidden();
    } else {
      await expect(page.getByRole("button", { name: "고치기" })).toHaveCount(0);
    }

    // 강좌, 학기, 기초 정보 바꾸기는 관리자·직원만
    await menu(page, "강좌").click();
    await expect(page.getByRole("table", { name: "강좌 목록" }).getByRole("row", { name: /요가 초급 1반/ })).toBeVisible();
    await expectPresence(page.getByRole("button", { name: "+ 강좌 추가" }), role.editCourse, "강좌 추가 버튼");
    await expectPresence(page.getByRole("button", { name: "고치기" }), role.editCourse, "강좌 고치기 버튼");

    await menu(page, "학기").click();
    await expect(page.getByRole("region", { name: "학기 목록" })).toBeVisible();
    await expectPresence(page.getByRole("button", { name: "+ 새 학기 준비" }), role.editCourse, "새 학기 버튼");

    await menu(page, "기초 정보").click();
    await expect(page.getByRole("searchbox", { name: "과목 이름 검색" })).toBeVisible();
    await expectPresence(page.getByRole("button", { name: "+ 과목 추가" }), role.editCourse, "과목 추가 버튼");

    // 우선 배정 사유 목록은 관리자만 바꾼다
    await page.getByRole("tab", { name: "우선 배정 사유" }).click();
    // 헤더 줄 다음에 데이터 줄이 하나 이상 그려진 뒤에 없는 것을 본다
    await expect(page.getByRole("table", { name: "우선 배정 사유 목록" }).getByRole("row").nth(1)).toBeVisible();
    await expectPresence(page.getByRole("button", { name: "+ 사유 추가" }), role.addPriorityReason, "사유 추가 버튼");
    await expectPresence(page.getByRole("button", { name: "고치기" }), role.addPriorityReason, "사유 고치기 버튼");

    // 신청 지우기는 조회 전용만 못 한다
    await menu(page, "신청").click();
    await page.getByRole("searchbox", { name: "회원 찾기" }).fill("10-10001");
    await page.getByRole("row", { name: /10-10001/ }).click();
    await expect(page.getByText(/김민희 · 2 \/ 최대 3개/)).toBeVisible();
    await expectPresence(page.getByRole("button", { name: "신청 삭제" }), role.deleteApplication, "신청 삭제 버튼");

    // 공용 메모 쓰기는 조회 전용만 못 한다
    await menu(page, "공용 메모").click();
    await expect(page.getByText("등록된 공용 메모가 없습니다.")).toBeVisible();
    await expectPresence(page.getByRole("textbox", { name: "새 메모" }), role.writeMemo, "새 메모 칸");
    await expectPresence(page.getByRole("button", { name: "등록", exact: true }), role.writeMemo, "메모 등록 버튼");
  });

  test(`${role.label} 계정의 추첨 탭과 선발 결과 탭은 할 수 있는 일만 보여 준다 (BR-K3, BR-P10, BR-P5)`, async ({ page }) => {
    await loginAs(page, role.account);

    // 추첨 탭: 추첨과 선발 마감은 관리자·직원만 (더미 탁구 초급은 전원 당첨 대상)
    await menu(page, "추첨").click();
    await page.getByRole("button", { name: /^탁구 초급 / }).click();
    const lottery = page.getByRole("region", { name: "탁구 초급 추첨" });
    await expect(lottery.getByRole("region", { name: "신청자" })).toContainText("8명");
    await expectPresence(lottery.getByRole("button", { name: "전원 당첨" }), role.drawAndClose, "전원 당첨 버튼");
    await expectPresence(lottery.getByRole("button", { name: "선발 마감" }), role.drawAndClose, "선발 마감 버튼");

    // 선발 결과 탭: 포기·연락 결과는 관리자·직원만, 바로잡기는 관리자만, 연락처는 관리자·직원에게만 보인다
    await menu(page, "선발 결과").click();
    await page.getByRole("button", { name: /^서예 / }).click();
    const result = page.getByRole("region", { name: "서예 선발 결과" });
    const winners = result.getByRole("region", { name: "당첨자" });
    const waiting = result.getByRole("region", { name: "대기자" });
    await expect(winners.getByRole("heading", { name: "당첨자 14 / 15명" })).toBeVisible();
    await expect(waiting.getByRole("listitem").filter({ hasText: "장미분" })).toContainText(/연락할 차례\s*·\s*대기 3번/);

    await expectPresence(winners.getByRole("button", { name: "포기" }), role.contactAndAbandon, "당첨자 포기 버튼");
    await expectPresence(waiting.getByRole("button", { name: "승격" }), role.contactAndAbandon, "승격 버튼");
    await expectPresence(waiting.getByRole("button", { name: "연락 안 됨" }), role.contactAndAbandon, "연락 안 됨 버튼");
    await expectPresence(waiting.getByRole("button", { name: "연락·포기" }), role.contactAndAbandon, "연락·포기 버튼");

    if (role.contactAndAbandon) {
      await expect(waiting).toContainText("010-0000-0169");
    } else {
      await expect(result.getByText(/010-\d{4}-\d{4}/)).toHaveCount(0);
      await expect(waiting).toContainText("장미분 (13-10169)");
    }

    await result.getByRole("button", { name: /^포기 2명 보기/ }).click();
    const abandoned = result.getByRole("region", { name: "포기" });
    await expect(abandoned.getByRole("listitem")).toHaveCount(2);
    await expectPresence(abandoned.getByRole("button", { name: "바로잡기" }), role.correctAbandon, "포기 바로잡기 버튼");

    // 내보내기: 원본 명단은 관리자·직원만, 게시용 명단은 모두 (이때 연락처와 생년월일은 늘 가린다)
    await page.getByRole("button", { name: "명단·출석부 내보내기" }).click();
    const exportDialog = page.getByRole("dialog", { name: "명단·출석부 내보내기" });
    await expect(exportDialog).toBeVisible();
    await expect(exportDialog.getByRole("radio", { name: /^게시용 명단 \(강좌별\)/ })).toBeVisible();
    await expectPresence(exportDialog.getByRole("radio", { name: /^원본 명단/ }), role.rawExport, "원본 명단 종류");
    await expectPresence(exportDialog.getByRole("radio", { name: /^출석부/ }), role.rawExport, "출석부 종류");
    await expect(exportDialog.getByRole("radio", { name: /^게시용 명단 \(회원별\)/ })).toBeVisible();
    if (!role.rawExport) {
      await expect(exportDialog.getByRole("checkbox", { name: "연락처 (늘 가림)" })).toBeVisible();
      await expect(exportDialog.getByRole("checkbox", { name: "생년월일 (늘 가림)" })).toBeVisible();
    }
  });
}

// 포기와 승격

/** 추첨 탭에서 요가 초급 2반(정원 20, 신청 22)을 추첨하고 마감한다. 결과는 선발 결과 탭으로 열어 돌려준다. */
async function drawCloseAndOpenResult(page) {
  await menu(page, "추첨").click();
  await page.getByRole("button", { name: /^요가 초급 2반 / }).click();
  const lottery = page.getByRole("region", { name: "요가 초급 2반 추첨" });
  await expect(lottery.getByRole("region", { name: "신청자" })).toContainText("22명");
  await lottery.getByRole("button", { name: "추첨 시작" }).click();
  await lottery.getByRole("button", { name: "멈춤" }).click();
  await expect(lottery.getByRole("button", { name: "멈춤" })).toBeHidden();
  await expect(lottery.getByText(/결과가 저장되었습니다/)).toBeVisible();
  await expect(lottery.getByRole("button", { name: "다시 추첨" })).toBeVisible();

  // 마감 전에는 선발 결과 탭에 이 강좌가 없어 포기를 받을 수 없다 (BR-C3)
  await menu(page, "선발 결과").click();
  const closedCourses = page.getByRole("list", { name: "마감한 강좌 목록" });
  await expect(closedCourses.getByRole("listitem").filter({ hasText: "서예" })).toBeVisible();
  await expect(closedCourses).not.toContainText("요가 초급 2반");

  await menu(page, "추첨").click();
  await page.getByRole("button", { name: /^요가 초급 2반 / }).click();
  await lottery.getByRole("button", { name: "선발 마감" }).click();
  const closeDialog = page.getByRole("dialog", { name: "요가 초급 2반의 선발을 마감할까요?" });
  await closeDialog.getByRole("button", { name: "선발 마감" }).click();
  await expect(closeDialog).toBeHidden();
  await expect(lottery.getByText("마감 완료")).toBeVisible();

  await menu(page, "선발 결과").click();
  await page.getByRole("button", { name: /^요가 초급 2반 / }).click();
  const result = page.getByRole("region", { name: "요가 초급 2반 선발 결과" });
  await expect(result.getByRole("heading", { name: "당첨자 20 / 20명" })).toBeVisible();
  await expect(result.getByRole("heading", { name: "대기자 2명" })).toBeVisible();
  return result;
}

/** "이름 (회원번호)" 모양의 줄에서 회원번호를 뽑는다. */
function memberNumberOf(text) {
  return text.match(MEMBER_NUMBER)[0];
}

async function abandonWinner(page, result, winnerItem) {
  await winnerItem.getByRole("button", { name: "포기" }).click();
  const dialog = page.getByRole("dialog", { name: "포기로 바꿀까요?" });
  await dialog.getByRole("button", { name: "포기로 바꾸기" }).click();
  await expect(dialog).toBeHidden();
}

test("당첨자가 포기하면 빈자리 하나가 생기고 대기 1번이 연락할 차례가 되어 승격하면 정원이 다시 찬다 (BR-C3, BR-W1~W7)", async ({ page }) => {
  test.setTimeout(60_000);
  await loginAs(page, DUMMY_ACCOUNTS.admin);
  const result = await drawCloseAndOpenResult(page);
  const winners = result.getByRole("region", { name: "당첨자" });
  const waiting = result.getByRole("region", { name: "대기자" });

  await expect(waiting.getByRole("listitem")).toHaveCount(2);
  const waitingBefore = await waiting.getByRole("listitem").allInnerTexts();
  const first = memberNumberOf(waitingBefore[0]);
  const second = memberNumberOf(waitingBefore[1]);
  await expect(waiting.getByText("빈자리 없음")).toBeVisible();
  // 빈자리가 없으면 연락할 차례도, 승격 버튼도 없다 (BR-W1, BR-W3)
  await expect(waiting.getByRole("button", { name: "승격" })).toHaveCount(0);
  await expect(waiting.getByText(/연락할 차례/)).toHaveCount(0);

  await expect(winners.getByRole("listitem")).toHaveCount(20);
  const leaverNumber = memberNumberOf(await winners.getByRole("listitem").nth(3).innerText());
  await abandonWinner(page, result, winners.getByRole("listitem").filter({ hasText: leaverNumber }));

  await expect(winners.getByRole("heading", { name: "당첨자 19 / 20명" })).toBeVisible();
  await expect(winners.getByText(leaverNumber)).toHaveCount(0);
  await expect(waiting.getByText("빈자리 1 · 연락 차례")).toBeVisible();
  // 대기 1번이 연락할 차례이고 순번은 그대로다
  const firstItem = waiting.getByRole("listitem").filter({ hasText: first });
  await expect(firstItem).toContainText("연락할 차례 · 대기 1번");
  await expect(waiting.getByRole("listitem").filter({ hasText: second })).not.toContainText("연락할 차례");

  await result.getByRole("button", { name: /^포기 1명 보기/ }).click();
  const abandoned = result.getByRole("region", { name: "포기" });
  await expect(abandoned.getByRole("listitem").filter({ hasText: leaverNumber })).toContainText("당첨에서 포기");

  await firstItem.getByRole("button", { name: "승격" }).click();
  // 승격은 확인 창 없이 바로 처리된다
  await expect(winners.getByRole("heading", { name: "당첨자 20 / 20명" })).toBeVisible();
  await expect(winners.getByRole("listitem").filter({ hasText: first })).toContainText("대기 1번에서 승격");
  await expect(waiting.getByRole("heading", { name: "대기자 1명" })).toBeVisible();
  // 앞사람이 빠져도 남은 대기자의 순번은 당겨지지 않는다 (BR-W6)
  const rest = waiting.getByRole("listitem");
  await expect(rest).toHaveCount(1);
  await expect(rest).toContainText(second);
  await expect(rest).toHaveText(/^2\D/);
  await expect(waiting.getByText("빈자리 없음")).toBeVisible();
  await expect(waiting.getByRole("button", { name: "승격" })).toHaveCount(0);
});

test("대기 1번이 연락 안 됨이면 다음 순번이 연락할 차례가 되고, 대기자가 포기하면 포기 칸에 대기에서 포기로 남는다 (BR-W4, BR-W5)", async ({ page }) => {
  test.setTimeout(60_000);
  await loginAs(page, DUMMY_ACCOUNTS.admin);
  const result = await drawCloseAndOpenResult(page);
  const winners = result.getByRole("region", { name: "당첨자" });
  const waiting = result.getByRole("region", { name: "대기자" });

  await expect(waiting.getByRole("listitem")).toHaveCount(2);
  const waitingBefore = await waiting.getByRole("listitem").allInnerTexts();
  const first = memberNumberOf(waitingBefore[0]);
  const second = memberNumberOf(waitingBefore[1]);

  await expect(winners.getByRole("listitem")).toHaveCount(20);
  const leaverNumber = memberNumberOf(await winners.getByRole("listitem").nth(0).innerText());
  await abandonWinner(page, result, winners.getByRole("listitem").filter({ hasText: leaverNumber }));
  const firstItem = waiting.getByRole("listitem").filter({ hasText: first });
  const secondItem = waiting.getByRole("listitem").filter({ hasText: second });
  await expect(firstItem).toContainText("연락할 차례 · 대기 1번");

  // 연락이 안 되면 순번은 그대로 두고 다음 순번이 연락할 차례가 된다
  await firstItem.getByRole("button", { name: "연락 안 됨" }).click();
  await expect(firstItem).toContainText("연락 안 됨 1회");
  await expect(firstItem).not.toContainText("연락할 차례");
  await expect(secondItem).toContainText("연락할 차례 · 대기 2번");

  // 대기자가 먼저 포기를 알려 오면 포기로 바꾼다
  await firstItem.getByRole("button", { name: "연락·포기" }).click();
  const contactDialog = page.getByRole("dialog");
  await expect(contactDialog).toBeVisible();
  await contactDialog.getByRole("button", { name: "포기로 바꾸기" }).click();
  await expect(contactDialog).toBeHidden();

  await expect(waiting.getByRole("heading", { name: "대기자 1명" })).toBeVisible();
  await result.getByRole("button", { name: /^포기 2명 보기/ }).click();
  const abandoned = result.getByRole("region", { name: "포기" });
  await expect(abandoned.getByRole("listitem")).toHaveCount(2);
  await expect(abandoned.getByRole("listitem").filter({ hasText: first })).toContainText("대기에서 포기");

  // 남은 대기 2번은 순번을 유지한 채 연락할 차례다
  await expect(secondItem).toContainText("연락할 차례 · 대기 2번");
});
