import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { HostError } from "../../../api/client";
import { setSession, type Session } from "../../../api/session";
import { fetchSetupStatus, updateOrganization } from "../../gate/auth";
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
import { ReferenceDataPage } from "./ReferenceDataPage";

vi.mock("../../gate/auth/setupApi", () => ({
  fetchSetupStatus: vi.fn(),
  setup: vi.fn(),
  updateOrganization: vi.fn(),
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
      { id: 11, building: "별관", floor: 1, name: "101호" },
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
      { id: 20, name: "지난 학기 반장", method: "guaranteed", usageCount: 0 },
    ],
  });
  vi.mocked(createPriorityReason).mockResolvedValue({ id: 21 });
  vi.mocked(updatePriorityReason).mockResolvedValue({
    id: 20,
    name: "지난 학기 반장",
    method: "guaranteed",
    usageCount: 0,
  });
  vi.mocked(deletePriorityReason).mockResolvedValue(undefined);
});

test("과목 탭에서 과목 등록 서랍과 닫기 확인, 등록 알림이 동작한다", async () => {
  const user = userEvent.setup();
  renderPage("staff");

  expect(await screen.findByText("서예")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "과목 등록" }));

  const drawer = screen.getByRole("dialog", { name: "새 과목 등록" });
  await user.type(within(drawer).getByLabelText("이름"), "요가");
  await user.click(within(drawer).getByRole("button", { name: "그만두기" }));
  expect(
    screen.getByRole("dialog", { name: "저장하지 않은 내용이 있습니다" }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "계속 편집" }));

  await user.click(within(drawer).getByRole("button", { name: "등록" }));
  expect(createSubject).toHaveBeenCalledWith({
    name: "요가",
    category: null,
  });
  expect(await screen.findByRole("status")).toHaveTextContent(
    "등록했습니다: 요가",
  );
});

test("강의실 탭에서 여러 건물 열을 보여 주고 서랍에서 삭제 확인 뒤 지운다", async () => {
  const user = userEvent.setup();
  renderPage("admin");

  await user.click(screen.getByRole("tab", { name: "강의실" }));
  expect(await screen.findByText("본관")).toBeInTheDocument();
  expect(screen.getByText("별관")).toBeInTheDocument();

  const editButtons = screen.getAllByRole("button", { name: "고치기" });
  await user.click(editButtons[0]);

  const drawer = screen.getByRole("dialog", { name: "강의실 고치기" });
  await user.click(within(drawer).getByRole("button", { name: "지우기" }));

  const confirm = screen.getByRole("dialog", {
    name: "201호 강의실을 지울까요?",
  });
  await user.click(within(confirm).getByRole("button", { name: "지우기" }));

  expect(deleteRoom).toHaveBeenCalledWith(10, expect.anything());
  expect(await screen.findByRole("status")).toHaveTextContent(
    "지웠습니다: 201호",
  );
});

test("우선 배정 사유 탭은 일반 직원에게는 안내만 띄우고 관리자만 등록·고치기가 된다", async () => {
  const user = userEvent.setup();
  const { unmount } = renderPage("staff");

  await user.click(screen.getByRole("tab", { name: "우선 배정 사유" }));
  expect(await screen.findByText("지난 학기 반장")).toBeInTheDocument();
  expect(
    screen.getByText("우선 배정 사유는 관리자만 등록하거나 바꿀 수 있습니다."),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "사유 등록" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "고치기" }),
  ).not.toBeInTheDocument();

  unmount();
  renderPage("admin");
  await user.click(screen.getByRole("tab", { name: "우선 배정 사유" }));
  expect(await screen.findByText("지난 학기 반장")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "사유 등록" }));
  const drawer = screen.getByRole("dialog", { name: "새 우선 배정 사유" });
  await user.type(within(drawer).getByLabelText("이름"), "기초생활수급자");
  await user.click(within(drawer).getByRole("button", { name: "등록" }));

  expect(createPriorityReason).toHaveBeenCalledWith({
    name: "기초생활수급자",
    method: "guaranteed",
  });
});

test("강사 탭에서 동명이인을 휴대전화 뒷자리로 구분해 보이고 등록·사용 중 삭제 거부를 처리한다", async () => {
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
  expect(screen.getByText("수채화·서예")).toBeInTheDocument();

  // 새 강사 등록
  await user.click(screen.getByRole("button", { name: "강사 등록" }));
  const createDrawer = screen.getByRole("dialog", { name: "새 강사 등록" });
  await user.type(within(createDrawer).getByLabelText("이름"), "박강사");
  await user.type(
    within(createDrawer).getByLabelText("휴대전화"),
    "010-0000-9004",
  );
  await user.type(within(createDrawer).getByLabelText("메모"), "도예 전문");
  await user.click(within(createDrawer).getByRole("button", { name: "등록" }));
  expect(createInstructor).toHaveBeenCalledWith({
    name: "박강사",
    phone: "010-0000-9004",
    memo: "도예 전문",
  });
  expect(await screen.findByRole("status")).toHaveTextContent(
    "등록했습니다: 박강사",
  );

  // 강좌에서 쓰는 강사를 지우면 오류 문구가 서랍에 보인다 (BR-I2)
  const editButtons = screen.getAllByRole("button", { name: "고치기" });
  await user.click(editButtons[0]);
  const editDrawer = screen.getByRole("dialog", { name: "강사 고치기" });
  await user.click(within(editDrawer).getByRole("button", { name: "지우기" }));
  const confirm = screen.getByRole("dialog", {
    name: "김강사 강사를 지울까요?",
  });
  await user.click(within(confirm).getByRole("button", { name: "지우기" }));
  expect(
    await within(editDrawer).findByText(
      "강좌에서 쓰고 있는 강사는 지울 수 없습니다",
    ),
  ).toBeInTheDocument();
});

test("임시 직원에게는 강사 등록·고치기 버튼을 숨긴다", async () => {
  const user = userEvent.setup();
  renderPage("temp_staff");

  await user.click(screen.getByRole("tab", { name: "강사" }));
  expect(await screen.findByText("이강사")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "강사 등록" }),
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
