import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { HostError } from "../../../api/client";
import { setSession, type Session } from "../../../api/session";
import { fetchSetupStatus, updateOrganization } from "../../gate/auth";
import { listCourses } from "../courses";
import {
  createInstructor,
  deleteInstructor,
  listInstructors,
  updateInstructor,
} from "../instructors";
import {
  createPriorityReason,
  deletePriorityReason,
  listPriorityReasons,
  updatePriorityReason,
} from "../priority-reasons";
import { createRoom, deleteRoom, listRooms, updateRoom } from "../rooms";
import {
  createSubject,
  deleteSubject,
  listSubjects,
  updateSubject,
} from "../subjects";
import { listTerms } from "../terms";
import { ReferenceDataPage } from "./ReferenceDataPage";

vi.mock("../../gate/auth/setupApi", () => ({
  fetchSetupStatus: vi.fn(),
  setup: vi.fn(),
  updateOrganization: vi.fn(),
}));

vi.mock("../terms/api", () => ({
  listTerms: vi.fn(),
}));

vi.mock("../courses/api", () => ({
  listCourses: vi.fn(),
}));

vi.mock("../subjects/api", () => ({
  listSubjects: vi.fn(),
  createSubject: vi.fn(),
  updateSubject: vi.fn(),
  deleteSubject: vi.fn(),
}));

vi.mock("../rooms/api", () => ({
  listRooms: vi.fn(),
  createRoom: vi.fn(),
  updateRoom: vi.fn(),
  deleteRoom: vi.fn(),
}));

vi.mock("../instructors/api", () => ({
  listInstructors: vi.fn(),
  createInstructor: vi.fn(),
  updateInstructor: vi.fn(),
  deleteInstructor: vi.fn(),
}));

vi.mock("../priority-reasons/api", () => ({
  listPriorityReasons: vi.fn(),
  createPriorityReason: vi.fn(),
  updatePriorityReason: vi.fn(),
  deletePriorityReason: vi.fn(),
}));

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
      <ReferenceDataPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchSetupStatus).mockResolvedValue({
    needed: false,
    organizationName: "배움 문화센터",
  });
  vi.mocked(updateOrganization).mockResolvedValue({
    organizationName: "해오름 문화센터",
  });
  vi.mocked(listTerms).mockResolvedValue({
    items: [
      {
        id: 10,
        name: "2026년 2학기",
        startsOn: "2026-06-01",
        endsOn: "2026-08-31",
        confirmationRequired: true,
        timeOverlapRule: true,
        sameSubjectRule: true,
        maxApplications: 4,
        courseCount: 1,
      },
    ],
  });
  vi.mocked(listCourses).mockResolvedValue({
    items: [
      {
        id: 100,
        termId: 10,
        subjectId: 1,
        subjectName: "서예",
        level: "초급",
        section: "A반",
        capacity: 15,
        instructorId: 30,
        instructorName: "김강사",
        schedules: [
          {
            weekday: 1,
            start: "10:00",
            end: "11:00",
            room: { id: 10, building: "본관", name: "201호" },
          },
        ],
      },
    ],
  });
  vi.mocked(listSubjects).mockResolvedValue({
    items: [{ id: 1, name: "서예", category: "문화" }],
  });
  vi.mocked(createSubject).mockResolvedValue({ id: 2 });
  vi.mocked(updateSubject).mockResolvedValue({
    id: 1,
    name: "서예",
    category: "문화",
  });
  vi.mocked(deleteSubject).mockResolvedValue(undefined);

  vi.mocked(listRooms).mockResolvedValue({
    items: [
      { id: 10, building: "본관", floor: 2, name: "201호" },
      { id: 11, building: "별관", floor: null, name: "다목적실" },
    ],
  });
  vi.mocked(createRoom).mockResolvedValue({ id: 12 });
  vi.mocked(updateRoom).mockResolvedValue({
    id: 10,
    building: "본관",
    floor: 2,
    name: "201호",
  });
  vi.mocked(deleteRoom).mockResolvedValue(undefined);

  vi.mocked(listInstructors).mockResolvedValue({
    items: [
      { id: 30, name: "김강사", phone: "01000009001", memo: "수채화·서예" },
      { id: 31, name: "김강사", phone: "01000009002", memo: null },
      { id: 32, name: "이강사", phone: "01000009003", memo: "요가" },
    ],
  });
  vi.mocked(createInstructor).mockResolvedValue({ id: 33 });
  vi.mocked(updateInstructor).mockResolvedValue({
    id: 30,
    name: "김강사",
    phone: "01000009001",
    memo: "수채화·서예",
  });
  vi.mocked(deleteInstructor).mockResolvedValue(undefined);

  vi.mocked(listPriorityReasons).mockResolvedValue({
    items: [
      { id: 20, name: "지난 학기 반장", method: "guaranteed", usageCount: 4 },
      { id: 22, name: "신규 우선 대상", method: "guaranteed", usageCount: 0 },
    ],
  });
  vi.mocked(createPriorityReason).mockResolvedValue({ id: 21 });
  vi.mocked(updatePriorityReason).mockResolvedValue({
    id: 20,
    name: "지난 학기 반장",
    method: "guaranteed",
    usageCount: 4,
  });
  vi.mocked(deletePriorityReason).mockResolvedValue(undefined);
});

test("과목 탭에서 검색·최근 학기 강좌 수·모달 등록과 닫기 확인이 동작한다", async () => {
  const user = userEvent.setup();
  renderPage("staff");

  expect(await screen.findByText("서예")).toBeInTheDocument();
  expect(
    await screen.findByRole("columnheader", { name: "2026년 2학기 강좌" }),
  ).toBeInTheDocument();
  expect(screen.getByText("1개 강좌")).toBeInTheDocument();

  const search = screen.getByLabelText("과목 이름 검색");
  await user.type(search, "없는과목");
  expect(
    screen.getByText("검색 조건에 맞는 과목이 없습니다."),
  ).toBeInTheDocument();
  await user.clear(search);

  await user.click(screen.getByRole("button", { name: "+ 과목 추가" }));

  const dialog = screen.getByRole("dialog", { name: "새 과목 등록" });
  await user.type(within(dialog).getByLabelText("이름"), "요가");
  await user.click(within(dialog).getByRole("button", { name: "취소" }));
  expect(
    screen.getByRole("dialog", { name: "저장하지 않은 내용이 있습니다" }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "계속 편집" }));

  await user.click(within(dialog).getByRole("button", { name: "과목 등록" }));
  expect(createSubject).toHaveBeenCalledWith({
    name: "요가",
    category: null,
  });
  expect(await screen.findByRole("status")).toHaveTextContent(
    "등록했습니다: 요가",
  );
});

test("강의실 탭에서 이름·건물·층(-표시)·안내를 보여 주고 모달에서 삭제 확인 뒤 지운다", async () => {
  const user = userEvent.setup();
  renderPage("admin");

  await user.click(screen.getByRole("tab", { name: "강의실" }));
  expect(await screen.findByText("본관")).toBeInTheDocument();
  expect(screen.getByText("별관")).toBeInTheDocument();
  expect(screen.getByText("-")).toBeInTheDocument();
  expect(
    screen.getByText(
      "건물이 하나뿐인 기관은 강좌·시간표 화면에서 건물 이름을 자동으로 감춥니다.",
    ),
  ).toBeInTheDocument();

  const editButtons = screen.getAllByRole("button", { name: "고치기" });
  await user.click(editButtons[0]);

  const dialog = screen.getByRole("dialog", { name: "강의실 고치기" });
  await user.click(within(dialog).getByRole("button", { name: "강의실 삭제" }));

  const confirm = screen.getByRole("dialog", {
    name: "201호 강의실을 삭제할까요?",
  });
  await user.click(within(confirm).getByRole("button", { name: "삭제" }));

  expect(deleteRoom).toHaveBeenCalledWith(10, expect.anything());
  expect(await screen.findByRole("status")).toHaveTextContent(
    "지웠습니다: 201호",
  );
});

test("우선 배정 사유 탭은 쓰인 신청 수·개인정보 안내를 보여 주고 관리자만 추가·고치기가 된다", async () => {
  const user = userEvent.setup();
  const { unmount } = renderPage("staff");

  await user.click(screen.getByRole("tab", { name: "우선 배정 사유" }));
  expect(await screen.findByText("지난 학기 반장")).toBeInTheDocument();
  expect(screen.getByText("4건")).toBeInTheDocument();
  expect(screen.getByText("없음")).toBeInTheDocument();
  expect(screen.getByText("개인정보 보호 및 삭제 안내")).toBeInTheDocument();
  expect(
    screen.getByText("우선 배정 사유는 관리자만 등록하거나 바꿀 수 있습니다."),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "+ 사유 추가" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "고치기" }),
  ).not.toBeInTheDocument();

  unmount();
  renderPage("admin");
  await user.click(screen.getByRole("tab", { name: "우선 배정 사유" }));
  expect(await screen.findByText("지난 학기 반장")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "+ 사유 추가" }));
  const dialog = screen.getByRole("dialog", { name: "새 우선 배정 사유" });
  await user.type(within(dialog).getByLabelText("이름"), "기초생활수급자");
  await user.click(within(dialog).getByRole("button", { name: "사유 등록" }));

  expect(createPriorityReason).toHaveBeenCalledWith({
    name: "기초생활수급자",
    method: "guaranteed",
  });
});

test("강사 탭에서 동명이인을 휴대전화 뒷자리로 구분해 보이고 검색·등록·사용 중 삭제 거부를 처리한다", async () => {
  const user = userEvent.setup();
  vi.mocked(deleteInstructor).mockRejectedValueOnce(
    new HostError(
      409,
      "강좌에서 쓰고 있는 강사는 지울 수 없습니다",
      "INSTRUCTOR_IN_USE",
      "BR-I2",
    ),
  );
  renderPage("staff");

  await user.click(screen.getByRole("tab", { name: "강사" }));
  expect(await screen.findByText("김강사(9001)")).toBeInTheDocument();
  expect(screen.getByText("김강사(9002)")).toBeInTheDocument();
  expect(screen.getByText("이강사")).toBeInTheDocument();
  expect(screen.getByText("010-0000-9001")).toBeInTheDocument();
  expect(screen.getByText("총 3명")).toBeInTheDocument();

  // 휴대전화 뒷자리로 검색
  const search = screen.getByLabelText("강사 이름·휴대전화 검색");
  await user.type(search, "9002");
  expect(screen.getByText("김강사(9002)")).toBeInTheDocument();
  expect(screen.queryByText("이강사")).not.toBeInTheDocument();
  await user.clear(search);

  // 새 강사 등록
  await user.click(screen.getByRole("button", { name: "+ 강사 추가" }));
  const createDialog = screen.getByRole("dialog", { name: "새 강사 등록" });
  await user.type(within(createDialog).getByLabelText("이름"), "박강사");
  await user.type(
    within(createDialog).getByLabelText("휴대전화"),
    "010-0000-9004",
  );
  await user.type(within(createDialog).getByLabelText("메모"), "도예 전문");
  await user.click(
    within(createDialog).getByRole("button", { name: "강사 등록" }),
  );
  expect(createInstructor).toHaveBeenCalledWith({
    name: "박강사",
    phone: "010-0000-9004",
    memo: "도예 전문",
  });
  expect(await screen.findByRole("status")).toHaveTextContent(
    "등록했습니다: 박강사",
  );

  // 강좌에서 쓰는 강사를 지우면 오류 문구가 대화상자에 보인다 (BR-I2)
  const editButtons = screen.getAllByRole("button", { name: "고치기" });
  await user.click(editButtons[0]);
  const editDialog = screen.getByRole("dialog", { name: "강사 고치기" });
  await user.click(
    within(editDialog).getByRole("button", { name: "강사 삭제" }),
  );
  const confirm = screen.getByRole("dialog", {
    name: "김강사 강사를 삭제할까요?",
  });
  await user.click(within(confirm).getByRole("button", { name: "삭제" }));
  expect(
    await within(editDialog).findByText(
      "강좌에서 쓰고 있는 강사는 지울 수 없습니다",
    ),
  ).toBeInTheDocument();
});

test("임시 직원에게는 강사 추가·고치기 버튼을 숨긴다", async () => {
  const user = userEvent.setup();
  renderPage("temp_staff");

  await user.click(screen.getByRole("tab", { name: "강사" }));
  expect(await screen.findByText("이강사")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "+ 강사 추가" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "고치기" }),
  ).not.toBeInTheDocument();
});

test("관리자는 기초 정보 상단에서 기관 이름을 고치고 빈 이름 입력을 막는다 (BR-O1)", async () => {
  const user = userEvent.setup();
  renderPage("admin");

  expect(await screen.findByText("배움 문화센터")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "기관 이름 고치기" }));

  const dialog = screen.getByRole("dialog", { name: "기관 이름 고치기" });
  const input = within(dialog).getByLabelText("기관 이름");
  expect(input).toHaveValue("배움 문화센터");

  await user.clear(input);
  await user.type(input, "   ");
  await user.click(within(dialog).getByRole("button", { name: "저장" }));
  expect(
    within(dialog).getByText("기관 이름을 입력해 주세요"),
  ).toBeInTheDocument();
  expect(updateOrganization).not.toHaveBeenCalled();

  await user.clear(input);
  await user.type(input, "  해오름 문화센터  ");
  await user.click(within(dialog).getByRole("button", { name: "저장" }));

  expect(updateOrganization).toHaveBeenCalledWith({
    organizationName: "해오름 문화센터",
  });
  expect(await screen.findByRole("status")).toHaveTextContent(
    "기관 이름을 저장했습니다: 해오름 문화센터",
  );
  expect(screen.getByText("해오름 문화센터")).toBeInTheDocument();
});

test("기관 이름이 비어 있으면 관리자에게 기관 이름 넣기 버튼이 보이고 직원에게는 숨긴다", async () => {
  vi.mocked(fetchSetupStatus).mockResolvedValue({
    needed: false,
    organizationName: null,
  });
  const { unmount } = renderPage("admin");

  expect(
    await screen.findByRole("button", { name: "기관 이름 넣기" }),
  ).toBeInTheDocument();

  unmount();
  renderPage("staff");
  expect(await screen.findByText("서예")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /기관 이름/ }),
  ).not.toBeInTheDocument();
});
