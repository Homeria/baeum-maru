import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { HostError } from "../../../api/client";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { TermResponse } from "../../../api/generated/TermResponse";
import { setSession, type Session } from "../../../api/session";
import {
  listApplicationCounts,
  listCourses,
  listSelections,
} from "../courses/api";
import { listPriorityReasons } from "../priority-reasons/api";
import { listRooms } from "../rooms/api";
import { listClosedCourses } from "../selection-results/api";
import { listTerms } from "../terms/api";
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
  listApplicationCounts: vi.fn(),
  listSelections: vi.fn(),
}));

vi.mock("../rooms/api", () => ({
  listRooms: vi.fn(),
}));

vi.mock("../priority-reasons/api", () => ({
  listPriorityReasons: vi.fn(),
}));

vi.mock("../selection-results/api", () => ({
  listClosedCourses: vi.fn(),
}));

const SAMPLE_TERM: TermResponse = {
  id: 1,
  name: "2026년 2학기",
  startsOn: "2026-09-01",
  endsOn: "2099-12-31",
  confirmationRequired: false,
  timeOverlapRule: true,
  sameSubjectRule: true,
  maxApplications: null,
};

const SAMPLE_COURSES: CourseResponse[] = [
  {
    id: 100,
    termId: 1,
    subjectId: 1,
    subjectName: "서예",
    level: "초급",
    section: "1반",
    capacity: 20,
    instructorId: null,
    instructorName: null,
    instructorBirthYear: null,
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
    subjectId: 2,
    subjectName: "요가",
    level: null,
    section: null,
    capacity: 15,
    instructorId: null,
    instructorName: null,
    instructorBirthYear: null,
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
      <IntakePage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listTerms).mockResolvedValue({ items: [SAMPLE_TERM] });
  vi.mocked(listCourses).mockResolvedValue({ items: SAMPLE_COURSES });
  vi.mocked(listApplicationCounts).mockResolvedValue({
    items: [
      { courseId: 100, count: 5 },
      { courseId: 101, count: 14 },
    ],
  });
  vi.mocked(listSelections).mockResolvedValue({
    items: [{ courseId: 101, stage: "closed" }],
  });
  vi.mocked(listClosedCourses).mockResolvedValue({
    items: [
      {
        courseId: 101,
        capacity: 15,
        selected: 14,
        waitlisted: 0,
        openSeats: 1,
        nextAdditional: { kind: "selected" },
      },
    ],
  });
  vi.mocked(listRooms).mockResolvedValue({
    items: [{ id: 1, building: "본관", floor: 2, name: "201호" }],
  });
  vi.mocked(listPriorityReasons).mockResolvedValue({
    items: [{ id: 7, name: "지난 학기 반장", method: "guaranteed" }],
  });
  vi.mocked(submitIntake).mockResolvedValue({
    memberId: 42,
    items: [
      { id: 500, courseId: 100, additional: null },
      { id: 501, courseId: 101, additional: { kind: "selected" } },
    ],
  });
});

test("새 회원 정보와 일반·마감 강좌를 함께 저장하면 요약을 알리고 입력을 비운 뒤 회원번호 칸으로 커서를 돌린다", async () => {
  const user = userEvent.setup();
  renderPage();

  const memberNoInput = await screen.findByLabelText(/회원번호/);
  await user.type(memberNoInput, "M015");
  await user.type(screen.getByLabelText(/이름/), "홍길동");
  await user.type(screen.getByLabelText(/연락처/), "010-1234-5678");
  await user.type(screen.getByLabelText(/생년월일/), "19550315");
  await user.click(screen.getByRole("radio", { name: "여" }));

  // 마감 강좌는 추가 신청 미리 보기 꼬리표가 보인다
  expect(await screen.findByText("추가 신청: 바로 당첨")).toBeInTheDocument();

  await user.click(
    screen.getByRole("checkbox", { name: "서예 초급 1반 고르기" }),
  );
  await user.click(screen.getByRole("checkbox", { name: "요가 고르기" }));

  // 마감 강좌(요가)에는 우선 배정 사유를 붙이지 않고 일반 강좌(서예)에만 보인다
  const priorityList = screen.getByRole("list", {
    name: "고른 강좌의 우선 배정",
  });
  expect(within(priorityList).getByText("서예 초급 1반")).toBeInTheDocument();
  expect(within(priorityList).queryByText("요가")).not.toBeInTheDocument();

  await user.click(
    within(priorityList).getByRole("checkbox", {
      name: "지난 학기 반장",
    }),
  );

  await user.click(
    screen.getByRole("button", { name: "등록하고 2건 신청하기" }),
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

  expect(
    await screen.findByText(
      "홍길동 (M015)님을 등록하고 1건 신청했습니다 / 요가: 추가 신청, 바로 당첨",
    ),
  ).toBeInTheDocument();
  expect(memberNoInput).toHaveValue("");
  expect(memberNoInput).toHaveFocus();
  expect(
    screen.getByRole("checkbox", { name: "서예 초급 1반 고르기" }),
  ).not.toBeChecked();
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
  const courseCheck = await screen.findByRole("checkbox", {
    name: "서예 초급 1반 고르기",
  });
  await user.click(courseCheck);

  await user.click(
    screen.getByRole("button", { name: "등록하고 1건 신청하기" }),
  );

  expect(
    await screen.findByText("이미 있는 회원번호입니다"),
  ).toBeInTheDocument();
  expect(memberNoInput).toHaveFocus();
  expect(courseCheck).toBeChecked();
});

test("신청 규칙을 어기면 규칙 위반 창을 띄우고 예외 사유를 적어 같은 회원 정보로 다시 저장한다", async () => {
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
    await screen.findByRole("checkbox", { name: "서예 초급 1반 고르기" }),
  );

  await user.click(
    screen.getByRole("button", { name: "등록하고 1건 신청하기" }),
  );

  const dialog = await screen.findByRole("dialog", {
    name: "신청 규칙을 어긴 강좌가 있습니다",
  });
  expect(
    within(dialog).getByText("서예 초급 1반: 시간 겹침 (요가)"),
  ).toBeInTheDocument();

  await user.type(within(dialog).getByLabelText(/예외 사유/), "강사 허락");
  await user.click(
    within(dialog).getByRole("button", { name: "사유 적고 신청" }),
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
  expect(
    await screen.findByText("박민수 (M020)님을 등록하고 1건 신청했습니다"),
  ).toBeInTheDocument();
});

test("임시 직원에게는 우선 배정 사유 칸을 숨기고 입력 비우기로 내용을 초기화한다", async () => {
  const user = userEvent.setup();
  renderPage("temp_staff");

  const memberNoInput = await screen.findByLabelText(/회원번호/);
  const clearButton = screen.getByRole("button", { name: "입력 비우기" });
  expect(clearButton).toBeDisabled();

  await user.type(memberNoInput, "M030");
  await user.click(
    await screen.findByRole("checkbox", { name: "서예 초급 1반 고르기" }),
  );

  expect(
    screen.queryByRole("list", { name: "고른 강좌의 우선 배정" }),
  ).not.toBeInTheDocument();
  expect(clearButton).toBeEnabled();

  await user.click(clearButton);
  expect(memberNoInput).toHaveValue("");
  expect(memberNoInput).toHaveFocus();
  expect(
    screen.getByRole("checkbox", { name: "서예 초급 1반 고르기" }),
  ).not.toBeChecked();
});

test("신규 접수에서 강좌를 고르면 최대 신청 개수·같은 과목 규칙 안내가 바로 바뀐다", async () => {
  const user = userEvent.setup();
  vi.mocked(listTerms).mockResolvedValue({
    items: [{ ...SAMPLE_TERM, maxApplications: 1 }],
  });

  renderPage("temp_staff");
  const calligraphy = await screen.findByRole("checkbox", {
    name: "서예 초급 1반 고르기",
  });
  const yoga = screen.getByRole("checkbox", { name: "요가 고르기" });

  expect(yoga).toBeEnabled();
  await user.click(calligraphy);

  expect(yoga).toBeDisabled();
  expect(yoga).toHaveAccessibleDescription(/최대 1개를 넘음/);

  // 이미 고른 강좌는 언제든 해제할 수 있고, 해제하면 제한이 바로 풀린다
  await user.click(calligraphy);
  expect(calligraphy).not.toBeChecked();
  expect(yoga).toBeEnabled();
});
