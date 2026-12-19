import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { CourseResultResponse } from "../../../api/generated/CourseResultResponse";
import type { CourseStatusResponse } from "../../../api/generated/CourseStatusResponse";
import type { TermResponse } from "../../../api/generated/TermResponse";
import { saveFile } from "../../../api/saveFile";
import { setSession, type Session } from "../../../api/session";
import { ToastProvider } from "../../../components/overlay/ToastProvider";
import { listCourses, listCourseStatuses } from "../courses";
import { listTerms } from "../terms";
import {
  confirmApplication,
  correctConfirmation,
  correctWithdrawal,
  getCourseResult,
  recordContact,
  withdraw,
} from "./api";
import { exportRoster } from "./rostersApi";
import { SelectionResultsPage } from "./SelectionResultsPage";

vi.mock("./api", () => ({
  getCourseResult: vi.fn(),
  withdraw: vi.fn(),
  recordContact: vi.fn(),
  correctWithdrawal: vi.fn(),
  confirmApplication: vi.fn(),
  correctConfirmation: vi.fn(),
}));

vi.mock("./rostersApi", () => ({
  exportRoster: vi.fn(),
}));

vi.mock("../../../api/saveFile", () => ({
  saveFile: vi.fn(),
}));

vi.mock("../terms/api", () => ({
  listTerms: vi.fn(),
}));

vi.mock("../courses/api", () => ({
  listCourses: vi.fn(),
  listCourseStatuses: vi.fn(),
}));

const SAMPLE_TERM: TermResponse = {
  id: 1,
  name: "2026년 2학기",
  startsOn: "2026-09-01",
  endsOn: "2026-12-20",
  confirmationRequired: false,
  timeOverlapRule: true,
  sameSubjectRule: true,
  maxApplications: null,
  courseCount: 1,
};

const SAMPLE_COURSE: CourseResponse = {
  id: 100,
  termId: 1,
  number: null,
  subjectId: 1,
  subjectName: "서예",
  level: "초급",
  section: "1반",
  takesApplications: true,
  capacity: 2,
  instructorId: null,
  instructorName: null,
  schedules: [
    {
      weekday: 1,
      start: "10:00",
      end: "11:30",
      room: { id: 1, building: "본관", name: "201호" },
    },
    {
      weekday: 3,
      start: "10:00",
      end: "11:30",
      room: { id: 1, building: "본관", name: "201호" },
    },
  ],
};

const SAMPLE_STATUS: CourseStatusResponse = {
  courseId: 100,
  applicationCount: 2,
  guaranteedCount: 1,
  selectionStage: "closed",
  selectionSummary: {
    selected: 1,
    unconfirmed: 0,
    waitlisted: 1,
    withdrawn: 1,
    openSeats: 1,
    nextAdditional: { kind: "waitlisted", waitlistNumber: 2 },
  },
};

const SAMPLE_RESULT: CourseResultResponse = {
  capacity: 2,
  openSeats: 1,
  canRecord: true,
  canCorrect: true,
  selected: [
    {
      member: { applicationId: 1, memberName: "김당첨", memberNo: "M001" },
      phoneNumber: null,
      guaranteed: true,
      waitlistNumber: null,
      confirmed: false,
    },
  ],
  waitlisted: [
    {
      member: { applicationId: 2, memberName: "이대기", memberNo: "M002" },
      phoneNumber: "01022223333",
      waitlistNumber: 1,
      lastContact: "unreachable",
      lastContactAt: null,
      unreachableCount: 2,
      contactTurn: true,
    },
    {
      member: { applicationId: 5, memberName: "정차순", memberNo: "M005" },
      phoneNumber: "01055556666",
      waitlistNumber: 2,
      lastContact: null,
      lastContactAt: null,
      unreachableCount: 0,
      contactTurn: false,
    },
  ],
  withdrawn: [
    {
      member: { applicationId: 3, memberName: "박포기", memberNo: "M003" },
      withdrawnFrom: "selected",
      withdrawnAt: "2027-01-01T00:00:00.000Z",
      waitlistNumber: null,
    },
  ],
};

function renderPage(role: Session["staff"]["role"] = "admin") {
  setSession({
    token: "tok",
    staff: { id: 1, name: "직원1", role },
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <SelectionResultsPage />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.mocked(listTerms).mockResolvedValue({ items: [SAMPLE_TERM] });
  vi.mocked(listCourses).mockResolvedValue({ items: [SAMPLE_COURSE] });
  vi.mocked(listCourseStatuses).mockResolvedValue({ items: [SAMPLE_STATUS] });
  vi.mocked(getCourseResult).mockResolvedValue(SAMPLE_RESULT);
  vi.mocked(withdraw).mockResolvedValue(undefined);
  vi.mocked(recordContact).mockResolvedValue(undefined);
  vi.mocked(correctWithdrawal).mockResolvedValue(undefined);
  vi.mocked(confirmApplication).mockResolvedValue(undefined);
  vi.mocked(correctConfirmation).mockResolvedValue(undefined);
  vi.mocked(exportRoster).mockResolvedValue(new Uint8Array([1, 2, 3]));
  vi.mocked(saveFile).mockResolvedValue("/tmp/roster.xlsx");
});

test("연락할 차례 카드에서 바로 승격·연락 안 됨을 기록하고 포기 창에서 거절과 본인 포기를 처리한다", async () => {
  const user = userEvent.setup();
  renderPage("admin");

  expect(
    await screen.findByText("선발 마감 1개 · 빈자리 1개"),
  ).toBeInTheDocument();
  expect(
    await screen.findByText("월·수 10:00~11:30 · 201호"),
  ).toBeInTheDocument();

  const waitlisted = await screen.findByRole("region", { name: "대기자" });
  expect(
    within(waitlisted).getByText("연락할 차례 · 대기 1번"),
  ).toBeInTheDocument();
  expect(within(waitlisted).getByText("연락 안 됨 2회")).toBeInTheDocument();
  expect(within(waitlisted).getByText("010-2222-3333")).toBeInTheDocument();

  await user.click(within(waitlisted).getByRole("button", { name: "승격" }));
  expect(recordContact).toHaveBeenCalledWith(2, "accepted");
  expect(await screen.findByRole("status")).toHaveTextContent(
    "수락 이대기 → 당첨",
  );

  await user.click(
    within(waitlisted).getByRole("button", { name: "연락 안 됨" }),
  );
  expect(recordContact).toHaveBeenCalledWith(2, "unreachable");

  await user.click(within(waitlisted).getByRole("button", { name: "포기" }));
  const declineDialog = screen.getByRole("dialog", {
    name: "대기자 포기 처리",
  });
  expect(
    within(declineDialog).getByRole("button", { name: "취소" }),
  ).toHaveFocus();
  await user.click(
    within(declineDialog).getByRole("button", { name: "거절로 포기" }),
  );
  expect(recordContact).toHaveBeenCalledWith(2, "declined");

  await user.click(within(waitlisted).getByRole("button", { name: "포기" }));
  const selfWithdrawDialog = screen.getByRole("dialog", {
    name: "대기자 포기 처리",
  });
  await user.type(
    within(selfWithdrawDialog).getByLabelText("사유 (선택)"),
    "본인 전화",
  );
  await user.click(
    within(selfWithdrawDialog).getByRole("button", { name: "포기로 바꾸기" }),
  );
  expect(withdraw).toHaveBeenCalledWith(2, "본인 전화");

  // 다음 순번 대기자는 연락·포기 창을 열어 수락·거절·본인 포기를 기록할 수 있다
  await user.click(
    within(waitlisted).getByRole("button", { name: "연락·포기" }),
  );
  const contactDialog = screen.getByRole("dialog", {
    name: "대기자 연락·포기 처리",
  });
  expect(within(contactDialog).getByText(/010-5555-6666/)).toBeInTheDocument();
  await user.click(within(contactDialog).getByRole("button", { name: "취소" }));
});

test("포기 열은 기본 접혀 있고 토글 버튼으로 펼쳐 바로잡기를 실행한다", async () => {
  const user = userEvent.setup();
  renderPage("admin");

  await screen.findByRole("region", { name: "당첨자" });
  expect(
    screen.queryByRole("region", { name: "포기" }),
  ).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "포기 1명 보기 >" }));
  const withdrawn = screen.getByRole("region", { name: "포기" });
  expect(within(withdrawn).getByText("박포기 (M003)")).toBeInTheDocument();
  expect(within(withdrawn).getByText(/당첨에서 포기/)).toBeInTheDocument();
  expect(
    within(withdrawn).getByText(
      "실수로 포기 처리했다면 바로잡기로 되돌립니다.",
    ),
  ).toBeInTheDocument();

  await user.click(within(withdrawn).getByRole("button", { name: "바로잡기" }));
  const dialog = screen.getByRole("dialog", {
    name: "잘못 처리한 포기를 바로잡을까요?",
  });
  await user.click(within(dialog).getByRole("button", { name: "바로잡기" }));
  expect(correctWithdrawal).not.toHaveBeenCalled();
  expect(
    within(dialog).getByText("바로잡는 사유를 적어 주세요"),
  ).toBeInTheDocument();

  await user.type(within(dialog).getByLabelText("사유"), "잘못 누름");
  await user.click(within(dialog).getByRole("button", { name: "바로잡기" }));
  expect(correctWithdrawal).toHaveBeenCalledWith(3, "잘못 누름");

  await user.click(screen.getByRole("button", { name: "포기 1명 접기 <" }));
  expect(
    screen.queryByRole("region", { name: "포기" }),
  ).not.toBeInTheDocument();
});

test("왼쪽 필터 칩으로 빈자리와 미확정 강좌만 걸러 본다", async () => {
  const user = userEvent.setup();
  vi.mocked(listTerms).mockResolvedValue({
    items: [{ ...SAMPLE_TERM, confirmationRequired: true }],
  });
  vi.mocked(listCourses).mockResolvedValue({
    items: [
      SAMPLE_COURSE,
      {
        ...SAMPLE_COURSE,
        id: 200,
        subjectName: "요가",
        level: "중급",
        section: null,
      },
    ],
  });
  vi.mocked(listCourseStatuses).mockResolvedValue({
    items: [
      {
        ...SAMPLE_STATUS,
        selectionSummary: {
          ...SAMPLE_STATUS.selectionSummary!,
          openSeats: 1,
          unconfirmed: 0,
        },
      },
      {
        courseId: 200,
        applicationCount: 2,
        guaranteedCount: 0,
        selectionStage: "closed",
        selectionSummary: {
          selected: 2,
          unconfirmed: 1,
          waitlisted: 0,
          withdrawn: 0,
          openSeats: 0,
          nextAdditional: { kind: "waitlisted", waitlistNumber: 1 },
        },
      },
    ],
  });
  renderPage("admin");

  const list = await screen.findByRole("list", { name: "마감한 강좌 목록" });
  expect(within(list).getByText("서예 초급 1반")).toBeInTheDocument();
  expect(within(list).getByText("요가 중급")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "빈자리 1" }));
  expect(within(list).getByText("서예 초급 1반")).toBeInTheDocument();
  expect(within(list).queryByText("요가 중급")).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "미확정 1" }));
  expect(within(list).queryByText("서예 초급 1반")).not.toBeInTheDocument();
  expect(within(list).getByText("요가 중급")).toBeInTheDocument();
});

test("명단·출석부 내보내기 창은 조회 전용에게 원본 명단과 출석부를 숨기고 파일을 저장한다", async () => {
  const user = userEvent.setup();
  renderPage("read_only");

  await user.click(
    await screen.findByRole("button", { name: "명단·출석부 내보내기" }),
  );
  const dialog = screen.getByRole("dialog", { name: "명단·출석부 내보내기" });
  expect(
    within(dialog).getByText(
      "2026년 2학기 기준 · 개인정보가 담긴 파일은 사용 후 안전하게 관리하세요.",
    ),
  ).toBeInTheDocument();
  expect(
    within(dialog).queryByRole("radio", { name: /원본 명단/ }),
  ).not.toBeInTheDocument();
  expect(
    within(dialog).queryByRole("radio", { name: /출석부/ }),
  ).not.toBeInTheDocument();

  await user.click(
    within(dialog).getByRole("button", {
      name: "게시용 강좌별 내보내기 (.xlsx)",
    }),
  );
  expect(exportRoster).toHaveBeenCalledTimes(1);
  expect(saveFile).toHaveBeenCalledTimes(1);
  const statusRegion = screen.getByRole("status");
  expect(
    await within(statusRegion).findByText("명단 저장"),
  ).toBeInTheDocument();
  expect(statusRegion).toHaveTextContent("명단 저장 /tmp/roster.xlsx");
  // 명단 저장 완료는 닫기 버튼 없는 아래 알약으로 띄운다
  expect(within(statusRegion).queryByRole("button")).not.toBeInTheDocument();
});

test("기록·바로잡기 권한이 없으면 포기·승격·연락 안 됨·연락·포기·바로잡기 버튼을 숨긴다", async () => {
  const user = userEvent.setup();
  vi.mocked(getCourseResult).mockResolvedValue({
    ...SAMPLE_RESULT,
    canRecord: false,
    canCorrect: false,
  });
  renderPage("read_only");

  expect(await screen.findByText("김당첨 (M001)")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "승격" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "연락 안 됨" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "연락·포기" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "포기" }),
  ).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "포기 1명 보기 >" }));
  expect(
    screen.queryByRole("button", { name: "바로잡기" }),
  ).not.toBeInTheDocument();
});

test("확정 받기가 꺼진 학기에서는 확정 관련 표시와 필터·버튼이 보이지 않는다", async () => {
  renderPage("admin");

  const winners = await screen.findByRole("region", { name: "당첨자" });
  expect(within(winners).getByText("김당첨 (M001)")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /^미확정 / }),
  ).not.toBeInTheDocument();
  expect(screen.queryByText(/확정 \d+ · 미확정/)).not.toBeInTheDocument();
  expect(
    within(winners).queryByRole("checkbox", { name: "미확정만 보기" }),
  ).not.toBeInTheDocument();
  expect(within(winners).queryByText("미확정")).not.toBeInTheDocument();
  expect(within(winners).queryByText("확정됨")).not.toBeInTheDocument();
  expect(
    within(winners).queryByRole("button", { name: "확정" }),
  ).not.toBeInTheDocument();
  expect(
    within(winners).queryByRole("button", { name: "확정 바로잡기" }),
  ).not.toBeInTheDocument();
});

test("확정 받기가 켜진 학기에서 미확정 우선 정렬·연락처 표시·미확정 필터·바로 확정·관리자 확정 바로잡기가 동작한다", async () => {
  const user = userEvent.setup();
  vi.mocked(listTerms).mockResolvedValue({
    items: [{ ...SAMPLE_TERM, confirmationRequired: true }],
  });
  vi.mocked(getCourseResult).mockResolvedValue({
    ...SAMPLE_RESULT,
    selected: [
      {
        member: { applicationId: 4, memberName: "최확정", memberNo: "M004" },
        phoneNumber: null,
        guaranteed: false,
        waitlistNumber: null,
        confirmed: true,
      },
      {
        member: { applicationId: 1, memberName: "김당첨", memberNo: "M001" },
        phoneNumber: "01011112222",
        guaranteed: true,
        waitlistNumber: null,
        confirmed: false,
      },
    ],
  });
  renderPage("admin");

  expect(await screen.findByText("확정 1 · 미확정 1")).toBeInTheDocument();
  const winners = screen.getByRole("region", { name: "당첨자" });
  const items = within(winners).getAllByRole("listitem");
  expect(items[0]).toHaveTextContent("김당첨 (M001)");
  expect(items[1]).toHaveTextContent("최확정 (M004)");

  const unconfirmedRow = items[0]!;
  const confirmedRow = items[1]!;

  expect(within(unconfirmedRow).getByText("미확정")).toBeInTheDocument();
  expect(within(unconfirmedRow).getByText("010-1111-2222")).toBeInTheDocument();
  expect(
    within(unconfirmedRow).getByRole("button", { name: "확정" }),
  ).toBeInTheDocument();
  expect(
    within(unconfirmedRow).getByRole("button", { name: "포기" }),
  ).toBeInTheDocument();

  expect(within(confirmedRow).getByText("확정됨")).toBeInTheDocument();
  expect(
    within(confirmedRow).queryByRole("button", { name: "포기" }),
  ).not.toBeInTheDocument();
  expect(
    within(confirmedRow).getByRole("button", { name: "확정 바로잡기" }),
  ).toBeInTheDocument();

  // 미확정만 보기를 켜면 확정한 회원이 숨는다
  const filterCheckbox = within(winners).getByRole("checkbox", {
    name: "미확정만 보기",
  });
  await user.click(filterCheckbox);
  expect(within(winners).getByText("김당첨 (M001)")).toBeInTheDocument();
  expect(within(winners).queryByText("최확정 (M004)")).not.toBeInTheDocument();

  // 확인 창 없이 바로 확정
  await user.click(within(winners).getByRole("button", { name: "확정" }));
  expect(confirmApplication).toHaveBeenCalledWith(1);
  expect(await screen.findByRole("status")).toHaveTextContent("확정 김당첨");

  // 필터를 끄고 확정 바로잡기 사유 검증 뒤 실행
  await user.click(filterCheckbox);
  await user.click(
    within(winners).getByRole("button", { name: "확정 바로잡기" }),
  );
  const dialog = screen.getByRole("dialog", {
    name: "잘못 누른 확정을 바로잡을까요?",
  });
  await user.click(
    within(dialog).getByRole("button", { name: "확정 바로잡기" }),
  );
  expect(correctConfirmation).not.toHaveBeenCalled();
  expect(
    within(dialog).getByText("바로잡는 사유를 적어 주세요"),
  ).toBeInTheDocument();
  expect(within(dialog).getByLabelText("사유")).toHaveFocus();

  await user.type(within(dialog).getByLabelText("사유"), "잘못 누름");
  await user.click(
    within(dialog).getByRole("button", { name: "확정 바로잡기" }),
  );
  expect(correctConfirmation).toHaveBeenCalledWith(4, "잘못 누름");
  expect(await screen.findByRole("status")).toHaveTextContent(
    "확정 바로잡기 최확정",
  );
});

test("확정 받기를 끈 학기라도 이미 확정한 당첨자에게는 포기 대신 관리자 확정 바로잡기를 보여 준다", async () => {
  vi.mocked(getCourseResult).mockResolvedValue({
    ...SAMPLE_RESULT,
    selected: [
      ...SAMPLE_RESULT.selected,
      {
        member: { applicationId: 4, memberName: "최확정", memberNo: "M004" },
        phoneNumber: null,
        guaranteed: false,
        waitlistNumber: null,
        confirmed: true,
      },
    ],
  });
  renderPage("admin");

  const winners = await screen.findByRole("region", { name: "당첨자" });
  expect(screen.queryByText(/확정 \d+ · 미확정/)).not.toBeInTheDocument();

  const unconfirmedRow = within(winners)
    .getByText("김당첨 (M001)")
    .closest("li")!;
  const confirmedRow = within(winners)
    .getByText("최확정 (M004)")
    .closest("li")!;

  expect(within(unconfirmedRow).queryByText("미확정")).not.toBeInTheDocument();
  expect(
    within(unconfirmedRow).queryByRole("button", { name: "확정" }),
  ).not.toBeInTheDocument();
  expect(within(confirmedRow).getByText("확정됨")).toBeInTheDocument();
  expect(
    within(confirmedRow).queryByRole("button", { name: "포기" }),
  ).not.toBeInTheDocument();
  expect(
    within(confirmedRow).getByRole("button", { name: "확정 바로잡기" }),
  ).toBeInTheDocument();
});

test("일반 직원은 확정은 할 수 있지만 확정 바로잡기 버튼은 보이지 않는다", async () => {
  vi.mocked(listTerms).mockResolvedValue({
    items: [{ ...SAMPLE_TERM, confirmationRequired: true }],
  });
  vi.mocked(getCourseResult).mockResolvedValue({
    ...SAMPLE_RESULT,
    canRecord: true,
    canCorrect: false,
    selected: [
      ...SAMPLE_RESULT.selected,
      {
        member: { applicationId: 4, memberName: "최확정", memberNo: "M004" },
        phoneNumber: null,
        guaranteed: false,
        waitlistNumber: null,
        confirmed: true,
      },
    ],
  });
  renderPage("staff");

  const winners = await screen.findByRole("region", { name: "당첨자" });
  expect(
    within(winners).getByRole("button", { name: "확정" }),
  ).toBeInTheDocument();
  expect(
    within(winners).queryByRole("button", { name: "확정 바로잡기" }),
  ).not.toBeInTheDocument();
});

test("임시 직원에게는 원본 명단과 출석부를 숨긴다", async () => {
  const user = userEvent.setup();
  renderPage("temp_staff");

  await user.click(
    await screen.findByRole("button", { name: "명단·출석부 내보내기" }),
  );
  const dialog = screen.getByRole("dialog", { name: "명단·출석부 내보내기" });
  expect(
    within(dialog).queryByRole("radio", { name: /원본 명단/ }),
  ).not.toBeInTheDocument();
  expect(
    within(dialog).queryByRole("radio", { name: /출석부/ }),
  ).not.toBeInTheDocument();
});

test("직원이 출석부를 고르면 출석부 규칙대로 칸과 안내 문구가 바뀌고 출석부 파일로 저장한다", async () => {
  const user = userEvent.setup();
  renderPage("staff");

  await user.click(
    await screen.findByRole("button", { name: "명단·출석부 내보내기" }),
  );
  const dialog = screen.getByRole("dialog", { name: "명단·출석부 내보내기" });
  const kindGroup = within(dialog).getByRole("radiogroup", {
    name: "1. 내보낼 문서 종류",
  });
  expect(
    within(kindGroup)
      .getAllByRole<HTMLInputElement>("radio")
      .map((radio) => radio.labels?.[0]?.textContent),
  ).toEqual([
    "원본 명단강좌별 시트 · 당첨자·대기자 나란히",
    "게시용 명단 (강좌별)강좌별 시트 · 기관 게시판용 명단",
    "게시용 명단 (회원별)회원 가나다순 1줄 요약 명단",
    "출석부강좌별 시트 · 당첨자 가나다순 출석부",
  ]);

  await user.click(within(kindGroup).getByRole("radio", { name: /출석부/ }));
  expect(
    within(dialog).getByText(
      "2026년 2학기에서 선발을 마감한 강좌의 당첨자만 들어갑니다. 대기자와 포기한 신청은 넣지 않고, 자리 보장 색칠도 하지 않습니다.",
    ),
  ).toBeInTheDocument();

  const includeGroup = within(dialog).getByRole("group", {
    name: "추가 칸",
  });
  const memberNoInclude = within(includeGroup).getByRole("checkbox", {
    name: "회원번호",
  });
  expect(memberNoInclude).not.toBeChecked();
  expect(
    within(includeGroup).getByRole("checkbox", { name: "연락처" }),
  ).not.toBeChecked();
  expect(
    within(includeGroup).getByRole("checkbox", { name: "생년월일" }),
  ).not.toBeChecked();
  expect(
    within(includeGroup).getByRole("checkbox", { name: "성별" }),
  ).not.toBeChecked();

  const maskGroup = within(dialog).getByRole("group", { name: "가릴 칸" });
  expect(
    within(maskGroup).getByRole("checkbox", { name: "이름 가림 (홍○동)" }),
  ).not.toBeChecked();
  const memberNoMask = within(maskGroup).getByRole("checkbox", {
    name: "회원번호",
  });
  expect(memberNoMask).toBeDisabled();
  expect(
    within(maskGroup).getByRole("checkbox", { name: "연락처" }),
  ).toBeDisabled();
  expect(
    within(maskGroup).getByRole("checkbox", { name: "생년월일" }),
  ).toBeDisabled();

  await user.click(memberNoInclude);
  expect(memberNoMask).toBeEnabled();
  await user.click(memberNoMask);

  await user.selectOptions(
    within(dialog).getByLabelText("가림 글자"),
    "asterisk",
  );
  expect(
    within(maskGroup).getByRole("checkbox", { name: "이름 가림 (홍*동)" }),
  ).toBeInTheDocument();

  await user.click(
    within(dialog).getByRole("button", { name: "출석부 내보내기 (.xlsx)" }),
  );
  expect(exportRoster).toHaveBeenCalledWith(1, {
    kind: "attendance",
    include: ["member_no"],
    mask: ["member_no"],
    maskChar: "asterisk",
  });
  expect(saveFile).toHaveBeenCalledWith(
    "2026년 2학기 출석부.xlsx",
    expect.any(Uint8Array),
  );
});

test("확정 받기가 켜진 학기에서 출석부를 고르면 확정한 당첨자 안내 문구를 보여 준다", async () => {
  const user = userEvent.setup();
  vi.mocked(listTerms).mockResolvedValue({
    items: [{ ...SAMPLE_TERM, confirmationRequired: true }],
  });
  renderPage("admin");

  await user.click(
    await screen.findByRole("button", { name: "명단·출석부 내보내기" }),
  );
  const dialog = screen.getByRole("dialog", { name: "명단·출석부 내보내기" });
  await user.click(within(dialog).getByRole("radio", { name: /출석부/ }));

  expect(
    within(dialog).getByText(
      "2026년 2학기에서 선발을 마감한 강좌의 확정한 당첨자만 들어갑니다. 아직 확정하지 않은 당첨자, 대기자, 포기한 신청은 넣지 않고, 자리 보장 색칠도 하지 않습니다.",
    ),
  ).toBeInTheDocument();
});

test("확정 실패는 대상 이름과 함께 실패 모달로 띄우고 확인 뒤 다시 확정해 성공하면 알약으로 알린다", async () => {
  const user = userEvent.setup();
  vi.mocked(listTerms).mockResolvedValue({
    items: [{ ...SAMPLE_TERM, confirmationRequired: true }],
  });
  vi.mocked(confirmApplication)
    .mockRejectedValueOnce(new Error("이미 처리된 신청입니다"))
    .mockResolvedValueOnce(undefined);

  renderPage("admin");

  const winners = await screen.findByRole("region", { name: "당첨자" });
  const confirmButton = within(winners).getAllByRole("button", {
    name: "확정",
  })[0];

  await user.click(confirmButton);
  const errorModal = await screen.findByRole("alertdialog", {
    name: "확정 실패",
  });
  expect(within(errorModal).getByText("김당첨")).toBeInTheDocument();
  expect(
    within(errorModal).getByText("이미 처리된 신청입니다"),
  ).toBeInTheDocument();
  await user.click(within(errorModal).getByRole("button", { name: "확인" }));
  expect(
    screen.queryByRole("alertdialog", { name: "확정 실패" }),
  ).not.toBeInTheDocument();

  await user.click(confirmButton);
  const statusRegion = screen.getByRole("status");
  expect(await within(statusRegion).findByText("확정")).toBeInTheDocument();
  expect(statusRegion).toHaveTextContent("확정 김당첨");
  expect(within(statusRegion).queryByRole("button")).not.toBeInTheDocument();
});

test("연락 결과 직접 버튼 실패는 대상 이름과 함께 실패 모달로 띄우고 확인 뒤 성공하면 알약으로 알린다", async () => {
  const user = userEvent.setup();
  vi.mocked(recordContact)
    .mockRejectedValueOnce(new Error("연락 결과를 저장하지 못했습니다"))
    .mockResolvedValueOnce(undefined);

  renderPage("admin");
  const waitlisted = await screen.findByRole("region", { name: "대기자" });
  const statusRegion = screen.getByRole("status");

  await user.click(
    within(waitlisted).getByRole("button", { name: "연락 안 됨" }),
  );
  const errorModal = await screen.findByRole("alertdialog", {
    name: "연락 결과 기록 실패",
  });
  expect(within(errorModal).getByText("이대기")).toBeInTheDocument();
  expect(
    within(errorModal).getByText("연락 결과를 저장하지 못했습니다"),
  ).toBeInTheDocument();
  await user.click(within(errorModal).getByRole("button", { name: "확인" }));
  expect(
    screen.queryByRole("alertdialog", { name: "연락 결과 기록 실패" }),
  ).not.toBeInTheDocument();

  await user.click(
    within(waitlisted).getByRole("button", { name: "연락 안 됨" }),
  );
  expect(
    await within(statusRegion).findByText("연락 안 됨"),
  ).toBeInTheDocument();
  expect(statusRegion).toHaveTextContent("연락 안 됨 이대기 · 대기 유지");
});
