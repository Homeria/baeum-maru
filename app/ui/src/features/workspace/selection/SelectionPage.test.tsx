import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToastProvider } from "../../../components/overlay/ToastProvider";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import type { CourseLotteryResponse } from "../../../api/generated/CourseLotteryResponse";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { TermResponse } from "../../../api/generated/TermResponse";
import { listCourses, listCourseStatuses } from "../courses";
import { listTerms } from "../terms";
import { closeSelection, getLottery, runLottery } from "./api";
import { SelectionPage } from "./SelectionPage";

vi.mock("./api", () => ({
  getLottery: vi.fn(),
  runLottery: vi.fn(),
  closeSelection: vi.fn(),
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
    capacity: 2,
    instructorId: null,
    instructorName: null,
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
    subjectName: "노래교실",
    level: null,
    section: "A반",
    takesApplications: true,
    capacity: 15,
    instructorId: null,
    instructorName: null,
    schedules: [],
  },
];

const BEFORE_DRAW: CourseLotteryResponse = {
  capacity: 2,
  stage: "not_drawn",
  selectedCount: 0,
  canDraw: true,
  entrants: [
    {
      applicationId: 1,
      memberName: "김반장",
      memberNo: "M001",
      guaranteed: true,
    },
    {
      applicationId: 2,
      memberName: "이신청",
      memberNo: "M002",
      guaranteed: false,
    },
    {
      applicationId: 3,
      memberName: "박대기",
      memberNo: "M003",
      guaranteed: false,
    },
  ],
};

const AFTER_DRAW: CourseLotteryResponse = {
  ...BEFORE_DRAW,
  stage: "drawn",
  selectedCount: 2,
};

function renderPage(isHost = true) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <SelectionPage isHost={isHost} />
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
        applicationCount: 3,
        guaranteedCount: 1,
        selectionStage: "not_drawn",
        selectionSummary: null,
      },
      {
        courseId: 101,
        applicationCount: 12,
        guaranteedCount: 0,
        selectionStage: "closed",
        selectionSummary: null,
      },
    ],
  });
  vi.mocked(getLottery).mockResolvedValue(BEFORE_DRAW);
  vi.mocked(runLottery).mockResolvedValue(AFTER_DRAW);
  vi.mocked(closeSelection).mockResolvedValue(undefined);
});

test("왼쪽 강좌 목록과 3열 보드가 열리고 추첨 시작·멈춤으로 결과를 확정한다", async () => {
  const user = userEvent.setup();
  renderPage(true);

  expect(
    await screen.findByRole("tab", { name: "마감 전 (1)" }),
  ).toHaveAttribute("aria-selected", "true");
  expect(
    screen.getByRole("tab", { name: "선발 마감 (1)" }),
  ).toBeInTheDocument();
  expect(
    await screen.findByRole("heading", { level: 2, name: "서예 초급 1반" }),
  ).toBeInTheDocument();

  // 추첨 전에는 선발 마감이 비활성이고 당첨자 칸은 빈 상태 안내를 보여 준다
  expect(screen.getByRole("button", { name: "선발 마감" })).toBeDisabled();
  const applicants = screen.getByRole("region", { name: "신청자" });
  expect(within(applicants).getByText("김반장")).toBeInTheDocument();
  expect(within(applicants).getByText("우선")).toBeInTheDocument();

  const winners = screen.getByRole("region", { name: "당첨자" });
  expect(within(winners).getByText("아직 추첨 전입니다.")).toBeInTheDocument();

  // 추첨 시작 -> 섞는 중 -> 멈춤
  await user.click(screen.getByRole("button", { name: "추첨 시작" }));
  const waitlistedDuring = screen.getByRole("region", { name: "대기자" });
  expect(winners).toHaveAttribute("data-shuffling", "true");
  expect(waitlistedDuring).toHaveAttribute("data-shuffling", "true");
  expect(within(winners).getByText("김반장")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "멈춤" }));
  expect(runLottery).toHaveBeenCalledWith(100);

  const waitlisted = screen.getByRole("region", { name: "대기자" });
  expect(within(waitlisted).getByText("박대기")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "다시 추첨" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "선발 마감" })).toBeEnabled();
});

test("추첨 뒤 선발 마감 확인 대화상자에서 취소·마감이 동작한다", async () => {
  const user = userEvent.setup();
  vi.mocked(getLottery).mockResolvedValue(AFTER_DRAW);
  renderPage(true);

  await user.click(await screen.findByRole("button", { name: "선발 마감" }));

  const dialog = screen.getByRole("dialog", {
    name: "서예 초급 1반의 선발을 마감할까요?",
  });
  expect(within(dialog).getByRole("button", { name: "취소" })).toHaveFocus();

  await user.click(within(dialog).getByRole("button", { name: "선발 마감" }));
  expect(closeSelection).toHaveBeenCalledWith(100);
});

test("접속 PC에서는 조회 안내만 띄우고 동작 버튼과 신청자 우선 배지를 숨긴다", async () => {
  vi.mocked(getLottery).mockResolvedValue({
    ...AFTER_DRAW,
    canDraw: false,
  });
  renderPage(false);

  expect(
    await screen.findByText(/접속 PC에서는 추첨 결과를 실시간으로 조회/),
  ).toBeInTheDocument();
  expect(
    await screen.findByRole("heading", { level: 2, name: "서예 초급 1반" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "추첨 시작" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "선발 마감" }),
  ).not.toBeInTheDocument();

  const applicants = screen.getByRole("region", { name: "신청자" });
  expect(within(applicants).queryByText("우선")).not.toBeInTheDocument();
  const winners = screen.getByRole("region", { name: "당첨자" });
  expect(within(winners).getByText("우선")).toBeInTheDocument();
});

test("공개 참관 모드에서는 신청자 우선 배지를 숨기고 마감 전 다시 추첨과 편집 복귀가 동작한다", async () => {
  const user = userEvent.setup();
  renderPage(true);

  await user.click(
    await screen.findByRole("button", { name: "참관 모드로 크게 보기" }),
  );
  const audience = screen.getByRole("region", { name: "공개 참관 추첨" });
  expect(within(audience).getByText("배움마루 공개 추첨")).toBeInTheDocument();

  const applicants = within(audience).getByRole("region", { name: "신청자" });
  expect(within(applicants).queryByText("우선")).not.toBeInTheDocument();
  expect(
    within(audience).getByRole("button", { name: "선발 마감" }),
  ).toBeDisabled();

  await user.click(within(audience).getByRole("button", { name: "추첨 시작" }));
  expect(
    within(audience).getByRole("button", { name: "< 이전 강좌" }),
  ).toBeDisabled();
  await user.click(within(audience).getByRole("button", { name: "멈춤" }));

  expect(
    within(audience).getByRole("button", { name: "다시 추첨" }),
  ).toBeEnabled();
  expect(
    within(audience).getByRole("button", { name: "선발 마감" }),
  ).toBeEnabled();
  expect(
    within(audience).getByText(/추첨 시각: .* · 결과 자동 저장됨/),
  ).toBeInTheDocument();

  // 선발 마감 전에는 확인 창을 거쳐 다시 섞고 재추첨할 수 있다(BR-L4)
  await user.click(within(audience).getByRole("button", { name: "다시 추첨" }));
  const redrawDialog = screen.getByRole("dialog", {
    name: "서예 초급 1반을(를) 다시 추첨할까요?",
  });
  expect(
    within(redrawDialog).getByRole("button", { name: "취소" }),
  ).toHaveFocus();
  await user.click(
    within(redrawDialog).getByRole("button", { name: "다시 추첨" }),
  );
  // 확인 직후 바로 결정되지 않고 섞는 중 상태에 들어간다
  expect(runLottery).toHaveBeenCalledTimes(1);
  expect(within(audience).getByText("섞는 중")).toBeInTheDocument();
  expect(
    within(audience).getByRole("region", { name: "당첨자" }),
  ).toHaveAttribute("data-shuffling", "true");
  const stopAfterRedraw = within(audience).getByRole("button", {
    name: "멈춤",
  });
  expect(stopAfterRedraw).toBeEnabled();
  expect(stopAfterRedraw).not.toHaveFocus();
  await user.click(stopAfterRedraw);
  expect(runLottery).toHaveBeenCalledTimes(2);

  await user.click(
    within(audience).getByRole("button", { name: "편집 화면으로 돌아가기" }),
  );
  expect(
    screen.queryByRole("region", { name: "공개 참관 추첨" }),
  ).not.toBeInTheDocument();
});

test("참관 모드에서 강좌를 추첨·마감해도 마감 탭으로 넘어가지 않고 다음 미마감 강좌로 이어진다", async () => {
  const user = userEvent.setup();
  const thirdCourse: CourseResponse = {
    id: 102,
    termId: 1,
    number: null,
    subjectId: 3,
    subjectName: "탁구",
    level: "중급",
    section: null,
    takesApplications: true,
    capacity: 10,
    instructorId: null,
    instructorName: null,
    schedules: [],
  };
  vi.mocked(listCourses).mockResolvedValue({
    items: [SAMPLE_COURSES[0]!, thirdCourse, SAMPLE_COURSES[1]!],
  });
  let closedFirst = false;
  vi.mocked(listCourseStatuses).mockImplementation(async () => ({
    items: [
      {
        courseId: 100,
        applicationCount: 3,
        guaranteedCount: 1,
        selectionStage: closedFirst ? "closed" : "drawn",
        selectionSummary: null,
      },
      {
        courseId: 102,
        applicationCount: 15,
        guaranteedCount: 0,
        selectionStage: "not_drawn",
        selectionSummary: null,
      },
      {
        courseId: 101,
        applicationCount: 12,
        guaranteedCount: 0,
        selectionStage: "closed",
        selectionSummary: null,
      },
    ],
  }));
  vi.mocked(getLottery).mockImplementation(async (courseId) => {
    if (courseId === 100) {
      return { ...AFTER_DRAW, stage: closedFirst ? "closed" : "drawn" };
    }
    return { ...BEFORE_DRAW, stage: "not_drawn" };
  });
  vi.mocked(closeSelection).mockImplementation(async () => {
    closedFirst = true;
  });

  renderPage(true);

  await user.click(
    await screen.findByRole("button", { name: "참관 모드로 크게 보기" }),
  );
  const audience = screen.getByRole("region", { name: "공개 참관 추첨" });

  await user.click(within(audience).getByRole("button", { name: "선발 마감" }));
  const confirmDialog = screen.getByRole("dialog", {
    name: "서예 초급 1반의 선발을 마감할까요?",
  });
  await user.click(
    within(confirmDialog).getByRole("button", { name: "선발 마감" }),
  );

  // 방금 마감한 강좌 결과를 유지한 채 다음 강좌는 이미 마감된 '노래교실 A반'이 아니라 남은 '탁구 중급'을 가리킨다
  expect(
    await within(audience).findByRole("heading", {
      level: 2,
      name: "서예 초급 1반",
    }),
  ).toBeInTheDocument();
  const nextButton = await within(audience).findByRole("button", {
    name: "다음 강좌: 탁구 중급 >",
  });
  expect(nextButton).toBeEnabled();

  await user.click(nextButton);
  const nextAudience = await screen.findByRole("region", {
    name: "공개 참관 추첨",
  });
  expect(
    await within(nextAudience).findByRole("heading", {
      level: 2,
      name: "탁구 중급",
    }),
  ).toBeInTheDocument();
});

test("참관 모드 상단 강좌 선택 상자로 다른 강좌로 이동하고 섞는 중에는 잠근다", async () => {
  const user = userEvent.setup();
  vi.mocked(getLottery).mockImplementation(async (courseId) => {
    if (courseId === 101) {
      return { ...AFTER_DRAW, stage: "closed" };
    }
    return BEFORE_DRAW;
  });
  renderPage(true);

  await user.click(
    await screen.findByRole("button", { name: "참관 모드로 크게 보기" }),
  );
  const audience = screen.getByRole("region", { name: "공개 참관 추첨" });
  const courseSelect = within(audience).getByLabelText("강좌");
  expect(courseSelect).toHaveValue("100");

  // 섞는 중에는 강좌 선택 상자가 잠긴다
  await user.click(within(audience).getByRole("button", { name: "추첨 시작" }));
  expect(courseSelect).toBeDisabled();
  await user.click(within(audience).getByRole("button", { name: "멈춤" }));
  expect(courseSelect).toBeEnabled();

  // 마감된 강좌를 선택해 결과를 확인해도 남은 강좌로 이어서 돌아갈 수 있다
  await user.selectOptions(courseSelect, "101");
  const nextAudience = await screen.findByRole("region", {
    name: "공개 참관 추첨",
  });
  expect(
    await within(nextAudience).findByRole("heading", {
      level: 2,
      name: "노래교실 A반",
    }),
  ).toBeInTheDocument();
  expect(
    within(nextAudience).getByRole("button", {
      name: "다음 강좌: 서예 초급 1반 >",
    }),
  ).toBeEnabled();
});

test("자유 수강 강좌는 추첨 탭 목록에서 뺀다 (BR-T9)", async () => {
  const openCourse: CourseResponse = {
    ...SAMPLE_COURSES[1],
    id: 102,
    subjectName: "탁구",
    level: null,
    section: null,
    takesApplications: false,
    capacity: null,
  };
  vi.mocked(listCourses).mockResolvedValue({
    items: [...SAMPLE_COURSES, openCourse],
  });

  renderPage(true);
  expect(await screen.findByText("서예 초급 1반")).toBeInTheDocument();
  expect(screen.queryByText("탁구")).not.toBeInTheDocument();
});

test("추첨 실패는 오류 토스트로 띄우고 다른 강좌로 옮기면 앞 실패 토스트를 지운다", async () => {
  const user = userEvent.setup();
  vi.mocked(runLottery).mockRejectedValueOnce(
    new Error("선발을 마감한 강좌입니다"),
  );

  renderPage(true);

  await user.click(await screen.findByRole("button", { name: "추첨 시작" }));
  await user.click(screen.getByRole("button", { name: "멈춤" }));

  const alertRegion = screen.getByRole("alert");
  expect(
    await within(alertRegion).findByText("선발을 마감한 강좌입니다"),
  ).toBeInTheDocument();

  // 다른 강좌로 옮기면 이전 강좌의 추첨 실패 토스트를 지운다
  await user.click(screen.getByRole("tab", { name: "선발 마감 (1)" }));
  expect(alertRegion).toBeEmptyDOMElement();
});

test("추첨 실패 뒤 학기 변경·메뉴 재진입 시 앞 강좌 실패를 지우고, 같은 강좌로 참관 화면을 여닫을 때는 유지한다", async () => {
  const user = userEvent.setup();
  const secondTerm = { ...SAMPLE_TERM, id: 2, name: "2027년 1학기" };
  const thirdCourse: CourseResponse = {
    ...SAMPLE_COURSES[0],
    id: 200,
    termId: 2,
    subjectName: "수채화",
    level: null,
    section: null,
  };
  const secondOpenCourse: CourseResponse = {
    ...SAMPLE_COURSES[0],
    id: 103,
    subjectName: "노래교실",
    level: null,
    section: "A반",
  };
  vi.mocked(listTerms).mockResolvedValue({ items: [SAMPLE_TERM, secondTerm] });
  vi.mocked(listCourses).mockImplementation(async (termId) =>
    termId === 2
      ? { items: [thirdCourse] }
      : { items: [SAMPLE_COURSES[0], secondOpenCourse] },
  );
  vi.mocked(listCourseStatuses).mockImplementation(async (termId) =>
    termId === 2
      ? {
          items: [
            {
              courseId: 200,
              applicationCount: 3,
              guaranteedCount: 0,
              selectionStage: "not_drawn",
              selectionSummary: null,
            },
          ],
        }
      : {
          items: [
            {
              courseId: 100,
              applicationCount: 3,
              guaranteedCount: 1,
              selectionStage: "not_drawn",
              selectionSummary: null,
            },
            {
              courseId: 103,
              applicationCount: 3,
              guaranteedCount: 0,
              selectionStage: "not_drawn",
              selectionSummary: null,
            },
          ],
        },
  );
  vi.mocked(runLottery).mockRejectedValue(
    new Error("선발을 마감한 강좌입니다"),
  );

  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  function SwitchableWrapper({
    showSelection,
    audience,
  }: {
    showSelection: boolean;
    audience: boolean;
  }) {
    return (
      <QueryClientProvider client={client}>
        <ToastProvider>
          {showSelection ? (
            <SelectionPage isHost audienceMode={audience} />
          ) : (
            <p>다른 메뉴</p>
          )}
        </ToastProvider>
      </QueryClientProvider>
    );
  }

  const { rerender } = render(
    <SwitchableWrapper showSelection audience={false} />,
  );

  // 같은 강좌(100)로 참관 화면을 여닫을 때는 실패 토스트가 유지된다
  await user.click(await screen.findByRole("button", { name: "추첨 시작" }));
  await user.click(screen.getByRole("button", { name: "멈춤" }));
  const alertRegion = screen.getByRole("alert");
  expect(
    await within(alertRegion).findByText("선발을 마감한 강좌입니다"),
  ).toBeInTheDocument();

  rerender(<SwitchableWrapper showSelection audience />);
  expect(
    await screen.findByRole("region", { name: "공개 참관 추첨" }),
  ).toBeInTheDocument();
  expect(alertRegion).toHaveTextContent("선발을 마감한 강좌입니다");

  rerender(<SwitchableWrapper showSelection audience={false} />);
  expect(alertRegion).toHaveTextContent("선발을 마감한 강좌입니다");

  // 가. 학기를 바꾸면 이전 학기 강좌(100)의 실패 토스트를 지운다
  await user.selectOptions(screen.getByLabelText("학기"), "2");
  expect(
    await screen.findByRole("region", { name: "수채화 추첨" }),
  ).toBeInTheDocument();
  expect(alertRegion).toBeEmptyDOMElement();

  // 나. 두 번째 강좌(103)에서 실패한 뒤 다른 메뉴에 갔다 와 첫 강좌(100)가 열리면 지운다
  await user.selectOptions(screen.getByLabelText("학기"), "1");
  await user.click(
    await screen.findByRole("button", { name: /^노래교실 A반/ }),
  );
  await user.click(screen.getByRole("button", { name: "추첨 시작" }));
  await user.click(screen.getByRole("button", { name: "멈춤" }));
  expect(
    await within(alertRegion).findByText("선발을 마감한 강좌입니다"),
  ).toBeInTheDocument();

  rerender(<SwitchableWrapper showSelection={false} audience={false} />);
  expect(screen.getByText("다른 메뉴")).toBeInTheDocument();

  rerender(<SwitchableWrapper showSelection audience={false} />);
  expect(
    await screen.findByRole("region", { name: "서예 초급 1반 추첨" }),
  ).toBeInTheDocument();
  expect(alertRegion).toBeEmptyDOMElement();
});

test("정원 이하 강좌에서 전원 당첨 요청 중 다른 강좌로 옮기면 늦게 온 앞 강좌 실패를 띄우지 않는다", async () => {
  const user = userEvent.setup();
  const deferred: { reject?: (reason?: unknown) => void } = {};
  const secondOpenCourse: CourseResponse = {
    ...SAMPLE_COURSES[0],
    id: 103,
    subjectName: "노래교실",
    level: null,
    section: "A반",
  };
  vi.mocked(listCourses).mockResolvedValue({
    items: [SAMPLE_COURSES[0], secondOpenCourse],
  });
  vi.mocked(listCourseStatuses).mockResolvedValue({
    items: [
      {
        courseId: 100,
        applicationCount: 1,
        guaranteedCount: 0,
        selectionStage: "not_drawn",
        selectionSummary: null,
      },
      {
        courseId: 103,
        applicationCount: 3,
        guaranteedCount: 0,
        selectionStage: "not_drawn",
        selectionSummary: null,
      },
    ],
  });
  vi.mocked(getLottery).mockImplementation(async (courseId) =>
    courseId === 100
      ? {
          ...BEFORE_DRAW,
          capacity: 5,
          entrants: [BEFORE_DRAW.entrants[0]],
        }
      : BEFORE_DRAW,
  );
  vi.mocked(runLottery).mockImplementation(
    () =>
      new Promise((_, reject) => {
        deferred.reject = reject;
      }),
  );

  renderPage(true);

  await user.click(await screen.findByRole("button", { name: "전원 당첨" }));
  await user.click(screen.getByRole("button", { name: /^노래교실 A반/ }));
  expect(
    await screen.findByRole("region", { name: "노래교실 A반 추첨" }),
  ).toBeInTheDocument();

  deferred.reject?.(new Error("앞 강좌 실패"));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(screen.getByRole("alert")).toBeEmptyDOMElement();
});

test("추첨과 선발 마감 실패는 재시도하거나 다른 강좌로 옮길 때 지워진다", async () => {
  const user = userEvent.setup();
  vi.mocked(runLottery)
    .mockRejectedValueOnce(new Error("추첨할 수 없습니다"))
    .mockResolvedValueOnce(AFTER_DRAW);
  vi.mocked(closeSelection)
    .mockRejectedValueOnce(new Error("마감할 수 없습니다"))
    .mockRejectedValueOnce(new Error("마감에 다시 실패했습니다"));

  renderPage(true);
  const alertRegion = screen.getByRole("alert");

  // 추첨 실패 -> 같은 강좌에서 다시 추첨해 성공하면 앞 실패가 지워진다
  await user.click(await screen.findByRole("button", { name: "추첨 시작" }));
  await user.click(screen.getByRole("button", { name: "멈춤" }));
  expect(await within(alertRegion).findByText("추첨 실패")).toBeInTheDocument();
  expect(alertRegion).toHaveTextContent("추첨 실패 추첨할 수 없습니다");

  await user.click(screen.getByRole("button", { name: "추첨 시작" }));
  expect(alertRegion).toBeEmptyDOMElement();
  await user.click(screen.getByRole("button", { name: "멈춤" }));
  expect(
    await screen.findByRole("button", { name: "선발 마감" }),
  ).toBeEnabled();

  // 선발 마감 실패 -> 재시도 시 앞 실패가 새 실패로 교체되고, 다른 강좌로 옮기면 지워진다
  await user.click(screen.getByRole("button", { name: "선발 마감" }));
  await user.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "선발 마감",
    }),
  );
  expect(
    await within(alertRegion).findByText("선발 마감 실패"),
  ).toBeInTheDocument();
  expect(alertRegion).toHaveTextContent("선발 마감 실패 마감할 수 없습니다");

  await user.click(screen.getByRole("button", { name: "선발 마감" }));
  await user.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "선발 마감",
    }),
  );
  expect(
    await within(alertRegion).findByText("마감에 다시 실패했습니다"),
  ).toBeInTheDocument();
  expect(alertRegion).not.toHaveTextContent("마감할 수 없습니다");

  await user.click(screen.getByRole("tab", { name: "선발 마감 (1)" }));
  expect(alertRegion).toBeEmptyDOMElement();
});

test("선발 마감을 다시 시도해 성공하면 앞 실패 토스트가 지워진다", async () => {
  const user = userEvent.setup();
  vi.mocked(runLottery).mockResolvedValueOnce(AFTER_DRAW);
  vi.mocked(closeSelection)
    .mockRejectedValueOnce(new Error("마감할 수 없습니다"))
    .mockResolvedValueOnce(undefined);

  renderPage(true);
  const alertRegion = screen.getByRole("alert");

  await user.click(await screen.findByRole("button", { name: "추첨 시작" }));
  await user.click(screen.getByRole("button", { name: "멈춤" }));

  // 첫 번째 선발 마감은 실패해 빨간 토스트가 뜬다
  await user.click(await screen.findByRole("button", { name: "선발 마감" }));
  await user.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "선발 마감",
    }),
  );
  expect(
    await within(alertRegion).findByText("마감할 수 없습니다"),
  ).toBeInTheDocument();

  // 다시 시도해 성공하면 앞 실패 토스트가 지워진다
  await user.click(screen.getByRole("button", { name: "선발 마감" }));
  await user.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "선발 마감",
    }),
  );
  await waitFor(() => expect(closeSelection).toHaveBeenCalledTimes(2));
  expect(alertRegion).toBeEmptyDOMElement();
});
