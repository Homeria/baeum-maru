import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { HostError } from "../../../api/client";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { TermResponse } from "../../../api/generated/TermResponse";
import { setSession, type Session } from "../../../api/session";
import { ToastProvider } from "../../../components/overlay/ToastProvider";
import { listCourses, listCourseStatuses } from "../courses";
import { createMember, searchMembers } from "../members";
import { listPriorityReasons } from "../priority-reasons";
import { listRooms } from "../rooms";
import { listTerms } from "../terms";
import { submitIntake } from "./api";
import { IntakePage } from "./IntakePage";

vi.mock("./api", () => ({
  submitIntake: vi.fn(),
}));

vi.mock("../terms/api", () => ({
  listTerms: vi.fn(),
}));

vi.mock("../courses/api", () => ({
  listCourses: vi.fn(),
  listCourseStatuses: vi.fn(),
}));

vi.mock("../members/api", () => ({
  searchMembers: vi.fn(),
  createMember: vi.fn(),
}));

vi.mock("../rooms/api", () => ({
  listRooms: vi.fn(),
}));

vi.mock("../priority-reasons/api", () => ({
  listPriorityReasons: vi.fn(),
}));

const SAMPLE_TERM: TermResponse = {
  id: 1,
  name: "2026년 2학기",
  startsOn: "2026-09-01",
  endsOn: "2099-12-31",
  confirmationRequired: false,
  timeOverlapRule: true,
  sameSubjectRule: true,
  maxApplications: 4,
  courseCount: 2,
};

const SAMPLE_COURSES: CourseResponse[] = [
  {
    id: 100,
    termId: 1,
    number: null,
    subjectId: 1,
    subjectName: "서예",
    level: "초급",
    section: "1반",
    takesApplications: true,
    capacity: 20,
    instructorId: 30,
    instructorName: "박서예",
    schedules: [
      {
        weekday: 1,
        start: "10:00",
        end: "11:00",
        room: { id: 1, building: "본관", name: "201호" },
      },
    ],
  },
  {
    id: 101,
    termId: 1,
    number: null,
    subjectId: 2,
    subjectName: "요가",
    level: null,
    section: null,
    takesApplications: true,
    capacity: 15,
    instructorId: null,
    instructorName: null,
    schedules: [
      {
        weekday: 2,
        start: "10:00",
        end: "11:00",
        room: { id: 1, building: "본관", name: "201호" },
      },
    ],
  },
];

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
        <IntakePage />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listTerms).mockResolvedValue({ items: [SAMPLE_TERM] });
  vi.mocked(listCourses).mockResolvedValue({ items: SAMPLE_COURSES });
  vi.mocked(listCourseStatuses).mockResolvedValue({
    items: [
      {
        courseId: 100,
        applicationCount: 5,
        guaranteedCount: 0,
        selectionStage: "not_drawn",
        selectionSummary: null,
      },
      {
        courseId: 101,
        applicationCount: 14,
        guaranteedCount: 0,
        selectionStage: "closed",
        selectionSummary: {
          selected: 14,
          unconfirmed: 0,
          waitlisted: 0,
          withdrawn: 0,
          openSeats: 1,
          nextAdditional: { kind: "selected" },
        },
      },
    ],
  });
  vi.mocked(listRooms).mockResolvedValue({
    items: [{ id: 1, building: "본관", floor: 2, name: "201호" }],
  });
  vi.mocked(listPriorityReasons).mockResolvedValue({
    items: [
      { id: 7, name: "지난 학기 반장", method: "guaranteed", usageCount: 0 },
    ],
  });
  vi.mocked(searchMembers).mockResolvedValue({
    items: [],
    total: 0,
    page: 1,
    pageSize: 20,
  });
  vi.mocked(createMember).mockResolvedValue({ id: 50 });
  vi.mocked(submitIntake).mockResolvedValue({
    memberId: 42,
    items: [
      { id: 500, courseId: 100, additional: null },
      { id: 501, courseId: 101, additional: { kind: "selected" } },
    ],
  });
});

test("새 회원 정보와 일반·마감 강좌를 단계형 슬롯으로 골라 저장하면 요약을 알리고 입력을 비운다", async () => {
  const user = userEvent.setup();
  renderPage();

  const memberNoInput = await screen.findByLabelText(/회원번호/);
  await user.type(memberNoInput, "M015");
  await user.type(screen.getByLabelText(/이름/), "홍길동");
  await user.type(screen.getByLabelText(/연락처/), "010-1234-5678");
  await user.type(screen.getByLabelText(/생년월일/), "19550315");
  await user.click(screen.getByRole("radio", { name: "여성" }));

  // 실시간 중복 확인 결과가 표시된다
  expect(
    await screen.findByText("같은 이름·연락처 중복 확인됨 (기존 회원 없음)"),
  ).toBeInTheDocument();

  // 1번째 강좌: 일반 강좌(서예)
  await user.click(screen.getByRole("button", { name: /1번째 강좌 고르기/ }));
  expect(screen.getByText("추가 신청: 바로 당첨")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: /서예 초급 1반/ }));

  // 2번째 강좌: 마감 강좌(요가)
  await user.click(screen.getByRole("button", { name: /2번째 강좌 고르기/ }));
  await user.click(screen.getByRole("button", { name: /요가/ }));

  // 마감 강좌(요가)에는 우선 배정 선택기가 없고 일반 강좌(서예)에만 보인다
  expect(
    screen.queryByRole("button", { name: /요가 우선 배정/ }),
  ).not.toBeInTheDocument();
  await user.click(
    screen.getByRole("button", { name: /서예 초급 1반 우선 배정/ }),
  );
  await user.click(screen.getByRole("checkbox", { name: "지난 학기 반장" }));

  await user.click(
    screen.getByRole("button", { name: "회원 등록하고 신청하기" }),
  );

  expect(submitIntake).toHaveBeenCalledWith(1, {
    memberNo: "M015",
    name: "홍길동",
    phoneNumber: "010-1234-5678",
    birthDate: "1955-03-15",
    gender: "female",
    courseIds: [100, 101],
    overrideReason: null,
    priorities: [{ courseId: 100, reasonIds: [7] }],
  });

  const toastRegion = screen.getByRole("region", { name: "알림" });
  const statusRegion = within(toastRegion).getByRole("status");
  expect(
    await within(statusRegion).findByText("신규 접수"),
  ).toBeInTheDocument();
  expect(statusRegion).toHaveTextContent(
    "신규 접수 홍길동(M015) · 강좌 1개 · 요가 → 바로 당첨",
  );
  expect(memberNoInput).toHaveValue("");
  expect(memberNoInput).toHaveFocus();
});

test("강좌를 고르지 않고 제출하면 회원만 등록한다", async () => {
  const user = userEvent.setup();
  renderPage();

  const memberNoInput = await screen.findByLabelText(/회원번호/);
  await user.type(memberNoInput, "26-00148");
  await user.type(screen.getByLabelText(/이름/), "한소라");
  await user.type(screen.getByLabelText(/연락처/), "010-8234-5678");

  await user.click(screen.getByRole("button", { name: "회원만 등록하기" }));

  expect(createMember).toHaveBeenCalledWith({
    memberNo: "26-00148",
    name: "한소라",
    phoneNumber: "010-8234-5678",
    birthDate: null,
    gender: null,
  });
  expect(submitIntake).not.toHaveBeenCalled();
  const toastRegion = screen.getByRole("region", { name: "알림" });
  const statusRegion = within(toastRegion).getByRole("status");
  expect(
    await within(statusRegion).findByText("회원 추가"),
  ).toBeInTheDocument();
  expect(statusRegion).toHaveTextContent("회원 추가 한소라 · 26-00148");
  expect(memberNoInput).toHaveValue("");
});

test("같은 이름·연락처의 기존 회원이 있으면 중복 경고를 보여 준다", async () => {
  const user = userEvent.setup();
  vi.mocked(searchMembers).mockResolvedValue({
    items: [
      {
        id: 1,
        memberNo: "26-00141",
        name: "김가나",
        phoneNumber: "01012345678",
        birthDate: null,
        gender: "female",
      },
    ],
    total: 1,
    page: 1,
    pageSize: 20,
  });
  renderPage();

  await user.type(await screen.findByLabelText(/이름/), "김가나");
  await user.type(screen.getByLabelText(/연락처/), "010-1234-5678");

  expect(
    await screen.findByText(
      /이미 등록된 회원이 있습니다: 김가나 \(26-00141 · 010-1234-5678\)/,
    ),
  ).toBeInTheDocument();
});

test("회원번호 중복 오류면 회원번호 칸에 오류를 띄우고 커서를 옮기며 고른 강좌는 유지한다", async () => {
  const user = userEvent.setup();
  vi.mocked(submitIntake).mockRejectedValueOnce(
    new HostError(409, "이미 있는 회원번호입니다", "DUPLICATE_MEMBER_NO"),
  );
  renderPage();

  const memberNoInput = await screen.findByLabelText(/회원번호/);
  await user.type(memberNoInput, "M001");
  await user.type(screen.getByLabelText(/이름/), "홍길동");
  await user.type(screen.getByLabelText(/연락처/), "010-1234-5678");
  await user.click(
    await screen.findByRole("button", { name: /1번째 강좌 고르기/ }),
  );
  await user.click(screen.getByRole("button", { name: /서예 초급 1반/ }));

  await user.click(
    screen.getByRole("button", { name: "회원 등록하고 신청하기" }),
  );

  expect(
    await screen.findByText("이미 있는 회원번호입니다"),
  ).toBeInTheDocument();
  expect(memberNoInput).toHaveFocus();
  expect(screen.getByText(/새 회원 \+ 강좌 1개 신청/)).toBeInTheDocument();
});

test("신청 규칙을 어기면 규칙 예외 확인 창을 띄우고 사유를 적어 다시 저장한다", async () => {
  const user = userEvent.setup();
  vi.mocked(submitIntake)
    .mockRejectedValueOnce(
      new HostError(
        422,
        "신청 규칙을 어겼습니다",
        "RULES_BROKEN",
        "BR-A5",
        [],
        [
          {
            courseId: 100,
            rule: "no_time_overlap",
            otherCourseId: 101,
            canOverride: true,
          },
        ],
      ),
    )
    .mockResolvedValueOnce({
      memberId: 43,
      items: [{ id: 502, courseId: 100, additional: null }],
    });
  renderPage();

  await user.type(await screen.findByLabelText(/회원번호/), "M020");
  await user.type(screen.getByLabelText(/이름/), "박민수");
  await user.type(screen.getByLabelText(/연락처/), "010-2222-3333");
  await user.click(
    await screen.findByRole("button", { name: /1번째 강좌 고르기/ }),
  );
  await user.click(screen.getByRole("button", { name: /서예 초급 1반/ }));

  await user.click(
    screen.getByRole("button", { name: "회원 등록하고 신청하기" }),
  );

  const dialog = await screen.findByRole("dialog", {
    name: "신청 규칙 예외 확인",
  });
  expect(
    within(dialog).getByText("대상 회원: 박민수 (M020)"),
  ).toBeInTheDocument();
  expect(
    within(dialog).getByText("서예 초급 1반: 시간 겹침 (요가)"),
  ).toBeInTheDocument();

  await user.type(within(dialog).getByLabelText(/예외 사유/), "강사 허락");
  await user.click(
    within(dialog).getByRole("button", { name: "예외로 신청하기" }),
  );

  expect(submitIntake).toHaveBeenLastCalledWith(1, {
    memberNo: "M020",
    name: "박민수",
    phoneNumber: "010-2222-3333",
    birthDate: null,
    gender: null,
    courseIds: [100],
    overrideReason: "강사 허락",
    priorities: [],
  });
  const toastRegion = screen.getByRole("region", { name: "알림" });
  const statusRegion = within(toastRegion).getByRole("status");
  expect(
    await within(statusRegion).findByText("신규 접수"),
  ).toBeInTheDocument();
  expect(statusRegion).toHaveTextContent("신규 접수 박민수(M020) · 강좌 1개");
});

test("임시 직원에게는 우선 배정 선택기를 숨기고 입력 비우기로 내용을 초기화한다", async () => {
  const user = userEvent.setup();
  renderPage("temp_staff");

  const memberNoInput = await screen.findByLabelText(/회원번호/);
  const clearButton = await screen.findByRole("button", {
    name: "입력 비우기",
  });
  expect(clearButton).toBeDisabled();

  await user.type(memberNoInput, "M030");
  await user.click(
    await screen.findByRole("button", { name: /1번째 강좌 고르기/ }),
  );
  await user.click(screen.getByRole("button", { name: /서예 초급 1반/ }));

  expect(
    screen.queryByRole("button", { name: /서예 초급 1반 우선 배정/ }),
  ).not.toBeInTheDocument();
  expect(clearButton).toBeEnabled();

  await user.click(clearButton);
  expect(memberNoInput).toHaveValue("");
  expect(memberNoInput).toHaveFocus();
  expect(
    screen.getByRole("button", { name: /1번째 강좌 고르기/ }),
  ).toBeInTheDocument();
});

test("신규 접수 비회원 오류는 실패 모달로 띄우고, 일반 신청과 자리 참이 섞이면 알약 없이 모달 하나에 담는다", async () => {
  const user = userEvent.setup();
  vi.mocked(submitIntake)
    .mockRejectedValueOnce(
      new HostError(422, "입력 값을 확인해 주세요", "INVALID_INPUT", null, [
        { field: "courseIds", message: "신청할 수 없는 강좌가 있습니다" },
      ]),
    )
    .mockResolvedValueOnce({
      memberId: 20,
      items: [
        { id: 1, courseId: 100, additional: null },
        {
          id: 2,
          courseId: 101,
          additional: { kind: "waitlisted", waitlistNumber: 1 },
        },
      ],
    });

  renderPage("admin");
  await user.type(await screen.findByLabelText(/회원번호/), "M040");
  await user.type(screen.getByLabelText(/이름/), "최신규");
  await user.type(screen.getByLabelText(/연락처/), "01011112222");
  await user.click(
    await screen.findByRole("button", { name: /1번째 강좌 고르기/ }),
  );
  await user.click(screen.getByRole("button", { name: /서예 초급 1반/ }));
  await user.click(screen.getByRole("button", { name: /2번째 강좌 고르기/ }));
  await user.click(screen.getByRole("button", { name: /요가/ }));

  const toastRegion = screen.getByRole("region", { name: "알림" });
  const statusRegion = within(toastRegion).getByRole("status");

  await user.click(
    screen.getByRole("button", { name: "회원 등록하고 신청하기" }),
  );
  const errorModal = await screen.findByRole("alertdialog", {
    name: "신규 접수 실패",
  });
  expect(within(errorModal).getByText("최신규(M040)")).toBeInTheDocument();
  expect(
    within(errorModal).getByText("신청할 수 없는 강좌가 있습니다"),
  ).toBeInTheDocument();
  await user.click(within(errorModal).getByRole("button", { name: "확인" }));

  await user.click(
    screen.getByRole("button", { name: "회원 등록하고 신청하기" }),
  );
  const waitModal = await screen.findByRole("alertdialog", {
    name: "대기로 접수",
  });
  expect(within(waitModal).getByText("최신규(M040)")).toBeInTheDocument();
  expect(within(waitModal).getByText("요가")).toBeInTheDocument();
  expect(within(waitModal).getByText("대기 1번째")).toBeInTheDocument();
  expect(
    within(waitModal).getByText(
      "자리가 방금 찼습니다. 회원에게 대기 순번을 알려 주세요. 그 밖에 강좌 1개 신청.",
    ),
  ).toBeInTheDocument();
  expect(statusRegion).toBeEmptyDOMElement();
  await user.click(within(waitModal).getByRole("button", { name: "확인" }));
  expect(
    screen.queryByRole("alertdialog", { name: "대기로 접수" }),
  ).not.toBeInTheDocument();
});

test("신규 접수에서 예상 대기와 동시 마감 대기가 섞여도 모달 하나에 모든 대기 강좌를 모은다", async () => {
  const user = userEvent.setup();
  vi.mocked(listCourseStatuses).mockResolvedValue({
    items: [
      {
        courseId: 100,
        applicationCount: 19,
        guaranteedCount: 0,
        selectionStage: "closed",
        selectionSummary: {
          selected: 19,
          unconfirmed: 0,
          waitlisted: 0,
          withdrawn: 0,
          openSeats: 1,
          nextAdditional: { kind: "selected" },
        },
      },
      {
        courseId: 101,
        applicationCount: 15,
        guaranteedCount: 0,
        selectionStage: "closed",
        selectionSummary: {
          selected: 15,
          unconfirmed: 0,
          waitlisted: 2,
          withdrawn: 0,
          openSeats: 0,
          nextAdditional: { kind: "waitlisted", waitlistNumber: 3 },
        },
      },
    ],
  });
  vi.mocked(submitIntake).mockResolvedValueOnce({
    memberId: 21,
    items: [
      {
        id: 1,
        courseId: 100,
        additional: { kind: "waitlisted", waitlistNumber: 1 },
      },
      {
        id: 2,
        courseId: 101,
        additional: { kind: "waitlisted", waitlistNumber: 3 },
      },
    ],
  });

  renderPage("admin");
  await user.type(await screen.findByLabelText(/회원번호/), "M041");
  await user.type(screen.getByLabelText(/이름/), "박대기");
  await user.type(screen.getByLabelText(/연락처/), "01022223333");
  await user.click(
    await screen.findByRole("button", { name: /1번째 강좌 고르기/ }),
  );
  await user.click(screen.getByRole("button", { name: /서예 초급 1반/ }));
  await user.click(screen.getByRole("button", { name: /2번째 강좌 고르기/ }));
  await user.click(screen.getByRole("button", { name: /요가/ }));

  await user.click(
    screen.getByRole("button", { name: "회원 등록하고 신청하기" }),
  );

  const waitModal = await screen.findByRole("alertdialog", {
    name: "신규 접수 · 대기 순번",
  });
  expect(within(waitModal).getByText("박대기(M041)")).toBeInTheDocument();
  expect(within(waitModal).getByText("서예 초급 1반")).toBeInTheDocument();
  expect(within(waitModal).getByText("대기 1번째")).toBeInTheDocument();
  expect(
    within(waitModal).getByText("자리가 방금 찼습니다"),
  ).toBeInTheDocument();
  expect(within(waitModal).getByText("요가")).toBeInTheDocument();
  expect(within(waitModal).getByText("대기 3번째")).toBeInTheDocument();
  await user.click(within(waitModal).getByRole("button", { name: "확인" }));
  // 모달이 한 번만 떴으므로 확인 뒤 남아 있는 알림 모달이 없다
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
});

test("신규 접수에서 응답을 받지 못하거나 5xx 오류가 나면 확인 안내를 띄우고 회원 목록을 다시 받는다", async () => {
  const user = userEvent.setup();
  vi.mocked(submitIntake).mockRejectedValueOnce(
    new HostError(502, "호스트가 요청을 처리하지 못했습니다 (502)"),
  );

  renderPage("admin");
  await user.type(await screen.findByLabelText(/회원번호/), "M042");
  await user.type(screen.getByLabelText(/이름/), "오응답");
  await user.type(screen.getByLabelText(/연락처/), "01055556666");
  await user.click(
    await screen.findByRole("button", { name: /1번째 강좌 고르기/ }),
  );
  await user.click(screen.getByRole("button", { name: /서예 초급 1반/ }));

  // 중복 확인 검색이 한 번 돈 뒤의 호출 횟수를 기준으로 잡는다
  await waitFor(() => expect(vi.mocked(searchMembers)).toHaveBeenCalled());
  const memberCallsBefore = vi.mocked(searchMembers).mock.calls.length;

  await user.click(
    screen.getByRole("button", { name: "회원 등록하고 신청하기" }),
  );

  const errorModal = await screen.findByRole("alertdialog", {
    name: "신규 접수 실패",
  });
  expect(within(errorModal).getByText("오응답(M042)")).toBeInTheDocument();
  expect(
    within(errorModal).getByText(
      "저장됐는지 확인하지 못했습니다. 회원 목록을 확인한 뒤 다시 해 주세요.",
    ),
  ).toBeInTheDocument();
  await waitFor(() =>
    expect(vi.mocked(searchMembers).mock.calls.length).toBeGreaterThan(
      memberCallsBefore,
    ),
  );
  await user.click(within(errorModal).getByRole("button", { name: "확인" }));
});
