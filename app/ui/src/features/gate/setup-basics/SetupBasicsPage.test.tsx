import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import type { PriorityReasonResponse } from "../../../api/generated/PriorityReasonResponse";
import type { RoomResponse } from "../../../api/generated/RoomResponse";
import type { SubjectResponse } from "../../../api/generated/SubjectResponse";
import { clearSession, setSession } from "../../../api/session";
import { StaffFlow } from "../../../app/StaffFlow";
import {
  createPriorityReason,
  deletePriorityReason,
  listPriorityReasons,
} from "../../workspace/priority-reasons";
import { createRoom, deleteRoom, listRooms } from "../../workspace/rooms";
import {
  createSubject,
  deleteSubject,
  listSubjects,
} from "../../workspace/subjects";
import {
  listLoginStaff,
  login,
  recover,
  fetchSetupStatus,
  setup,
} from "../auth";
import { useRunMode } from "../run-mode";
import { SetupBasicsPage } from "./SetupBasicsPage";

vi.mock("../../workspace/rooms/api", () => ({
  listRooms: vi.fn(),
  createRoom: vi.fn(),
  deleteRoom: vi.fn(),
}));

vi.mock("../../workspace/subjects/api", () => ({
  listSubjects: vi.fn(),
  createSubject: vi.fn(),
  deleteSubject: vi.fn(),
}));

vi.mock("../../workspace/priority-reasons/api", () => ({
  listPriorityReasons: vi.fn(),
  createPriorityReason: vi.fn(),
  deletePriorityReason: vi.fn(),
}));

vi.mock("../auth/setupApi", () => ({
  fetchSetupStatus: vi.fn(),
  setup: vi.fn(),
}));

vi.mock("../auth/api", () => ({
  listLoginStaff: vi.fn(),
  login: vi.fn(),
}));

vi.mock("../auth/recoveryApi", () => ({
  recover: vi.fn(),
}));

vi.mock("../run-mode/useRunMode", () => ({
  useRunMode: vi.fn(),
}));

vi.mock("../../../app/MainScreen", () => ({
  MainScreen: ({ session }: { session: { staff: { name: string } } }) => (
    <div data-testid="main-screen">메인 화면: {session.staff.name}</div>
  ),
}));

let roomStore: RoomResponse[] = [];
let subjectStore: SubjectResponse[] = [];
let reasonStore: PriorityReasonResponse[] = [];
let nextId = 1;

function renderWithQuery(ui: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  clearSession();
  roomStore = [];
  subjectStore = [];
  reasonStore = [];
  nextId = 1;

  vi.mocked(useRunMode).mockReturnValue({
    data: { mode: "host", hostUrl: null },
  } as unknown as ReturnType<typeof useRunMode>);

  vi.mocked(listRooms).mockImplementation(async () => ({
    items: [...roomStore],
  }));
  vi.mocked(createRoom).mockImplementation(async (request) => {
    const id = nextId++;
    roomStore.push({
      id,
      name: request.name.trim(),
      building: request.building.trim(),
      floor: request.floor,
    });
    return { id };
  });
  vi.mocked(deleteRoom).mockImplementation(async (id) => {
    roomStore = roomStore.filter((room) => room.id !== id);
  });

  vi.mocked(listSubjects).mockImplementation(async () => ({
    items: [...subjectStore],
  }));
  vi.mocked(createSubject).mockImplementation(async (request) => {
    const id = nextId++;
    subjectStore.push({
      id,
      name: request.name.trim(),
      category: request.category ? request.category.trim() : null,
    });
    return { id };
  });
  vi.mocked(deleteSubject).mockImplementation(async (id) => {
    subjectStore = subjectStore.filter((subject) => subject.id !== id);
  });

  vi.mocked(listPriorityReasons).mockImplementation(async () => ({
    items: [...reasonStore],
  }));
  vi.mocked(createPriorityReason).mockImplementation(async (request) => {
    const id = nextId++;
    reasonStore.push({
      id,
      name: request.name.trim(),
      method: request.method,
      usageCount: 0,
    });
    return { id };
  });
  vi.mocked(deletePriorityReason).mockImplementation(async (id) => {
    reasonStore = reasonStore.filter((reason) => reason.id !== id);
  });
});

test("3단계 강의실은 건물·층 마지막 값을 유지하며 연속 추가하고 삭제한다", async () => {
  const user = userEvent.setup();
  const onDone = vi.fn();

  renderWithQuery(<SetupBasicsPage onDone={onDone} />);

  const buildingInput = await screen.findByLabelText(/건물/);
  const floorSelect = screen.getByLabelText("층");
  const nameInput = screen.getByLabelText(/강의실 이름/);

  expect(buildingInput).toHaveValue("본관");
  await user.selectOptions(floorSelect, "2");
  await user.type(nameInput, "1강의실");
  await user.click(screen.getByRole("button", { name: "추가" }));

  expect(await screen.findByText("1강의실")).toBeInTheDocument();
  expect(buildingInput).toHaveValue("본관");
  expect(floorSelect).toHaveValue("2");
  expect(nameInput).toHaveValue("");
  expect(nameInput).toHaveFocus();

  await user.click(screen.getByRole("button", { name: "1강의실 삭제" }));
  expect(screen.queryByText("1강의실")).not.toBeInTheDocument();
});

test("4단계 과목과 5단계 우선 배정 사유를 순서대로 등록·삭제하고 마친다", async () => {
  const user = userEvent.setup();
  const onDone = vi.fn();

  renderWithQuery(<SetupBasicsPage onDone={onDone} />);

  await user.click(screen.getByRole("button", { name: "다음: 과목 >" }));

  // 4단계: 과목 분류 유지 + 안내 + 부드러운 경고(저장은 막지 않음) + 추가
  expect(
    await screen.findByText(
      /수준\(초급·중급\)과 반\(1반·2반\)은 나중에 강좌를/,
    ),
  ).toBeInTheDocument();
  const categoryInput = screen.getByLabelText("분류");
  const subjectNameInput = screen.getByLabelText(/과목 이름/);
  await user.type(categoryInput, "취미여가");
  await user.type(subjectNameInput, "에어로빅 1반");
  expect(
    screen.getByText(/수준이나 반이 들어간 것 같습니다/),
  ).toBeInTheDocument();
  await user.clear(subjectNameInput);
  await user.type(subjectNameInput, "서예");
  expect(
    screen.queryByText(/수준이나 반이 들어간 것 같습니다/),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "추가" }));

  expect(await screen.findByText("서예")).toBeInTheDocument();
  expect(categoryInput).toHaveValue("취미여가");
  expect(subjectNameInput).toHaveValue("");

  await user.click(
    screen.getByRole("button", { name: "다음: 우선 배정 사유 >" }),
  );

  // 5단계: 우선 배정 사유 등록·삭제 및 개인정보 보호 안내
  expect(await screen.findByText("개인정보 보호 안내")).toBeInTheDocument();
  expect(screen.getByText("우선")).toBeInTheDocument();

  await user.type(
    screen.getByLabelText(/우선 배정 사유 이름/),
    "지난 학기 반장",
  );
  await user.click(screen.getByRole("button", { name: "추가" }));
  expect(createPriorityReason).toHaveBeenCalledWith({
    name: "지난 학기 반장",
    method: "guaranteed",
  });
  expect(await screen.findByText("지난 학기 반장")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "지난 학기 반장 삭제" }));
  expect(screen.queryByText("지난 학기 반장")).not.toBeInTheDocument();

  await user.click(
    screen.getByRole("button", { name: "설정 마치고 시작하기" }),
  );
  expect(onDone).toHaveBeenCalledTimes(1);
});

test("강의실 단계에서 건너뛰고 바로 시작을 누르면 즉시 마친다", async () => {
  const user = userEvent.setup();
  const onDone = vi.fn();

  renderWithQuery(<SetupBasicsPage onDone={onDone} />);
  await user.click(screen.getByRole("button", { name: "건너뛰고 바로 시작" }));
  expect(onDone).toHaveBeenCalledTimes(1);
});

test("StaffFlow는 처음 설정 1→2→3단계를 거쳐 메인 화면으로 바로 진입한다", async () => {
  const user = userEvent.setup();
  let setupDone = false;
  vi.mocked(fetchSetupStatus).mockImplementation(async () => ({
    needed: !setupDone,
    organizationName: setupDone ? "배움 문화센터" : null,
  }));
  vi.mocked(setup).mockImplementation(async () => {
    setupDone = true;
    return { recoveryCode: "K7QF-M2XA-9TRE-HW4C" };
  });
  vi.mocked(listLoginStaff).mockResolvedValue({
    items: [{ id: 1, name: "관리자1", role: "admin" }],
  });
  vi.mocked(login).mockImplementation(async () => {
    const response = {
      token: "tok",
      staff: { id: 1, name: "관리자1", role: "admin" as const },
    };
    setSession({ token: response.token, staff: response.staff });
    return response;
  });

  renderWithQuery(<StaffFlow />);

  // 1단계: 기관 정보 및 관리자 등록
  await user.type(await screen.findByLabelText("기관 이름"), "배움 문화센터");
  await user.type(screen.getByLabelText("관리자 이름"), "관리자1");
  await user.type(screen.getByLabelText("PIN (숫자 6~8자리)"), "123456");
  await user.type(screen.getByLabelText("PIN 한 번 더"), "123456");
  await user.click(screen.getByRole("button", { name: "등록하고 다음으로" }));

  // 2단계: 복구 코드 보관
  expect(await screen.findByText("K7QF-M2XA-9TRE-HW4C")).toBeInTheDocument();
  await user.click(
    screen.getByRole("checkbox", {
      name: "복구 코드를 안전한 곳에 보관했습니다",
    }),
  );
  await user.click(screen.getByRole("button", { name: "다음으로" }));

  // 3단계: 강의실 등록 (선택)
  expect(
    await screen.findByRole("heading", {
      level: 1,
      name: "초기 설정 (3 / 5)",
    }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "건너뛰고 바로 시작" }));

  // 이미 열린 세션으로 메인 화면 진입
  expect(await screen.findByTestId("main-screen")).toHaveTextContent(
    "메인 화면: 관리자1",
  );
});

test("StaffFlow는 PIN 복구 뒤 기초 정보 화면을 띄우지 않고 로그인으로 돌아간다", async () => {
  const user = userEvent.setup();
  vi.mocked(fetchSetupStatus).mockResolvedValue({
    needed: false,
    organizationName: null,
  });
  vi.mocked(listLoginStaff).mockResolvedValue({
    items: [{ id: 1, name: "관리자1", role: "admin" }],
  });
  vi.mocked(recover).mockResolvedValue({
    recoveryCode: "NEW1-CODE-2345-6789",
  });

  renderWithQuery(<StaffFlow />);

  await user.click(
    await screen.findByRole("button", { name: "PIN을 잊었어요 (복구 코드)" }),
  );
  await user.selectOptions(await screen.findByLabelText("관리자 이름"), "1");
  await user.type(screen.getByLabelText("복구 코드"), "K7QF-M2XA-9TRE-HW4C");
  await user.type(screen.getByLabelText("새 PIN (숫자 6~8자리)"), "654321");
  await user.type(screen.getByLabelText("새 PIN 한 번 더"), "654321");
  await user.click(screen.getByRole("button", { name: "PIN 다시 정하기" }));

  expect(await screen.findByText("NEW1-CODE-2345-6789")).toBeInTheDocument();
  expect(screen.queryByText("강의실 등록")).not.toBeInTheDocument();

  await user.click(
    screen.getByRole("checkbox", {
      name: "복구 코드를 안전한 곳에 보관했습니다",
    }),
  );
  await user.click(screen.getByRole("button", { name: "다음으로" }));

  expect(
    await screen.findByRole("button", { name: "로그인" }),
  ).toBeInTheDocument();
});
