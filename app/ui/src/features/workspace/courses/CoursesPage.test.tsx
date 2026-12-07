import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { RoomResponse } from "../../../api/generated/RoomResponse";
import type { SubjectResponse } from "../../../api/generated/SubjectResponse";
import type { TermResponse } from "../../../api/generated/TermResponse";
import { setSession, type Session } from "../../../api/session";
import { listInstructors } from "../instructors";
import { listRooms } from "../rooms";
import { listSubjects } from "../subjects";
import { createTerm, deleteTerm, listTerms, updateTerm } from "../terms";
import {
  createCourse,
  createTermSetup,
  deleteCourse,
  listCourses,
  updateCourse,
} from "./api";
import { CoursesPage } from "./CoursesPage";

vi.mock("./api", () => ({
  listCourses: vi.fn(),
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
  maxApplications: null,
  courseCount: 0,
};

const SAMPLE_SUBJECT: SubjectResponse = {
  id: 10,
  name: "서예",
  category: "문화",
};

const SAMPLE_ROOM: RoomResponse = {
  id: 20,
  building: "본관",
  floor: 2,
  name: "201호",
};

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
  vi.mocked(listSubjects).mockResolvedValue({ items: [SAMPLE_SUBJECT] });
  vi.mocked(listRooms).mockResolvedValue({ items: [SAMPLE_ROOM] });
  vi.mocked(listInstructors).mockResolvedValue({ items: [] });
  vi.mocked(createCourse).mockResolvedValue({ id: 101 });
  vi.mocked(updateCourse).mockResolvedValue(SAMPLE_COURSE);
  vi.mocked(deleteCourse).mockResolvedValue(undefined);
  vi.mocked(createTermSetup).mockResolvedValue({ termId: 2, courseCount: 1 });
  vi.mocked(createTerm).mockResolvedValue({ id: 2 });
  vi.mocked(updateTerm).mockResolvedValue(SAMPLE_TERM);
  vi.mocked(deleteTerm).mockResolvedValue(undefined);
});

test("여러 시간대 강좌를 줄바꿈해 보여 주고 강좌 등록 서랍과 닫기 확인이 동작한다", async () => {
  const user = userEvent.setup();
  renderPage("admin");

  expect(await screen.findByText("월 10:00~11:00")).toBeInTheDocument();
  expect(screen.getByText("수 14:00~15:00")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "강좌 등록" }));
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

test("학기 고치기 모달과 강좌 지우기 확인 대화상자가 동작한다", async () => {
  const user = userEvent.setup();
  renderPage("admin");

  expect(await screen.findByText("서예")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "학기 고치기" }));
  const termDialog = screen.getByRole("dialog", { name: "학기 고치기" });
  expect(within(termDialog).getByLabelText("학기 이름")).toHaveFocus();
  await user.click(within(termDialog).getByRole("button", { name: "취소" }));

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

test("조회 전용 역할에게는 학기·강좌 편집 버튼을 모두 숨긴다", async () => {
  const user = userEvent.setup();
  renderPage("read_only");

  expect(await screen.findByText("서예")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "학기 고치기" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "새 학기 준비" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "강좌 등록" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "고치기" }),
  ).not.toBeInTheDocument();

  await user.click(screen.getByText("서예"));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test("새 학기 준비에서 최근 학기 설정과 강좌를 가져오고 학기 고치기도 동작한다", async () => {
  const user = userEvent.setup();
  const nextTerm: TermResponse = {
    id: 2,
    name: "2027년 1학기",
    startsOn: "2027-03-02",
    endsOn: "2027-06-30",
    confirmationRequired: true,
    timeOverlapRule: false,
    sameSubjectRule: true,
    maxApplications: 3,
    courseCount: 0,
  };
  const recentTerm: TermResponse = {
    ...SAMPLE_TERM,
    confirmationRequired: true,
    timeOverlapRule: false,
    maxApplications: 3,
  };
  vi.mocked(listTerms)
    .mockResolvedValueOnce({ items: [recentTerm] })
    .mockResolvedValue({ items: [nextTerm, recentTerm] });
  renderPage("admin");

  expect(await screen.findByText("확정 받기")).toBeInTheDocument();
  expect(screen.getByText("최대 3개")).toBeInTheDocument();

  // 새 학기 준비 창을 열면 최근 학기의 확정 받기와 신청 규칙이 미리 채워져 있다
  await user.click(screen.getByRole("button", { name: "새 학기 준비" }));
  const setupDialog = screen.getByRole("dialog", { name: "새 학기 준비" });
  const newCheckbox = within(setupDialog).getByRole("checkbox", {
    name: "선발 마감 뒤 당첨자에게 확정 받기",
  });
  expect(newCheckbox).toBeChecked();
  expect(
    within(setupDialog).getByRole("checkbox", {
      name: "수업 시간이 겹치는 강좌는 함께 신청하지 못하게 막기",
    }),
  ).not.toBeChecked();
  expect(within(setupDialog).getByLabelText("회원당 최대 신청 수")).toHaveValue(
    3,
  );
  await user.type(
    within(setupDialog).getByLabelText("학기 이름"),
    "2027년 1학기",
  );
  await user.type(within(setupDialog).getByLabelText("시작일"), "20270302");
  await user.type(within(setupDialog).getByLabelText("종료일"), "20270630");
  await user.click(
    within(setupDialog).getByRole("button", { name: "다음: 강좌 가져오기 >" }),
  );

  // 2단계: 지난 학기 강좌가 체크된 채 나온다
  expect(
    await within(setupDialog).findByRole("checkbox", { name: "서예 초급 1반" }),
  ).toBeChecked();
  await user.click(
    within(setupDialog).getByRole("button", { name: "다음: 확인하기 >" }),
  );

  // 3단계: 확인 뒤 저장
  await user.click(
    within(setupDialog).getByRole("button", { name: "새 학기 만들기" }),
  );

  expect(createTermSetup).toHaveBeenCalledWith({
    name: "2027년 1학기",
    startsOn: "2027-03-02",
    endsOn: "2027-06-30",
    confirmationRequired: true,
    timeOverlapRule: false,
    sameSubjectRule: true,
    maxApplications: 3,
    fromTermId: recentTerm.id,
    courseIds: [SAMPLE_COURSE.id],
  });
  expect(await screen.findByRole("status")).toHaveTextContent(
    "준비했습니다: 2027년 1학기 (강좌 1개 가져옴)",
  );
  expect(screen.getByLabelText("학기")).toHaveValue("2");

  // 학기 고치기에서 확정 받기를 끄고 최대 신청 개수를 비워 제한 없음(null)으로 저장한다
  await user.click(screen.getByRole("button", { name: "학기 고치기" }));
  const editDialog = screen.getByRole("dialog", { name: "학기 고치기" });
  const editCheckbox = within(editDialog).getByRole("checkbox", {
    name: "선발 마감 뒤 당첨자에게 확정 받기",
  });
  expect(editCheckbox).toBeChecked();
  await user.click(editCheckbox);
  await user.clear(within(editDialog).getByLabelText("회원당 최대 신청 수"));
  await user.click(
    within(editDialog).getByRole("button", { name: "학기 저장" }),
  );

  expect(updateTerm).toHaveBeenCalledWith(2, {
    name: "2027년 1학기",
    startsOn: "2027-03-02",
    endsOn: "2027-06-30",
    confirmationRequired: false,
    timeOverlapRule: false,
    sameSubjectRule: true,
    maxApplications: null,
  });
});

test("강사 열은 지정된 강좌가 있을 때 동명이인을 휴대전화 뒷자리로 구분해 보이고 강좌 서랍에서 고르거나 비울 수 있다", async () => {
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

  // 강좌 고치기 서랍에서 동명이인 강사가 휴대전화 뒷자리로 구분되고, "강사 없음"으로 비워 저장할 수 있다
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
