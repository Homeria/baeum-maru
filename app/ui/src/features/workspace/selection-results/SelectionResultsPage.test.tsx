import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { CourseResultResponse } from "../../../api/generated/CourseResultResponse";
import type { TermResponse } from "../../../api/generated/TermResponse";
import { saveFile } from "../../../api/saveFile";
import { setSession, type Session } from "../../../api/session";
import { listCourses } from "../courses";
import { listTerms } from "../terms";
import {
  confirmApplication,
  correctConfirmation,
  correctWithdrawal,
  getCourseResult,
  listClosedCourses,
  recordContact,
  withdraw,
} from "./api";
import { exportRoster } from "./rostersApi";
import { SelectionResultsPage } from "./SelectionResultsPage";

vi.mock("./api", () => ({
  listClosedCourses: vi.fn(),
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
  courseCount: 0,
};

const SAMPLE_COURSE: CourseResponse = {
  id: 100,
  termId: 1,
  subjectId: 1,
  subjectName: "서예",
  level: "초급",
  section: "1반",
  capacity: 2,
  instructorId: null,
  instructorName: null,
  schedules: [],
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
      lastContact: null,
      lastContactAt: null,
      unreachableCount: 0,
      contactTurn: true,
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
      <SelectionResultsPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.mocked(listTerms).mockResolvedValue({ items: [SAMPLE_TERM] });
  vi.mocked(listCourses).mockResolvedValue({ items: [SAMPLE_COURSE] });
  vi.mocked(listClosedCourses).mockResolvedValue({
    items: [
      {
        courseId: 100,
        capacity: 2,
        selected: 1,
        waitlisted: 1,
        openSeats: 1,
        nextAdditional: { kind: "waitlisted", waitlistNumber: 2 },
      },
    ],
  });
  vi.mocked(getCourseResult).mockResolvedValue(SAMPLE_RESULT);
  vi.mocked(withdraw).mockResolvedValue(undefined);
  vi.mocked(recordContact).mockResolvedValue(undefined);
  vi.mocked(correctWithdrawal).mockResolvedValue(undefined);
  vi.mocked(confirmApplication).mockResolvedValue(undefined);
  vi.mocked(correctConfirmation).mockResolvedValue(undefined);
  vi.mocked(exportRoster).mockResolvedValue(new Uint8Array([1, 2, 3]));
  vi.mocked(saveFile).mockResolvedValue("/tmp/roster.xlsx");
});

test("마감 강좌를 고르면 연락할 차례를 강조하고 대기자 연락·포기 창에서 수락과 본인 포기를 기록한다", async () => {
  const user = userEvent.setup();
  renderPage("admin");

  await user.click(
    await screen.findByRole("button", { name: /서예 초급 1반/ }),
  );

  const waitlisted = await screen.findByRole("region", { name: "대기자" });
  expect(within(waitlisted).getByText("연락할 차례")).toBeInTheDocument();
  expect(within(waitlisted).getByText("010-2222-3333")).toBeInTheDocument();
  expect(
    within(waitlisted).queryByRole("button", { name: "포기" }),
  ).not.toBeInTheDocument();

  await user.click(
    within(waitlisted).getByRole("button", { name: "연락·포기" }),
  );
  const dialog = screen.getByRole("dialog", { name: "대기자 연락·포기 처리" });
  expect(within(dialog).getByText(/010-2222-3333/)).toBeInTheDocument();
  expect(
    within(dialog).getByRole("button", { name: "그만두기" }),
  ).toHaveFocus();

  await user.click(within(dialog).getByRole("button", { name: "수락 (당첨)" }));
  expect(recordContact).toHaveBeenCalledWith(2, "accepted");
  expect(
    await screen.findByText("이대기 님이 수락해 당첨으로 바꿨습니다."),
  ).toBeInTheDocument();

  await user.click(
    within(waitlisted).getByRole("button", { name: "연락·포기" }),
  );
  const withdrawDialog = screen.getByRole("dialog", {
    name: "대기자 연락·포기 처리",
  });
  await user.type(
    within(withdrawDialog).getByLabelText("사유 (선택)"),
    "본인 전화",
  );
  await user.click(
    within(withdrawDialog).getByRole("button", { name: "포기로 바꾸기" }),
  );
  expect(withdraw).toHaveBeenCalledWith(2, "본인 전화");
});

test("포기와 관리자 전용 바로잡기 대화상자가 사유 검증과 함께 동작한다", async () => {
  const user = userEvent.setup();
  renderPage("admin");

  await user.click(
    await screen.findByRole("button", { name: /서예 초급 1반/ }),
  );

  const withdrawn = await screen.findByRole("region", { name: "포기" });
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
});

test("결과 명단 내보내기 창은 조회 전용에게 원본 명단과 출석부를 숨기고 파일을 저장한다", async () => {
  const user = userEvent.setup();
  renderPage("read_only");

  await user.click(
    await screen.findByRole("button", { name: "결과 명단 내보내기" }),
  );
  const dialog = screen.getByRole("dialog", { name: "결과 명단 내보내기" });
  expect(
    within(dialog).queryByRole("radio", { name: "원본 명단" }),
  ).not.toBeInTheDocument();
  expect(
    within(dialog).queryByRole("radio", { name: "출석부" }),
  ).not.toBeInTheDocument();

  await user.click(within(dialog).getByRole("button", { name: "내보내기" }));
  expect(exportRoster).toHaveBeenCalledTimes(1);
  expect(saveFile).toHaveBeenCalledTimes(1);
  expect(
    await screen.findByText("저장했습니다: /tmp/roster.xlsx"),
  ).toBeInTheDocument();
});

test("기록·바로잡기 권한이 없으면 포기·연락·포기·바로잡기 버튼을 숨긴다", async () => {
  const user = userEvent.setup();
  vi.mocked(getCourseResult).mockResolvedValue({
    ...SAMPLE_RESULT,
    canRecord: false,
    canCorrect: false,
  });
  renderPage("read_only");

  await user.click(
    await screen.findByRole("button", { name: /서예 초급 1반/ }),
  );
  expect(await screen.findByText("김당첨 (M001)")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "연락·포기" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "포기" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "바로잡기" }),
  ).not.toBeInTheDocument();
});

test("확정 받기가 꺼진 학기에서는 확정 관련 표시와 버튼이 보이지 않는다", async () => {
  const user = userEvent.setup();
  renderPage("admin");

  await user.click(
    await screen.findByRole("button", { name: /서예 초급 1반/ }),
  );
  const winners = await screen.findByRole("region", { name: "당첨자" });
  expect(within(winners).getByText("김당첨 (M001)")).toBeInTheDocument();
  expect(screen.queryByText(/확정 \d+ \/ 당첨/)).not.toBeInTheDocument();
  expect(
    within(winners).queryByRole("checkbox", { name: "미확정만 보기" }),
  ).not.toBeInTheDocument();
  expect(within(winners).queryByText("미확정")).not.toBeInTheDocument();
  expect(within(winners).queryByText("확정")).not.toBeInTheDocument();
  expect(
    within(winners).queryByRole("button", { name: "확정" }),
  ).not.toBeInTheDocument();
  expect(
    within(winners).queryByRole("button", { name: "확정 바로잡기" }),
  ).not.toBeInTheDocument();
});

test("확정 받기가 켜진 학기에서 진행률·미확정 필터·바로 확정·관리자 확정 바로잡기가 동작한다", async () => {
  const user = userEvent.setup();
  vi.mocked(listTerms).mockResolvedValue({
    items: [{ ...SAMPLE_TERM, confirmationRequired: true }],
  });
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

  await user.click(
    await screen.findByRole("button", { name: /서예 초급 1반/ }),
  );

  expect(await screen.findByText("확정 1 / 당첨 2")).toBeInTheDocument();
  const winners = screen.getByRole("region", { name: "당첨자" });
  const unconfirmedRow = within(winners)
    .getByText("김당첨 (M001)")
    .closest("li")!;
  const confirmedRow = within(winners)
    .getByText("최확정 (M004)")
    .closest("li")!;

  expect(within(unconfirmedRow).getByText("미확정")).toBeInTheDocument();
  expect(
    within(unconfirmedRow).getByRole("button", { name: "확정" }),
  ).toBeInTheDocument();
  expect(
    within(unconfirmedRow).getByRole("button", { name: "포기" }),
  ).toBeInTheDocument();

  expect(within(confirmedRow).getByText("확정")).toBeInTheDocument();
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
  expect(
    await screen.findByText("김당첨 님을 확정했습니다."),
  ).toBeInTheDocument();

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
  expect(
    await screen.findByText("최확정 님의 확정을 바로잡았습니다."),
  ).toBeInTheDocument();
});

test("확정 받기를 끈 학기라도 이미 확정한 당첨자에게는 포기 대신 관리자 확정 바로잡기를 보여 준다", async () => {
  const user = userEvent.setup();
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

  await user.click(
    await screen.findByRole("button", { name: /서예 초급 1반/ }),
  );
  const winners = await screen.findByRole("region", { name: "당첨자" });
  expect(screen.queryByText(/확정 \d+ \/ 당첨/)).not.toBeInTheDocument();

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
  expect(within(confirmedRow).getByText("확정")).toBeInTheDocument();
  expect(
    within(confirmedRow).queryByRole("button", { name: "포기" }),
  ).not.toBeInTheDocument();
  expect(
    within(confirmedRow).getByRole("button", { name: "확정 바로잡기" }),
  ).toBeInTheDocument();
});

test("일반 직원은 확정은 할 수 있지만 확정 바로잡기 버튼은 보이지 않는다", async () => {
  const user = userEvent.setup();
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

  await user.click(
    await screen.findByRole("button", { name: /서예 초급 1반/ }),
  );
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
    await screen.findByRole("button", { name: "결과 명단 내보내기" }),
  );
  const dialog = screen.getByRole("dialog", { name: "결과 명단 내보내기" });
  expect(
    within(dialog).queryByRole("radio", { name: "원본 명단" }),
  ).not.toBeInTheDocument();
  expect(
    within(dialog).queryByRole("radio", { name: "출석부" }),
  ).not.toBeInTheDocument();
});

test("직원이 출석부를 고르면 출석부 규칙대로 칸과 안내 문구가 바뀌고 출석부 파일로 저장한다", async () => {
  const user = userEvent.setup();
  renderPage("staff");

  await user.click(
    await screen.findByRole("button", { name: "결과 명단 내보내기" }),
  );
  const dialog = screen.getByRole("dialog", { name: "결과 명단 내보내기" });
  const kindGroup = within(dialog).getByRole("group", { name: "명단 종류" });
  expect(
    within(kindGroup)
      .getAllByRole<HTMLInputElement>("radio")
      .map((radio) => radio.labels?.[0]?.textContent),
  ).toEqual(["게시용 강좌별", "게시용 회원별", "원본 명단", "출석부"]);

  await user.click(within(kindGroup).getByRole("radio", { name: "출석부" }));
  expect(
    within(dialog).getByText(
      "2026년 2학기에서 선발을 마감한 강좌의 당첨자만 들어갑니다. 대기자와 포기한 신청은 넣지 않고, 자리 보장 색칠도 하지 않습니다.",
    ),
  ).toBeInTheDocument();

  const includeGroup = within(dialog).getByRole("group", {
    name: "더 넣을 칸",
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
    within(maskGroup).getByRole("checkbox", { name: "이름" }),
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

  await user.click(within(dialog).getByRole("button", { name: "내보내기" }));
  expect(exportRoster).toHaveBeenCalledWith(1, {
    kind: "attendance",
    include: ["member_no"],
    mask: ["member_no"],
    maskChar: "circle",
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
    await screen.findByRole("button", { name: "결과 명단 내보내기" }),
  );
  const dialog = screen.getByRole("dialog", { name: "결과 명단 내보내기" });
  await user.click(within(dialog).getByRole("radio", { name: /출석부/ }));

  expect(
    within(dialog).getByText(
      "2026년 2학기에서 선발을 마감한 강좌의 확정한 당첨자만 들어갑니다. 아직 확정하지 않은 당첨자, 대기자, 포기한 신청은 넣지 않고, 자리 보장 색칠도 하지 않습니다.",
    ),
  ).toBeInTheDocument();
});
