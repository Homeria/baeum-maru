import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { HostError } from "../../../api/client";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { CourseStatusResponse } from "../../../api/generated/CourseStatusResponse";
import type { RoomResponse } from "../../../api/generated/RoomResponse";
import type { SubjectResponse } from "../../../api/generated/SubjectResponse";
import type { TermResponse } from "../../../api/generated/TermResponse";
import { setSession, type Session } from "../../../api/session";
import { ToastProvider } from "../../../components/overlay/ToastProvider";
import { listInstructors } from "../instructors";
import { listRooms } from "../rooms";
import { listSubjects } from "../subjects";
import { listTerms } from "../terms";
import {
  createCourse,
  createCoursesBatch,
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
  createCoursesBatch: vi.fn(),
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
  number: null,
  subjectId: 10,
  subjectName: "서예",
  level: "초급",
  section: "1반",
  takesApplications: true,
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
      <ToastProvider>
        <CoursesPage />
      </ToastProvider>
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
  vi.mocked(createCoursesBatch).mockResolvedValue({ ids: [101] });
  vi.mocked(updateCourse).mockResolvedValue(SAMPLE_COURSE);
  vi.mocked(deleteCourse).mockResolvedValue(undefined);
});

test("강좌 추가 대화상자에서 요일 묶음·강의실 시간 확인·닫기 확인이 동작한다", async () => {
  const user = userEvent.setup();
  renderPage("admin");

  expect(await screen.findByText("서예 초급 1반")).toBeInTheDocument();
  expect(screen.getByText("월 10:00~11:00")).toBeInTheDocument();
  expect(screen.getByText("수 14:00~15:00")).toBeInTheDocument();
  expect(screen.getByText("24 / 20명")).toBeInTheDocument();
  expect(screen.getByText("총 1개 강좌 · 신청 24건")).toBeInTheDocument();
  expect(screen.getByText(/회원당 최대 4개 신청/)).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "+ 강좌 추가" }));
  const dialog = screen.getByRole("dialog", { name: "새 강좌 추가" });

  expect(
    within(dialog).getByText("과목을 고르면 강좌 이름이 미리 보입니다"),
  ).toBeInTheDocument();
  await user.selectOptions(within(dialog).getByLabelText("과목"), "10");
  await user.type(within(dialog).getByLabelText("수준"), "초급");
  await user.type(within(dialog).getByLabelText("반"), "1반");
  expect(within(dialog).getByText("서예 초급 1반")).toBeInTheDocument();
  await user.clear(within(dialog).getByLabelText("수준"));
  await user.clear(within(dialog).getByLabelText("반"));
  await user.type(within(dialog).getByLabelText("정원"), "15");
  await user.click(within(dialog).getByLabelText("1번째 수요일"));
  await user.type(within(dialog).getByLabelText("1번째 시작 시각"), "10:00");
  await user.type(within(dialog).getByLabelText("1번째 종료 시각"), "11:00");
  await user.selectOptions(within(dialog).getByLabelText("1번째 강의실"), "20");

  // 기존 강좌(서예 초급 1반 월 10:00~11:00 201호)와 겹침을 바로 알린다
  expect(
    within(dialog).getByText(
      /강의실 시간 확인: 201호에 겹치는 강좌가 있습니다/,
    ),
  ).toBeInTheDocument();

  // 체육관으로 바꾸면 겹침 없음으로 바뀐다
  await user.selectOptions(within(dialog).getByLabelText("1번째 강의실"), "21");
  expect(
    within(dialog).getByText(
      "강의실 시간 확인: 체육관에 겹치는 다른 강좌가 없습니다.",
    ),
  ).toBeInTheDocument();

  await user.click(within(dialog).getByRole("button", { name: "취소" }));
  expect(
    screen.getByRole("dialog", { name: "저장하지 않은 내용이 있습니다" }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "계속 편집" }));

  await user.click(within(dialog).getByRole("button", { name: "강좌 추가" }));
  expect(createCoursesBatch).toHaveBeenCalledWith(1, {
    items: [
      {
        number: null,
        subjectId: 10,
        level: "",
        section: "",
        takesApplications: true,
        capacity: 15,
        instructorId: null,
        schedules: [
          { weekday: 1, start: "10:00", end: "11:00", roomId: 21 },
          { weekday: 3, start: "10:00", end: "11:00", roomId: 21 },
        ],
      },
    ],
  });
  expect(createCourse).not.toHaveBeenCalled();
  expect(await screen.findByRole("status")).toHaveTextContent(
    "강좌 추가 서예 · 월·수 10:00~11:00 · 정원 15명",
  );
});

test("목록 필터와 주간 시간표 전환 및 카드 클릭 고치기가 동작한다", async () => {
  const user = userEvent.setup();
  const secondCourse: CourseResponse = {
    id: 101,
    termId: 1,
    number: null,
    subjectId: 11,
    subjectName: "요가",
    level: null,
    section: null,
    takesApplications: true,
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

  await user.click(screen.getByLabelText("강사 미지정만"));
  expect(screen.getByText("서예 초급 1반")).toBeInTheDocument();
  expect(screen.queryByText("요가")).not.toBeInTheDocument();

  await user.click(screen.getByLabelText("강사 미지정만"));
  await user.selectOptions(screen.getByLabelText("강의실 필터"), "21");
  expect(screen.getByText("요가")).toBeInTheDocument();
  expect(screen.queryByText("서예 초급 1반")).not.toBeInTheDocument();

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

  await user.click(within(timetable).getByRole("button", { name: /요가/ }));
  expect(
    screen.getByRole("dialog", { name: "강좌 고치기" }),
  ).toBeInTheDocument();
});

test("강좌 삭제 확인 대화상자가 동작한다", async () => {
  const user = userEvent.setup();
  renderPage("admin");

  expect(await screen.findByText("서예 초급 1반")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "고치기" }));
  const dialog = screen.getByRole("dialog", { name: "강좌 고치기" });
  await user.click(within(dialog).getByRole("button", { name: "강좌 삭제" }));

  const confirm = screen.getByRole("dialog", {
    name: "서예 초급 1반 강좌를 삭제할까요?",
  });
  expect(within(confirm).getByRole("button", { name: "취소" })).toHaveFocus();
  await user.click(within(confirm).getByRole("button", { name: "강좌 삭제" }));

  expect(deleteCourse).toHaveBeenCalledWith(100, expect.anything());
  expect(await screen.findByRole("status")).toHaveTextContent(
    "강좌 삭제 서예 초급 1반",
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
  const dialog = screen.getByRole("dialog", { name: "강좌 고치기" });
  const instructorSelect = within(dialog).getByLabelText("강사");
  expect(instructorSelect).toHaveValue("30");
  expect(
    within(instructorSelect).getByRole("option", { name: "김강사(9002)" }),
  ).toBeInTheDocument();

  await user.selectOptions(instructorSelect, "");
  await user.click(within(dialog).getByRole("button", { name: "강좌 저장" }));

  expect(updateCourse).toHaveBeenCalledWith(100, {
    number: null,
    subjectId: 10,
    level: "초급",
    section: "1반",
    takesApplications: true,
    capacity: 20,
    instructorId: null,
    schedules: [
      { weekday: 1, start: "10:00", end: "11:00", roomId: 20 },
      { weekday: 3, start: "14:00", end: "15:00", roomId: 20 },
    ],
  });
  expect(await screen.findByRole("status")).toHaveTextContent(
    "강좌 수정 서예 초급 1반 · 강사 김강사(9001) → 없음",
  );
});

test("자유 수강 강좌는 신청 받음을 끄면 정원 칸을 숨기고 목록과 시간표에 제한 없음으로 보인다", async () => {
  const user = userEvent.setup();
  const openCourse: CourseResponse = {
    ...SAMPLE_COURSE,
    id: 105,
    number: 203,
    subjectName: "탁구",
    level: null,
    section: null,
    takesApplications: false,
    capacity: null,
    schedules: [
      {
        weekday: 2,
        start: "15:00",
        end: "17:00",
        room: { id: 21, building: "본관", name: "체육관" },
      },
    ],
  };
  vi.mocked(listCourses).mockResolvedValue({
    items: [SAMPLE_COURSE, openCourse],
  });
  vi.mocked(updateCourse).mockRejectedValueOnce(
    new HostError(
      409,
      "신청 기록이 있는 강좌는 자유 수강 강좌로 바꿀 수 없습니다",
      "COURSE_IN_USE",
      "BR-T9",
    ),
  );

  renderPage("admin");
  expect(await screen.findByText("탁구")).toBeInTheDocument();

  // 목록 표에 자유 수강 강좌 정원이 '제한 없음'으로 나온다
  const table = screen.getByRole("table", { name: "강좌 목록" });
  const rows = within(table).getAllByRole("row").slice(1);
  expect(rows[1]).toHaveTextContent("탁구");
  expect(rows[1]).toHaveTextContent("제한 없음");

  // 주간 시간표에도 '제한 없음'으로 나온다
  await user.click(screen.getByRole("button", { name: "주간 시간표" }));
  const timetable = screen.getByRole("table", { name: "주간 시간표" });
  expect(within(timetable).getByText("제한 없음")).toBeInTheDocument();

  // 자유 수강 강좌 고치기를 열면 신청 받음이 꺼져 있고 정원 칸이 없다
  await user.click(within(timetable).getByRole("button", { name: /탁구/ }));
  const openEditDialog = screen.getByRole("dialog", { name: "강좌 고치기" });
  expect(within(openEditDialog).getByLabelText("신청 받음")).not.toBeChecked();
  expect(
    within(openEditDialog).queryByLabelText("정원"),
  ).not.toBeInTheDocument();
  await user.click(
    within(openEditDialog).getByRole("button", { name: "취소" }),
  );

  // 새 강좌 추가에서 신청 받음을 끄면 정원만 "제한 없음"으로 잠기고 수준·강사는 계속 입력할 수 있다
  await user.click(screen.getByRole("button", { name: "+ 강좌 추가" }));
  const createDialog = screen.getByRole("dialog", { name: "새 강좌 추가" });
  await user.selectOptions(within(createDialog).getByLabelText("과목"), "10");
  await user.click(within(createDialog).getByLabelText("신청 받음"));
  const lockedCapacity = within(createDialog).getByLabelText("정원");
  expect(lockedCapacity).toBeDisabled();
  expect(lockedCapacity).toHaveValue("제한 없음");
  expect(within(createDialog).getByLabelText("수준")).toBeEnabled();
  expect(within(createDialog).getByLabelText("강사")).toBeEnabled();
  await user.type(
    within(createDialog).getByLabelText("1번째 시작 시각"),
    "15:00",
  );
  await user.type(
    within(createDialog).getByLabelText("1번째 종료 시각"),
    "17:00",
  );
  await user.click(
    within(createDialog).getByRole("button", { name: "강좌 추가" }),
  );
  expect(createCoursesBatch).toHaveBeenCalledWith(1, {
    items: [
      expect.objectContaining({
        takesApplications: false,
        capacity: null,
      }),
    ],
  });

  // 신청 기록이 있는 강좌를 자유 수강으로 바꾸려 하면 409 COURSE_IN_USE 안내를 보여 준다
  await user.click(screen.getByRole("button", { name: "목록 보기" }));
  const listRows = within(screen.getByRole("table", { name: "강좌 목록" }))
    .getAllByRole("row")
    .slice(1);
  await user.click(within(listRows[0]).getByRole("button", { name: "고치기" }));
  const editDialog = screen.getByRole("dialog", { name: "강좌 고치기" });
  await user.click(within(editDialog).getByLabelText("신청 받음"));
  await user.click(
    within(editDialog).getByRole("button", { name: "강좌 저장" }),
  );
  expect(
    await within(editDialog).findByText(
      "신청 기록이 있는 강좌는 자유 수강 강좌로 바꿀 수 없습니다",
    ),
  ).toBeInTheDocument();
});

test("강좌 번호를 목록 맨 앞에 서버 순서대로 보여 주고 고칠 때 유지하거나 비울 수 있다", async () => {
  const user = userEvent.setup();
  const numberedCourse: CourseResponse = {
    ...SAMPLE_COURSE,
    id: 102,
    number: 101,
    subjectId: 10,
    subjectName: "요가",
    level: null,
    section: null,
  };
  const unnumberedCourse: CourseResponse = {
    ...SAMPLE_COURSE,
    id: 103,
    number: null,
    subjectId: 10,
    subjectName: "가야금",
    level: null,
    section: null,
  };
  // 서버가 보낸 순서(번호 있는 강좌 먼저, 번호 없는 가나다순 강좌 뒤)를 그대로 유지한다
  vi.mocked(listCourses).mockResolvedValue({
    items: [numberedCourse, unnumberedCourse],
  });
  vi.mocked(updateCourse).mockResolvedValue(numberedCourse);

  renderPage("admin");
  expect(await screen.findByText("요가")).toBeInTheDocument();

  const table = screen.getByRole("table", { name: "강좌 목록" });
  const headers = within(table).getAllByRole("columnheader");
  expect(headers[0]).toHaveTextContent("번호");
  const rows = within(table).getAllByRole("row").slice(1);
  expect(rows[0]).toHaveTextContent("101");
  expect(rows[0]).toHaveTextContent("요가");
  expect(rows[1]).toHaveTextContent("가야금");

  // 번호를 건드리지 않고 저장해도 기존 번호가 그대로 간다
  await user.click(within(rows[0]).getByRole("button", { name: "고치기" }));
  const editDialog = screen.getByRole("dialog", { name: "강좌 고치기" });
  const numberInput = within(editDialog).getByLabelText("강좌 번호");
  expect(numberInput).toHaveValue(101);
  await user.click(
    within(editDialog).getByRole("button", { name: "강좌 저장" }),
  );

  expect(updateCourse).toHaveBeenCalledWith(
    102,
    expect.objectContaining({ number: 101 }),
  );

  // 번호를 비우고 저장하면 null로 보낸다
  await user.click(within(rows[0]).getByRole("button", { name: "고치기" }));
  const secondEditDialog = screen.getByRole("dialog", { name: "강좌 고치기" });
  await user.clear(within(secondEditDialog).getByLabelText("강좌 번호"));
  await user.click(
    within(secondEditDialog).getByRole("button", { name: "강좌 저장" }),
  );

  expect(updateCourse).toHaveBeenCalledWith(
    102,
    expect.objectContaining({ number: null }),
  );
});

test("강좌 번호 범위 밖과 중복 오류를 번호 칸 아래에 보여 주고 커서를 옮긴다", async () => {
  const user = userEvent.setup();
  vi.mocked(createCoursesBatch)
    .mockRejectedValueOnce(
      new HostError(422, "입력을 확인해 주세요", "INVALID_INPUT", null, [
        {
          field: "items[0].number",
          message: "강좌 번호는 1부터 9999까지입니다",
        },
      ]),
    )
    .mockRejectedValueOnce(
      new HostError(
        409,
        "이 학기에 같은 강좌 번호가 있습니다. 다른 번호를 넣어 주세요",
        "DUPLICATE_COURSE_NUMBER",
        "BR-T8",
        [
          {
            field: "items[0].number",
            message:
              "이 학기에 같은 강좌 번호가 있습니다. 다른 번호를 넣어 주세요",
          },
        ],
      ),
    );

  renderPage("admin");
  expect(await screen.findByText("서예 초급 1반")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "+ 강좌 추가" }));
  const dialog = screen.getByRole("dialog", { name: "새 강좌 추가" });

  await user.selectOptions(within(dialog).getByLabelText("과목"), "10");
  const numberInput = within(dialog).getByLabelText("강좌 번호");
  await user.type(numberInput, "10000");
  await user.type(within(dialog).getByLabelText("정원"), "15");
  await user.type(within(dialog).getByLabelText("1번째 시작 시각"), "10:00");
  await user.type(within(dialog).getByLabelText("1번째 종료 시각"), "11:00");

  await user.click(within(dialog).getByRole("button", { name: "강좌 추가" }));
  expect(
    await within(dialog).findByText("강좌 번호는 1부터 9999까지입니다"),
  ).toBeInTheDocument();
  expect(numberInput).toHaveFocus();

  await user.clear(numberInput);
  await user.type(numberInput, "101");
  await user.click(within(dialog).getByRole("button", { name: "강좌 추가" }));
  expect(
    await within(dialog).findByText(
      "이 학기에 같은 강좌 번호가 있습니다. 다른 번호를 넣어 주세요",
    ),
  ).toBeInTheDocument();
  expect(numberInput).toHaveFocus();
  expect(createCoursesBatch).toHaveBeenLastCalledWith(1, {
    items: [expect.objectContaining({ number: 101 })],
  });
});

test("같은 과목의 여러 강좌를 이어받아 추가하고 줄 간 강의실 겹침 경고를 보여 주되 저장은 막지 않는다", async () => {
  const user = userEvent.setup();
  vi.mocked(listInstructors).mockResolvedValue({
    items: [{ id: 30, name: "박서예", phone: "01000009001", memo: null }],
  });
  vi.mocked(createCoursesBatch).mockResolvedValue({ ids: [201, 202] });

  renderPage("admin");
  expect(await screen.findByText("서예 초급 1반")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "+ 강좌 추가" }));
  const dialog = screen.getByRole("dialog", { name: "새 강좌 추가" });

  await user.selectOptions(within(dialog).getByLabelText("과목"), "10");
  const firstCard = within(dialog).getByRole("region", { name: "1번째 강좌" });
  await user.type(within(firstCard).getByLabelText("강좌 번호"), "101");
  await user.type(within(firstCard).getByLabelText("수준"), "초급");
  await user.type(within(firstCard).getByLabelText("반"), "A반");
  await user.type(within(firstCard).getByLabelText("정원"), "20");
  await user.selectOptions(within(firstCard).getByLabelText("강사"), "30");
  await user.type(within(firstCard).getByLabelText("1번째 시작 시각"), "13:00");
  await user.type(within(firstCard).getByLabelText("1번째 종료 시각"), "14:00");
  await user.selectOptions(
    within(firstCard).getByLabelText("1번째 강의실"),
    "21",
  );

  await user.click(
    within(dialog).getByRole("button", {
      name: "+ 같은 과목 강좌 추가 (직전 설정 복사 · 번호 +1)",
    }),
  );

  const secondCard = within(dialog).getByRole("region", {
    name: "2번째 강좌",
  });
  expect(within(secondCard).getByLabelText("강좌 번호")).toHaveValue(102);
  expect(within(secondCard).getByLabelText("수준")).toHaveValue("초급");
  expect(within(secondCard).getByLabelText("반")).toHaveValue("");
  expect(within(secondCard).getByLabelText("정원")).toHaveValue(20);
  expect(within(secondCard).getByLabelText("강사")).toHaveValue("30");

  // 1번째 줄과 같은 강의실·시간이면 경고만 띄우고 저장은 막지 않는다
  expect(
    within(secondCard).getByText(
      /강의실 시간 확인: 체육관에 겹치는 강좌가 있습니다 \(1번째 강좌\(서예 초급 A반\)/,
    ),
  ).toBeInTheDocument();

  await user.type(within(secondCard).getByLabelText("반"), "B반");
  await user.click(within(secondCard).getByLabelText("신청 받음"));
  expect(within(secondCard).getByLabelText("정원")).toBeDisabled();
  expect(within(secondCard).getByLabelText("정원")).toHaveValue("제한 없음");
  expect(within(secondCard).getByLabelText("수준")).toBeEnabled();
  expect(within(secondCard).getByLabelText("강사")).toBeEnabled();

  await user.click(
    within(dialog).getByRole("button", { name: "강좌 2개 한꺼번에 추가" }),
  );

  expect(createCoursesBatch).toHaveBeenCalledWith(1, {
    items: [
      {
        number: 101,
        subjectId: 10,
        level: "초급",
        section: "A반",
        takesApplications: true,
        capacity: 20,
        instructorId: 30,
        schedules: [{ weekday: 1, start: "13:00", end: "14:00", roomId: 21 }],
      },
      {
        number: 102,
        subjectId: 10,
        level: "초급",
        section: "B반",
        takesApplications: false,
        capacity: null,
        instructorId: 30,
        schedules: [{ weekday: 1, start: "13:00", end: "14:00", roomId: 21 }],
      },
    ],
  });
  expect(await screen.findByRole("status")).toHaveTextContent(
    "강좌 추가 서예 · 2개",
  );
});

test("배치 저장 409 겹침 오류를 해당 줄 칸에 붙이고 요약 바와 커서 이동이 동작한다", async () => {
  const user = userEvent.setup();
  vi.mocked(createCoursesBatch).mockRejectedValueOnce(
    new HostError(409, "같은 강좌가 있습니다", "DUPLICATE_COURSE", "BR-T3", [
      {
        field: "items[1].section",
        message: "1번째 강좌와 과목·수준·반이 같습니다",
      },
    ]),
  );

  renderPage("admin");
  expect(await screen.findByText("서예 초급 1반")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "+ 강좌 추가" }));
  const dialog = screen.getByRole("dialog", { name: "새 강좌 추가" });

  await user.selectOptions(within(dialog).getByLabelText("과목"), "10");
  const firstCard = within(dialog).getByRole("region", { name: "1번째 강좌" });
  await user.type(within(firstCard).getByLabelText("반"), "A반");
  await user.type(within(firstCard).getByLabelText("정원"), "20");
  await user.type(within(firstCard).getByLabelText("1번째 시작 시각"), "13:00");
  await user.type(within(firstCard).getByLabelText("1번째 종료 시각"), "14:00");

  await user.click(
    within(dialog).getByRole("button", {
      name: "+ 같은 과목 강좌 추가 (직전 설정 복사 · 번호 +1)",
    }),
  );
  const secondCard = within(dialog).getByRole("region", {
    name: "2번째 강좌",
  });
  const secondSection = within(secondCard).getByLabelText("반");
  await user.type(secondSection, "A반");

  await user.click(
    within(dialog).getByRole("button", { name: "강좌 2개 한꺼번에 추가" }),
  );

  expect(
    await within(secondCard).findByText("1번째 강좌와 과목·수준·반이 같습니다"),
  ).toBeInTheDocument();
  expect(
    within(dialog).getByText("2번째 강좌에 확인이 필요한 항목이 있습니다."),
  ).toBeInTheDocument();
  expect(secondSection).toHaveFocus();
});

test("수업 시간에서 숫자 4자리 간편 입력과 끝 시각 빠른 채우기 버튼이 동작한다", async () => {
  const user = userEvent.setup();
  vi.mocked(createCoursesBatch).mockResolvedValue({ ids: [205] });

  renderPage("admin");
  expect(await screen.findByText("서예 초급 1반")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "+ 강좌 추가" }));
  const dialog = screen.getByRole("dialog", { name: "새 강좌 추가" });

  await user.selectOptions(within(dialog).getByLabelText("과목"), "10");
  await user.type(within(dialog).getByLabelText("정원"), "15");

  const startInput = within(dialog).getByLabelText("1번째 시작 시각");
  const endInput = within(dialog).getByLabelText("1번째 종료 시각");

  // 시작 시각이 비어 있을 때는 빠른 채우기 버튼이 비활성이다
  expect(within(dialog).getByRole("button", { name: "+50분" })).toBeDisabled();
  expect(
    within(dialog).getByRole("button", { name: "+1시간 50분" }),
  ).toBeDisabled();

  // 숫자만 입력하고 포커스를 옮기면 HH:MM으로 보정되고 버튼에 계산된 끝 시각이 뜬다
  await user.type(startInput, "1330");
  await user.tab();
  expect(startInput).toHaveValue("13:30");

  const quickButton = within(dialog).getByRole("button", {
    name: "+1시간 30분 (15:00)",
  });
  expect(quickButton).toBeEnabled();
  await user.click(quickButton);
  expect(endInput).toHaveValue("15:00");

  await user.click(within(dialog).getByRole("button", { name: "강좌 추가" }));
  expect(createCoursesBatch).toHaveBeenCalledWith(1, {
    items: [
      expect.objectContaining({
        schedules: [{ weekday: 1, start: "13:30", end: "15:00", roomId: null }],
      }),
    ],
  });
});
