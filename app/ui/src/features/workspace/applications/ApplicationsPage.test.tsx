import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { HostError } from "../../../api/client";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { MemberResponse } from "../../../api/generated/MemberResponse";
import type { TermResponse } from "../../../api/generated/TermResponse";
import { setSession, type Session } from "../../../api/session";
import { ToastProvider } from "../../../components/overlay/ToastProvider";
import { listCourses, listCourseStatuses } from "../courses";
import { searchMembers } from "../members";
import { listPriorityReasons } from "../priority-reasons";
import { listRooms } from "../rooms";
import { listTerms } from "../terms";
import {
  deleteApplication,
  listApplications,
  setPriorityReasons,
  submitApplications,
} from "./api";
import { ApplicationsPage } from "./ApplicationsPage";

vi.mock("./api", () => ({
  listApplications: vi.fn(),
  submitApplications: vi.fn(),
  deleteApplication: vi.fn(),
  setPriorityReasons: vi.fn(),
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
  getMember: vi.fn(),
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

const SAMPLE_MEMBER: MemberResponse = {
  id: 10,
  memberNo: "M001",
  name: "홍길동",
  phoneNumber: "01012345678",
  birthDate: "1955-03-15",
  gender: "male",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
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
      {
        weekday: 3,
        start: "14:00",
        end: "15:00",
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
        <ApplicationsPage />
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
        applicationCount: 22,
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
    items: [SAMPLE_MEMBER],
    total: 1,
    page: 1,
    pageSize: 10,
  });
  vi.mocked(listApplications).mockResolvedValue({ items: [] });
  vi.mocked(submitApplications).mockResolvedValue({
    items: [{ id: 500, courseId: 100, additional: null }],
  });
  vi.mocked(deleteApplication).mockResolvedValue(undefined);
  vi.mocked(setPriorityReasons).mockResolvedValue({ lotteryCancelled: false });
});

test("회원을 고르고 단계형 슬롯에서 강좌와 우선 배정 사유를 골라 신청한다", async () => {
  const user = userEvent.setup();
  renderPage("admin");

  expect(
    await screen.findByText("앞 칸 강좌를 바꾸면 뒤 칸은 다시 고릅니다"),
  ).toBeInTheDocument();
  expect(screen.getByText("1. 회원 고르기")).toBeInTheDocument();
  expect(await screen.findByText("총 1명")).toBeInTheDocument();

  await user.click(screen.getByText("홍길동"));

  // 1번째 빈 슬롯을 열어 후보 확인(추가 신청 꼬리표 포함) 후 서예 선택
  await user.click(
    await screen.findByRole("button", { name: /1번째 강좌 고르기/ }),
  );
  expect(screen.getByText("추가 신청: 바로 당첨")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: /서예 초급 1반/ }));

  // 우선 배정 선택기에서 사유 체크
  await user.click(
    screen.getByRole("button", { name: /서예 초급 1반 우선 배정/ }),
  );
  await user.click(screen.getByRole("checkbox", { name: "지난 학기 반장" }));

  await user.click(
    screen.getByRole("button", { name: "선택한 강좌 신청하기" }),
  );

  expect(submitApplications).toHaveBeenCalledWith(1, {
    memberId: 10,
    courseIds: [100],
    overrideReason: null,
    priorities: [{ courseId: 100, reasonIds: [7] }],
  });
  expect(await screen.findByRole("status")).toHaveTextContent(
    "신청 홍길동 · 강좌 1개",
  );
});

test("앞 칸 강좌를 바꾸면 뒤 칸 선택이 비워지고 전부 비우기로 초기화된다", async () => {
  const user = userEvent.setup();
  renderPage("admin");

  await user.click(await screen.findByText("홍길동"));
  await user.click(
    await screen.findByRole("button", { name: /1번째 강좌 고르기/ }),
  );
  await user.click(screen.getByRole("button", { name: /서예 초급 1반/ }));

  await user.click(screen.getByRole("button", { name: /2번째 강좌 고르기/ }));
  await user.click(screen.getByRole("button", { name: /요가/ }));
  expect(screen.getByText(/강좌 2개 신청/)).toBeInTheDocument();

  // 1번째 칸을 요가로 바꾸면 2번째 칸은 비워진다
  await user.click(screen.getByRole("button", { name: /서예 초급 1반 ·/ }));
  const firstCandidates = screen.getByRole("region", {
    name: "1번째 강좌 후보",
  });
  await user.click(
    within(firstCandidates).getByRole("button", { name: /요가/ }),
  );
  expect(screen.getByText(/강좌 1개 신청/)).toBeInTheDocument();

  // 전부 비우기
  await user.click(screen.getByRole("button", { name: "전부 비우기" }));
  expect(screen.getByText(/강좌 0개 신청/)).toBeInTheDocument();
});

test("신청 규칙 위반 시 예외 확인 대화상자가 열리고 사유를 적어 다시 신청한다", async () => {
  const user = userEvent.setup();
  vi.mocked(submitApplications)
    .mockRejectedValueOnce(
      new HostError(
        422,
        "규칙 위반",
        "RULES_BROKEN",
        null,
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
      items: [{ id: 501, courseId: 100, additional: null }],
    });

  renderPage("staff");

  await user.click(await screen.findByText("홍길동"));
  await user.click(
    await screen.findByRole("button", { name: /1번째 강좌 고르기/ }),
  );
  await user.click(screen.getByRole("button", { name: /서예 초급 1반/ }));
  await user.click(
    screen.getByRole("button", { name: "선택한 강좌 신청하기" }),
  );

  const dialog = await screen.findByRole("dialog", {
    name: "신청 규칙 예외 확인",
  });
  expect(
    within(dialog).getByText("대상 회원: 홍길동 (M001)"),
  ).toBeInTheDocument();
  expect(within(dialog).getByText("어기는 규칙 (1건)")).toBeInTheDocument();
  expect(within(dialog).getByLabelText("예외 사유")).toHaveFocus();

  await user.type(within(dialog).getByLabelText("예외 사유"), "강사 허락");
  await user.click(
    within(dialog).getByRole("button", { name: "예외로 신청하기" }),
  );

  expect(submitApplications).toHaveBeenLastCalledWith(1, {
    memberId: 10,
    courseIds: [100],
    overrideReason: "강사 허락",
    priorities: [],
  });
});

test("이미 신청된 강좌 카드에서 신청 삭제 대화상자로 삭제한다", async () => {
  const user = userEvent.setup();
  vi.mocked(listApplications).mockResolvedValue({
    items: [
      {
        id: 500,
        courseId: 100,
        submittedAt: "2026-06-01T00:00:00Z",
        overriddenRules: [],
        priorityReasonIds: [],
      },
    ],
  });
  renderPage("admin");

  await user.click(await screen.findByText("홍길동"));
  expect(await screen.findByText("이미 신청됨")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "신청 삭제" }));

  const dialog = screen.getByRole("dialog", {
    name: "서예 초급 1반 신청을 삭제할까요?",
  });
  expect(within(dialog).getByRole("button", { name: "취소" })).toHaveFocus();
  await user.type(within(dialog).getByLabelText("사유 (선택)"), "단순 변심");
  await user.click(within(dialog).getByRole("button", { name: "신청 삭제" }));

  expect(deleteApplication).toHaveBeenCalledWith(500, { reason: "단순 변심" });
});

test("규칙에 걸린 강좌는 기본으로 숨기고, 보기를 켜면 임시 직원은 선택 불가·관리자는 예외 선택이 가능하다", async () => {
  const user = userEvent.setup();
  const overlappingCourses: CourseResponse[] = [
    ...SAMPLE_COURSES,
    {
      id: 102,
      termId: 1,
      number: null,
      subjectId: 3,
      subjectName: "한글교실",
      level: null,
      section: null,
      takesApplications: true,
      capacity: 15,
      instructorId: null,
      instructorName: null,
      schedules: [
        {
          weekday: 1,
          start: "10:30",
          end: "11:30",
          room: { id: 1, building: "본관", name: "201호" },
        },
      ],
    },
  ];
  vi.mocked(listCourses).mockResolvedValue({ items: overlappingCourses });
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
        applicationCount: 5,
        guaranteedCount: 0,
        selectionStage: "not_drawn",
        selectionSummary: null,
      },
      {
        courseId: 102,
        applicationCount: 5,
        guaranteedCount: 0,
        selectionStage: "not_drawn",
        selectionSummary: null,
      },
    ],
  });
  vi.mocked(listApplications).mockResolvedValue({
    items: [
      {
        id: 500,
        courseId: 100,
        submittedAt: "2026-06-01T00:00:00Z",
        overriddenRules: [],
        priorityReasonIds: [],
      },
    ],
  });

  const { unmount } = renderPage("temp_staff");
  await user.click(await screen.findByText("홍길동"));

  // 기본에서는 시간 겹침 강좌(한글교실)가 빠지고 개수가 안내된다
  expect(await screen.findByText(/1개 강좌는 빠졌습니다/)).toBeInTheDocument();

  await user.click(screen.getByLabelText("규칙에 걸린 강좌도 보기"));
  await user.click(screen.getByRole("button", { name: /2번째 강좌 고르기/ }));

  const koreanButton = screen.getByRole("button", { name: /한글교실/ });
  expect(koreanButton).toBeDisabled();
  expect(screen.getByText("선택 불가")).toBeInTheDocument();

  unmount();

  // 관리자는 규칙에 걸린 강좌도 예외 필요 표시와 함께 고를 수 있다
  renderPage("admin");
  await user.click(await screen.findByText("홍길동"));
  await user.click(await screen.findByLabelText("규칙에 걸린 강좌도 보기"));
  await user.click(screen.getByRole("button", { name: /2번째 강좌 고르기/ }));

  const adminKorean = screen.getByRole("button", { name: /한글교실/ });
  expect(adminKorean).toBeEnabled();
  expect(screen.getByText("예외 필요")).toBeInTheDocument();
  await user.click(adminKorean);
  expect(screen.getByText(/강좌 1개 신청/)).toBeInTheDocument();
});

test("조회 전용 역할에게는 기존 신청만 보여 주고 선택·삭제·제출 동작을 숨긴다", async () => {
  const user = userEvent.setup();
  vi.mocked(listApplications).mockResolvedValue({
    items: [
      {
        id: 500,
        courseId: 100,
        submittedAt: "2026-06-01T00:00:00Z",
        overriddenRules: [],
        priorityReasonIds: [],
      },
    ],
  });
  renderPage("read_only");

  await user.click(await screen.findByText("홍길동"));
  expect(await screen.findByText("이미 신청됨")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /선택한 강좌 신청하기/ }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "신청 삭제" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /번째 강좌 고르기/ }),
  ).not.toBeInTheDocument();
});

test("신청 제출·삭제·우선 배정 실패는 2번 오류 토스트를 띄우고 같은 일을 다시 시도하면 지운다", async () => {
  const user = userEvent.setup();
  vi.mocked(listApplications).mockResolvedValue({
    items: [
      {
        id: 500,
        courseId: 100,
        submittedAt: "2026-06-01T00:00:00Z",
        overriddenRules: [],
        priorityReasonIds: [],
      },
    ],
  });
  vi.mocked(submitApplications)
    .mockRejectedValueOnce(new Error("신청을 저장하지 못했습니다"))
    .mockResolvedValueOnce({
      items: [
        {
          id: 501,
          courseId: 101,
          additional: { kind: "waitlisted", waitlistNumber: 1 },
        },
      ],
    });
  vi.mocked(deleteApplication)
    .mockRejectedValueOnce(new Error("신청을 지우지 못했습니다"))
    .mockResolvedValueOnce(undefined);
  vi.mocked(setPriorityReasons)
    .mockRejectedValueOnce(new Error("우선 배정을 바꾸지 못했습니다"))
    .mockResolvedValueOnce({ lotteryCancelled: true });

  renderPage("admin");
  await user.click(await screen.findByText("홍길동"));
  expect(await screen.findByText("이미 신청됨")).toBeInTheDocument();

  const statusRegion = screen.getByRole("status");

  // 1) 신청 제출 실패 모달 -> 확인 뒤 재시도 시 동시 마감(자리가 방금 찼습니다) 모달 표시
  await user.click(screen.getByRole("button", { name: /2번째 강좌 고르기/ }));
  await user.click(screen.getByRole("button", { name: /요가/ }));
  await user.click(
    screen.getByRole("button", { name: "선택한 강좌 신청하기" }),
  );
  let modal = await screen.findByRole("alertdialog", { name: "신청 실패" });
  expect(within(modal).getByText("홍길동")).toBeInTheDocument();
  expect(
    within(modal).getByText("신청을 저장하지 못했습니다"),
  ).toBeInTheDocument();
  await user.click(within(modal).getByRole("button", { name: "확인" }));

  await user.click(
    screen.getByRole("button", { name: "선택한 강좌 신청하기" }),
  );
  modal = await screen.findByRole("alertdialog", { name: "대기로 접수" });
  expect(within(modal).getByText("홍길동")).toBeInTheDocument();
  expect(within(modal).getByText("요가")).toBeInTheDocument();
  expect(within(modal).getByText("대기 1번째")).toBeInTheDocument();
  await user.click(within(modal).getByRole("button", { name: "확인" }));

  // 2) 우선 배정 변경 실패 모달 -> 재시도 시 추첨 취소 모달 표시
  await user.click(
    screen.getByRole("button", { name: /서예 초급 1반 우선 배정/ }),
  );
  await user.click(screen.getByRole("checkbox", { name: "지난 학기 반장" }));
  modal = await screen.findByRole("alertdialog", {
    name: "우선 배정 수정 실패",
  });
  expect(within(modal).getByText("홍길동 · 서예 초급 1반")).toBeInTheDocument();
  expect(
    within(modal).getByText("우선 배정을 바꾸지 못했습니다"),
  ).toBeInTheDocument();
  await user.click(within(modal).getByRole("button", { name: "확인" }));

  await user.click(
    screen.getByRole("button", { name: /서예 초급 1반 우선 배정/ }),
  );
  await user.click(screen.getByRole("checkbox", { name: "지난 학기 반장" }));
  modal = await screen.findByRole("alertdialog", { name: "추첨 취소" });
  expect(within(modal).getByText("서예 초급 1반")).toBeInTheDocument();
  expect(
    within(modal).getByText("우선 배정이 바뀌어 기존 추첨이 취소되었습니다"),
  ).toBeInTheDocument();
  await user.click(within(modal).getByRole("button", { name: "확인" }));

  // 3) 신청 삭제 실패 모달 -> 재시도 시 완료 알약 토스트 표시
  await user.click(screen.getByRole("button", { name: "신청 삭제" }));
  await user.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "신청 삭제",
    }),
  );
  modal = await screen.findByRole("alertdialog", { name: "신청 삭제 실패" });
  expect(within(modal).getByText("홍길동 · 서예 초급 1반")).toBeInTheDocument();
  expect(
    within(modal).getByText("신청을 지우지 못했습니다"),
  ).toBeInTheDocument();
  await user.click(within(modal).getByRole("button", { name: "확인" }));

  await user.click(screen.getByRole("button", { name: "신청 삭제" }));
  await user.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "신청 삭제",
    }),
  );
  expect(
    await within(statusRegion).findByText("신청 삭제"),
  ).toBeInTheDocument();
  expect(statusRegion).toHaveTextContent("신청 삭제 홍길동 · 서예 초급 1반");
});

test("신청·우선 배정 저장 중 다른 회원을 골라도 보낸 시점의 회원으로 알리고 새 회원의 선택은 지우지 않는다", async () => {
  const user = userEvent.setup();
  const deferredSubmit: {
    resolve?: (value: {
      items: {
        id: number;
        courseId: number;
        additional: { kind: "waitlisted"; waitlistNumber: number } | null;
      }[];
    }) => void;
  } = {};
  const deferredPriority: {
    resolve?: (value: { lotteryCancelled: boolean }) => void;
  } = {};

  vi.mocked(searchMembers).mockResolvedValue({
    items: [
      {
        id: 10,
        memberNo: "M001",
        name: "홍길동",
        phoneNumber: "01012345678",
        birthDate: "1950-03-01",
        gender: "male",
      },
      {
        id: 11,
        memberNo: "M002",
        name: "김영희",
        phoneNumber: "01099998888",
        birthDate: "1952-05-10",
        gender: "female",
      },
    ],
    total: 2,
    page: 1,
    pageSize: 10,
  });
  vi.mocked(listApplications).mockImplementation(async (_termId, mId) =>
    mId === 10
      ? {
          items: [
            {
              id: 500,
              courseId: 100,
              status: "submitted",
              submittedAt: "2026-06-01T00:00:00Z",
              overriddenRules: [],
              priorityReasonIds: [],
            },
          ],
        }
      : { items: [] },
  );
  vi.mocked(submitApplications).mockImplementation(
    () =>
      new Promise((resolve) => {
        deferredSubmit.resolve = resolve;
      }),
  );
  vi.mocked(setPriorityReasons).mockImplementation(
    () =>
      new Promise((resolve) => {
        deferredPriority.resolve = resolve;
      }),
  );

  renderPage("admin");

  // 홍길동 선택 후 마감 강좌(요가) 추가 신청 제출 (응답 대기)
  await user.click(await screen.findByText("홍길동"));
  await user.click(
    await screen.findByRole("button", { name: /2번째 강좌 고르기/ }),
  );
  await user.click(screen.getByRole("button", { name: /요가/ }));
  await user.click(
    screen.getByRole("button", { name: "선택한 강좌 신청하기" }),
  );

  // 응답 전에 김영희로 전환하고 강좌를 골라 둔다
  await user.click(screen.getByText("김영희"));
  await user.click(
    await screen.findByRole("button", { name: /1번째 강좌 고르기/ }),
  );
  await user.click(screen.getByRole("button", { name: /서예 초급 1반/ }));
  expect(screen.getByText(/김영희 · 강좌 1개 신청/)).toBeInTheDocument();

  // 앞선 홍길동 신청 응답이 도착하면 홍길동 이름으로 알리고 김영희의 선택은 그대로 둔다
  deferredSubmit.resolve?.({
    items: [
      {
        id: 501,
        courseId: 101,
        additional: { kind: "waitlisted", waitlistNumber: 2 },
      },
    ],
  });
  const modal = await screen.findByRole("alertdialog", { name: "대기로 접수" });
  expect(within(modal).getByText("홍길동")).toBeInTheDocument();
  expect(within(modal).getByText("요가")).toBeInTheDocument();
  expect(within(modal).getByText("대기 2번째")).toBeInTheDocument();
  await user.click(within(modal).getByRole("button", { name: "확인" }));
  expect(screen.getByText(/김영희 · 강좌 1개 신청/)).toBeInTheDocument();

  // 홍길동으로 돌아가면 앞선 무효화로 신청 목록을 다시 받는다
  const callsBeforeReturn = vi
    .mocked(listApplications)
    .mock.calls.filter(([, mId]) => mId === 10).length;
  await user.click(screen.getByText("홍길동"));
  expect(
    vi.mocked(listApplications).mock.calls.filter(([, mId]) => mId === 10)
      .length,
  ).toBeGreaterThan(callsBeforeReturn);

  // 우선 배정 수정 중 김영희로 바꿔도 홍길동 이름으로 알린다
  await user.click(
    await screen.findByRole("button", { name: /서예 초급 1반 우선 배정/ }),
  );
  await user.click(screen.getByRole("checkbox", { name: "지난 학기 반장" }));
  await user.click(screen.getByText("김영희"));
  deferredPriority.resolve?.({ lotteryCancelled: false });

  const statusRegion = screen.getByRole("status");
  expect(
    await within(statusRegion).findByText("우선 배정 수정"),
  ).toBeInTheDocument();
  expect(statusRegion).toHaveTextContent(
    "우선 배정 수정 홍길동 · 서예 초급 1반",
  );
});

test("신청 실패 모달은 서버 거부와 연결 끊김을 구분해 안내하고, 응답을 못 받았으면 신청 목록을 다시 받는다", async () => {
  const user = userEvent.setup();
  vi.mocked(submitApplications)
    .mockRejectedValueOnce(
      new HostError(
        409,
        "자유 수강 강좌는 신청을 받지 않습니다",
        "COURSE_TAKES_NO_APPLICATIONS",
      ),
    )
    .mockRejectedValueOnce(
      new HostError(0, "호스트에 연결하지 못했습니다. 연결을 확인해 주세요"),
    );

  renderPage("admin");
  await user.click(await screen.findByText("홍길동"));

  await user.click(
    await screen.findByRole("button", { name: /1번째 강좌 고르기/ }),
  );
  await user.click(screen.getByRole("button", { name: /요가/ }));

  const callsBeforeReject = vi.mocked(listApplications).mock.calls.length;
  await user.click(
    screen.getByRole("button", { name: "선택한 강좌 신청하기" }),
  );
  let modal = await screen.findByRole("alertdialog", { name: "신청 실패" });
  expect(
    within(modal).getByText("신청은 저장되지 않았습니다."),
  ).toBeInTheDocument();
  expect(vi.mocked(listApplications).mock.calls.length).toBe(callsBeforeReject);
  await user.click(within(modal).getByRole("button", { name: "확인" }));

  const callsBeforeNetworkError = vi.mocked(listApplications).mock.calls.length;
  await user.click(
    screen.getByRole("button", { name: "선택한 강좌 신청하기" }),
  );
  modal = await screen.findByRole("alertdialog", { name: "신청 실패" });
  expect(
    within(modal).getByText(
      "저장됐는지 확인하지 못했습니다. 신청 목록을 확인한 뒤 다시 해 주세요.",
    ),
  ).toBeInTheDocument();
  expect(vi.mocked(listApplications).mock.calls.length).toBeGreaterThan(
    callsBeforeNetworkError,
  );
  await user.click(within(modal).getByRole("button", { name: "확인" }));
});
