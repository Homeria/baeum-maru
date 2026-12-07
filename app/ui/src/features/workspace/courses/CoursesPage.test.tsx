import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { CourseStatusResponse } from "../../../api/generated/CourseStatusResponse";
import type { RoomResponse } from "../../../api/generated/RoomResponse";
import type { SubjectResponse } from "../../../api/generated/SubjectResponse";
import type { TermResponse } from "../../../api/generated/TermResponse";
import { setSession, type Session } from "../../../api/session";
import { listInstructors } from "../instructors";
import { listRooms } from "../rooms";
import { listSubjects } from "../subjects";
import { listTerms } from "../terms";
import {
  createCourse,
  deleteCourse,
  listCourses,
  listCourseStatuses,
  updateCourse,
} from "./api";
import { CoursesPage } from "./CoursesPage";

vi.mock("./api", () => ({
  listCourses: vi.fn(),
  listCourseStatuses: vi.fn(),
  createCourse: vi.fn(),
  updateCourse: vi.fn(),
  deleteCourse: vi.fn(),
  createTermSetup: vi.fn(),
}));

vi.mock("../terms/api", () => ({
  listTerms: vi.fn(),
  createTerm: vi.fn(),
  updateTerm: vi.fn(),
  deleteTerm: vi.fn(),
}));

vi.mock("../subjects/api", () => ({
  listSubjects: vi.fn(),
}));

vi.mock("../rooms/api", () => ({
  listRooms: vi.fn(),
}));

vi.mock("../instructors/api", () => ({
  listInstructors: vi.fn(),
}));

const SAMPLE_TERM: TermResponse = {
  id: 1,
  name: "2026년 2학기",
  startsOn: "2026-09-01",
  endsOn: "2026-12-20",
  confirmationRequired: false,
  timeOverlapRule: true,
  sameSubjectRule: true,
  maxApplications: 4,
  courseCount: 2,
};

const SAMPLE_SUBJECT: SubjectResponse = {
  id: 10,
  name: "서예",
  category: "문화",
};

const SAMPLE_ROOMS: RoomResponse[] = [
  { id: 20, building: "본관", floor: 2, name: "201호" },
  { id: 21, building: "본관", floor: 1, name: "체육관" },
];

const SAMPLE_COURSE: CourseResponse = {
  id: 100,
  termId: 1,
  subjectId: 10,
  subjectName: "서예",
  level: "초급",
  section: "1반",
  capacity: 20,
  instructorId: null,
  instructorName: null,
  schedules: [
    {
      weekday: 1,
      start: "10:00",
      end: "11:00",
      room: { id: 20, building: "본관", name: "201호" },
    },
    {
      weekday: 3,
      start: "14:00",
      end: "15:00",
      room: { id: 20, building: "본관", name: "201호" },
    },
  ],
};

const SAMPLE_STATUS: CourseStatusResponse = {
  courseId: 100,
  applicationCount: 24,
  guaranteedCount: 1,
  selectionStage: "not_drawn",
  selectionSummary: null,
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
      <CoursesPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listTerms).mockResolvedValue({ items: [SAMPLE_TERM] });
  vi.mocked(listCourses).mockResolvedValue({ items: [SAMPLE_COURSE] });
  vi.mocked(listCourseStatuses).mockResolvedValue({ items: [SAMPLE_STATUS] });
  vi.mocked(listSubjects).mockResolvedValue({ items: [SAMPLE_SUBJECT] });
  vi.mocked(listRooms).mockResolvedValue({ items: SAMPLE_ROOMS });
  vi.mocked(listInstructors).mockResolvedValue({ items: [] });
  vi.mocked(createCourse).mockResolvedValue({ id: 101 });
  vi.mocked(updateCourse).mockResolvedValue(SAMPLE_COURSE);
  vi.mocked(deleteCourse).mockResolvedValue(undefined);
});

test("여러 시간대 강좌와 신청 현황을 보여 주고 강좌 추가 서랍과 닫기 확인이 동작한다", async () => {
  const user = userEvent.setup();
  renderPage("admin");

  expect(await screen.findByText("서예 초급 1반")).toBeInTheDocument();
  expect(screen.getByText("월 10:00~11:00")).toBeInTheDocument();
  expect(screen.getByText("수 14:00~15:00")).toBeInTheDocument();
  expect(screen.getByText("24 / 20명")).toBeInTheDocument();
  expect(screen.getByText("총 1개 강좌 · 신청 24건")).toBeInTheDocument();
  expect(screen.getByText(/회원당 최대 4개 신청/)).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "학기 고치기" }),
  ).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "+ 강좌 추가" }));
  const drawer = screen.getByRole("dialog", { name: "새 강좌 등록" });

  await user.selectOptions(within(drawer).getByLabelText("과목"), "10");
  await user.type(within(drawer).getByLabelText("정원"), "15");
  await user.type(within(drawer).getByLabelText("1번째 시작 시각"), "09:00");
  await user.type(within(drawer).getByLabelText("1번째 종료 시각"), "10:00");

  await user.click(within(drawer).getByRole("button", { name: "그만두기" }));
  expect(
    screen.getByRole("dialog", { name: "저장하지 않은 내용이 있습니다" }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "계속 편집" }));

  await user.click(within(drawer).getByRole("button", { name: "등록" }));
  expect(createCourse).toHaveBeenCalledWith(1, {
    subjectId: 10,
    level: "",
    section: "",
    capacity: 15,
    instructorId: null,
    schedules: [{ weekday: 1, start: "09:00", end: "10:00", roomId: null }],
  });
  expect(await screen.findByRole("status")).toHaveTextContent(
    "등록했습니다: 서예",
  );
});

test("목록 필터와 주간 시간표 전환 및 카드 클릭 고치기가 동작한다", async () => {
  const user = userEvent.setup();
  const secondCourse: CourseResponse = {
    id: 101,
    termId: 1,
    subjectId: 11,
    subjectName: "요가",
    level: null,
    section: null,
    capacity: 15,
    instructorId: 30,
    instructorName: "이강사",
    schedules: [
      {
        weekday: 2,
        start: "10:00",
        end: "11:00",
        room: { id: 21, building: "본관", name: "체육관" },
      },
    ],
  };
  vi.mocked(listCourses).mockResolvedValue({
    items: [SAMPLE_COURSE, secondCourse],
  });
  vi.mocked(listCourseStatuses).mockResolvedValue({
    items: [
      SAMPLE_STATUS,
      {
        courseId: 101,
        applicationCount: 12,
        guaranteedCount: 0,
        selectionStage: "not_drawn",
        selectionSummary: null,
      },
    ],
  });
  vi.mocked(listInstructors).mockResolvedValue({
    items: [{ id: 30, name: "이강사", phone: "01000009003", memo: null }],
  });

  renderPage("admin");
  expect(await screen.findByText("서예 초급 1반")).toBeInTheDocument();
  expect(screen.getByText("요가")).toBeInTheDocument();
  expect(screen.getByText("총 2개 강좌 · 신청 36건")).toBeInTheDocument();

  // 강사 미지정만 필터
  await user.click(screen.getByLabelText("강사 미지정만"));
  expect(screen.getByText("서예 초급 1반")).toBeInTheDocument();
  expect(screen.queryByText("요가")).not.toBeInTheDocument();

  // 필터를 풀고 강의실 필터 적용
  await user.click(screen.getByLabelText("강사 미지정만"));
  await user.selectOptions(screen.getByLabelText("강의실 필터"), "21");
  expect(screen.getByText("요가")).toBeInTheDocument();
  expect(screen.queryByText("서예 초급 1반")).not.toBeInTheDocument();

  // 강의실 필터 해제 후 주간 시간표 전환
  await user.selectOptions(screen.getByLabelText("강의실 필터"), "");
  await user.click(screen.getByRole("button", { name: "주간 시간표" }));

  const timetable = screen.getByRole("table", { name: "주간 시간표" });
  expect(
    within(timetable).getByRole("columnheader", { name: "월" }),
  ).toBeInTheDocument();
  expect(
    within(timetable).getByRole("columnheader", { name: "토" }),
  ).toBeInTheDocument();
  expect(within(timetable).getByText("체육관 · 이강사")).toBeInTheDocument();
  expect(within(timetable).getByText("12 / 15명")).toBeInTheDocument();

  // 시간표 카드를 누르면 강좌 고치기가 열린다
  await user.click(within(timetable).getByRole("button", { name: /요가/ }));
  expect(
    screen.getByRole("dialog", { name: "강좌 고치기" }),
  ).toBeInTheDocument();
});

test("강좌 지우기 확인 대화상자가 동작한다", async () => {
  const user = userEvent.setup();
  renderPage("admin");

  expect(await screen.findByText("서예 초급 1반")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "고치기" }));
  const drawer = screen.getByRole("dialog", { name: "강좌 고치기" });
  await user.click(within(drawer).getByRole("button", { name: "지우기" }));

  const confirm = screen.getByRole("dialog", {
    name: "서예 초급 1반 강좌를 지울까요?",
  });
  expect(
    within(confirm).getByRole("button", { name: "그만두기" }),
  ).toHaveFocus();
  await user.click(within(confirm).getByRole("button", { name: "지우기" }));

  expect(deleteCourse).toHaveBeenCalledWith(100, expect.anything());
  expect(await screen.findByRole("status")).toHaveTextContent(
    "지웠습니다: 서예 초급 1반",
  );
});

test("조회 전용 역할에게는 강좌 추가·고치기와 시간표 카드 편집을 막는다", async () => {
  const user = userEvent.setup();
  renderPage("read_only");

  expect(await screen.findByText("서예 초급 1반")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "+ 강좌 추가" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "고치기" }),
  ).not.toBeInTheDocument();

  await user.click(screen.getByText("서예 초급 1반"));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "주간 시간표" }));
  await user.click(screen.getAllByText("서예 초급 1반")[0]);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test("동명이인 강사를 휴대전화 뒷자리로 구분해 보이고 강좌 고치기에서 비워 저장할 수 있다", async () => {
  const user = userEvent.setup();
  vi.mocked(listInstructors).mockResolvedValue({
    items: [
      { id: 30, name: "김강사", phone: "01000009001", memo: null },
      { id: 31, name: "김강사", phone: "01000009002", memo: null },
      { id: 32, name: "이강사", phone: "01000009003", memo: null },
    ],
  });
  vi.mocked(listCourses).mockResolvedValue({
    items: [
      {
        ...SAMPLE_COURSE,
        instructorId: 30,
        instructorName: "김강사",
      },
    ],
  });

  renderPage("admin");
  expect(
    await screen.findByRole("columnheader", { name: "강사" }),
  ).toBeInTheDocument();
  expect(screen.getByText("김강사(9001)")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "고치기" }));
  const drawer = screen.getByRole("dialog", { name: "강좌 고치기" });
  const instructorSelect = within(drawer).getByLabelText("강사");
  expect(instructorSelect).toHaveValue("30");
  expect(
    within(instructorSelect).getByRole("option", { name: "김강사(9002)" }),
  ).toBeInTheDocument();

  await user.selectOptions(instructorSelect, "");
  await user.click(within(drawer).getByRole("button", { name: "저장" }));

  expect(updateCourse).toHaveBeenCalledWith(100, {
    subjectId: 10,
    level: "초급",
    section: "1반",
    capacity: 20,
    instructorId: null,
    schedules: [
      { weekday: 1, start: "10:00", end: "11:00", roomId: 20 },
      { weekday: 3, start: "14:00", end: "15:00", roomId: 20 },
    ],
  });
});
