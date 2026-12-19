import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import type { Session } from "../api/session";
import { ToastProvider } from "../components/overlay/ToastProvider";
import { updateOrganization } from "../features/gate/auth";
import { useIsHostPc } from "../features/gate/run-mode";
import { listBackups } from "../features/workspace/backups";
import { useChangeNotices } from "./changes/useChangeNotices";
import { useOpenRequestCount } from "../features/workspace/devices";
import { useHostVersion } from "./host/useHostVersion";
import type { ToastMessage } from "../lib/toastMessage";
import { MainScreen } from "./MainScreen";

vi.mock("../features/gate/auth/setupApi", () => ({
  fetchSetupStatus: vi.fn(),
  setup: vi.fn(),
  updateOrganization: vi.fn(),
}));

vi.mock("../features/gate/run-mode/useRunMode", () => ({
  useIsHostPc: vi.fn(),
}));

vi.mock("./changes/useChangeNotices", () => ({
  useChangeNotices: vi.fn(),
}));

vi.mock("../features/workspace/devices/useOpenRequestCount", () => ({
  useOpenRequestCount: vi.fn(),
}));

vi.mock("./host/useHostVersion", () => ({
  useHostVersion: vi.fn(),
}));

vi.mock("../features/workspace/backups/api", () => ({
  listBackups: vi.fn(),
}));

vi.mock("../features/workspace/members/MembersPage", () => ({
  MembersPage: () => <p>회원 화면</p>,
}));
vi.mock("../features/workspace/courses/CoursesPage", () => ({
  CoursesPage: ({ initialTermId }: { initialTermId?: number | null }) => (
    <p>강좌 화면{initialTermId ? `: ${initialTermId}` : ""}</p>
  ),
}));
vi.mock("./TermsScreen", () => ({
  TermsScreen: ({
    onTermCreated,
  }: {
    onTermCreated: (termId: number, notice: ToastMessage) => void;
  }) => (
    <div>
      <p>학기 화면</p>
      <button
        type="button"
        onClick={() =>
          onTermCreated(9, {
            title: "새 학기 준비",
            detail: "2027년 1학기 · 강좌 12개 가져옴",
          })
        }
      >
        새 학기 완료
      </button>
    </div>
  ),
}));
vi.mock("../features/workspace/intake/IntakePage", () => ({
  IntakePage: () => <p>신규 접수 화면</p>,
}));
vi.mock("../features/workspace/shared-memos/SharedMemosPage", () => ({
  SharedMemosPage: () => <p>공용 메모 화면</p>,
}));
vi.mock("../features/workspace/selection/SelectionPage", () => ({
  SelectionPage: ({
    audienceMode,
    onAudienceModeChange,
  }: {
    audienceMode?: boolean;
    onAudienceModeChange?: (next: boolean) => void;
  }) => (
    <div>
      <p>{audienceMode ? "공개 참관 화면" : "추첨 화면"}</p>
      {audienceMode && (
        <button type="button" onClick={() => onAudienceModeChange?.(false)}>
          참관 닫기
        </button>
      )}
    </div>
  ),
}));
vi.mock("../features/workspace/staff/StaffAdminPage", () => ({
  StaffAdminPage: ({ activeTab }: { activeTab?: string }) => (
    <p>직원 관리 화면: {activeTab}</p>
  ),
}));
vi.mock("./SystemPage", () => ({
  SystemPage: ({ activeTab }: { activeTab?: string }) => (
    <p>기기·백업 화면: {activeTab}</p>
  ),
}));

function renderMain(session: Session, organizationName?: string | null) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <MainScreen session={session} organizationName={organizationName} />
        </ToastProvider>
      </QueryClientProvider>,
    ),
  };
}

test("관리자 메뉴·기관 이름·위쪽 상태 띠를 표시하고 확인하기로 기기·백업에 들어가며 연결이 복구되면 연결 끊김 띠가 사라진다", async () => {
  const user = userEvent.setup();
  let connectionState: "open" | "lost" = "lost";
  vi.mocked(useIsHostPc).mockReturnValue(true);
  vi.mocked(useChangeNotices).mockImplementation(() => connectionState);
  vi.mocked(useOpenRequestCount).mockReturnValue(2);
  vi.mocked(useHostVersion).mockReturnValue({
    data: { hostVersion: "0.1.0", compatible: true },
    isPending: false,
    isError: false,
  } as ReturnType<typeof useHostVersion>);
  vi.mocked(listBackups).mockResolvedValue({
    items: [],
    lastFailure: null,
    lastRestore: null,
    secondLocation: {
      path: null,
      reachable: false,
      lastCopiedAt: null,
      changeable: false,
    },
  });

  const session: Session = {
    token: "tok",
    staff: { id: 1, name: "관리자1", role: "admin" },
    locked: false,
  };
  const { rerender, client } = renderMain(session, "배움 문화센터");

  const nav = screen.getByRole("navigation", { name: "업무 메뉴" });
  expect(within(nav).getByText("수강 사무")).toBeInTheDocument();
  expect(within(nav).getByText("기관 운영")).toBeInTheDocument();
  expect(
    within(nav).getByRole("button", { name: /기기·백업/ }),
  ).toHaveTextContent("2");
  expect(screen.getByText("배움 문화센터")).toBeInTheDocument();
  expect(screen.getByText("호스트 연결 끊김")).toBeInTheDocument();
  // 공용 메모는 기관 운영 묶음 맨 위(학기 위)에 있다
  const navLabels = within(nav)
    .getAllByRole("button")
    .map((btn) => btn.textContent);
  expect(navLabels.indexOf("공용 메모")).toBe(navLabels.indexOf("학기") - 1);

  // 위쪽 한 줄 띠에 연결 끊김(닫기 버튼 없음)과 기기 승인 요청이 뜬다
  const lostBand = screen
    .getByText(/그동안 다른 PC가 바꾼 내용은/)
    .closest("[role='alert']");
  expect(lostBand).not.toBeNull();
  expect(
    within(lostBand as HTMLElement).queryByRole("button"),
  ).not.toBeInTheDocument();
  expect(
    screen.getByText(/승인을 기다리는 기기가 2대 있습니다/),
  ).toBeInTheDocument();

  // 연결이 복구되면 연결 끊김 띠가 자동으로 사라진다
  connectionState = "open";
  rerender(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MainScreen session={session} organizationName="배움 문화센터" />
      </ToastProvider>
    </QueryClientProvider>,
  );
  expect(
    screen.queryByText(/그동안 다른 PC가 바꾼 내용은/),
  ).not.toBeInTheDocument();

  await user.click(within(nav).getByRole("button", { name: "신규 접수" }));
  expect(screen.getByText("신규 접수 화면")).toBeInTheDocument();

  await user.click(within(nav).getByRole("button", { name: "학기" }));
  expect(screen.getByText("학기 화면")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "새 학기 완료" }));
  expect(screen.getByText("강좌 화면: 9")).toBeInTheDocument();
  const toastRegion = screen.getByRole("region", { name: "알림" });
  expect(within(toastRegion).getByRole("status")).toHaveTextContent(
    "새 학기 준비 2027년 1학기 · 강좌 12개 가져옴",
  );

  await user.click(screen.getByRole("button", { name: "확인하기" }));
  expect(screen.getByText("기기·백업 화면: devices")).toBeInTheDocument();
});

test("조회 전용 역할에게는 직원 관리·기기·백업·신규 접수 메뉴를 숨기고 호스트 상태와 조회 전용 꼬리표를 띄운다", async () => {
  const user = userEvent.setup();
  vi.mocked(useIsHostPc).mockReturnValue(true);
  vi.mocked(useChangeNotices).mockReturnValue("open");
  vi.mocked(useOpenRequestCount).mockReturnValue(0);
  vi.mocked(useHostVersion).mockReturnValue({
    data: { hostVersion: "0.1.0", compatible: true },
    isPending: false,
    isError: false,
  } as ReturnType<typeof useHostVersion>);

  renderMain({
    token: "tok",
    staff: { id: 2, name: "조회직원", role: "read_only" },
    locked: false,
  });

  const nav = screen.getByRole("navigation", { name: "업무 메뉴" });
  expect(
    within(nav).queryByRole("button", { name: "직원 관리" }),
  ).not.toBeInTheDocument();
  expect(
    within(nav).queryByRole("button", { name: /기기·백업/ }),
  ).not.toBeInTheDocument();
  expect(
    within(nav).queryByRole("button", { name: "신규 접수" }),
  ).not.toBeInTheDocument();
  expect(screen.getByText("호스트 PC · 0.1.0")).toBeInTheDocument();
  expect(
    screen.getByText("지금 역할로는 보기만 할 수 있습니다"),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /기관 이름/ }),
  ).not.toBeInTheDocument();

  await user.click(within(nav).getByRole("button", { name: "공용 메모" }));
  expect(screen.getByText("공용 메모 화면")).toBeInTheDocument();
  expect(
    screen.getByText("지금 역할로는 보기만 할 수 있습니다"),
  ).toBeInTheDocument();
});

test("관리자는 왼쪽 메뉴 기관 이름 옆 버튼으로 기관 이름을 고치거나 넣을 수 있다 (BR-O1)", async () => {
  const user = userEvent.setup();
  vi.mocked(useIsHostPc).mockReturnValue(true);
  vi.mocked(useChangeNotices).mockReturnValue("open");
  vi.mocked(useOpenRequestCount).mockReturnValue(0);
  vi.mocked(useHostVersion).mockReturnValue({
    data: { hostVersion: "0.1.0", compatible: true },
    isPending: false,
    isError: false,
  } as ReturnType<typeof useHostVersion>);
  vi.mocked(listBackups).mockResolvedValue({
    items: [],
    lastFailure: null,
    lastRestore: null,
    secondLocation: {
      path: null,
      reachable: false,
      lastCopiedAt: null,
      changeable: false,
    },
  });
  vi.mocked(updateOrganization).mockResolvedValue({
    organizationName: "해오름 문화센터",
  });

  const { unmount } = renderMain(
    {
      token: "tok",
      staff: { id: 1, name: "관리자1", role: "admin" },
      locked: false,
    },
    "배움 문화센터",
  );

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

  unmount();
  renderMain(
    {
      token: "tok",
      staff: { id: 1, name: "관리자1", role: "admin" },
      locked: false,
    },
    null,
  );
  expect(
    screen.getByRole("button", { name: "기관 이름 넣기" }),
  ).toBeInTheDocument();
});

test("공개 참관 모드에서는 기기 승인 요청·백업 실패 띠를 숨기고 알약 위치를 올리며, 닫은 기기 요청은 대수가 늘면 다시 뜬다", async () => {
  const user = userEvent.setup();
  let requestCount = 1;
  vi.mocked(useIsHostPc).mockReturnValue(true);
  vi.mocked(useChangeNotices).mockReturnValue("lost");
  vi.mocked(useOpenRequestCount).mockImplementation(() => requestCount);
  vi.mocked(useHostVersion).mockReturnValue({
    data: { hostVersion: "0.1.0", compatible: true },
    isPending: false,
    isError: false,
  } as ReturnType<typeof useHostVersion>);
  vi.mocked(listBackups).mockResolvedValue({
    items: [],
    lastFailure: { kind: "daily", at: "2026-12-19T00:00:00Z" },
    lastRestore: null,
    secondLocation: {
      path: null,
      reachable: false,
      lastCopiedAt: null,
      changeable: false,
    },
  });

  const session: Session = {
    token: "tok",
    staff: { id: 1, name: "관리자1", role: "admin" },
    locked: false,
  };
  const { rerender, client } = renderMain(session, "배움 문화센터");

  const region = screen.getByRole("region", { name: "알림" });

  expect(
    screen.getByText(/승인을 기다리는 기기가 1대 있습니다/),
  ).toBeInTheDocument();
  await waitFor(() =>
    expect(
      screen.getByText(
        "최근 백업을 하지 못했습니다. 백업 상태를 확인해 주세요.",
      ),
    ).toBeInTheDocument(),
  );

  // 추첨 탭에서 공개 참관 모드로 들어가면 기기 승인 요청·백업 실패 띠는 숨고 연결 끊김만 남으며 알약 위치가 올라간다
  const nav = screen.getByRole("navigation", { name: "업무 메뉴" });
  await user.click(within(nav).getByRole("button", { name: "추첨" }));
  await user.click(
    screen.getByRole("button", { name: "참관 모드로 크게 보기" }),
  );
  expect(region).toHaveAttribute("data-audience-lifted", "true");
  expect(
    screen.queryByText(/승인을 기다리는 기기가 1대 있습니다/),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByText(/최근 백업을 하지 못했습니다/),
  ).not.toBeInTheDocument();
  expect(screen.getByText(/그동안 다른 PC가 바꾼 내용은/)).toBeInTheDocument();

  // 참관 모드를 나가면 다시 보이고, 기기 요청을 닫았다가 대수가 바뀌면 다시 뜬다
  await user.click(screen.getByRole("button", { name: "참관 닫기" }));
  expect(region).not.toHaveAttribute("data-audience-lifted");
  const requestBand = screen
    .getByText(/승인을 기다리는 기기가 1대 있습니다/)
    .closest("[role='status']") as HTMLElement;
  await user.click(within(requestBand).getByRole("button", { name: "닫기" }));
  expect(
    screen.queryByText(/승인을 기다리는 기기가 1대 있습니다/),
  ).not.toBeInTheDocument();

  requestCount = 2;
  rerender(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MainScreen session={session} organizationName="배움 문화센터" />
      </ToastProvider>
    </QueryClientProvider>,
  );
  expect(
    screen.getByText(/승인을 기다리는 기기가 2대 있습니다/),
  ).toBeInTheDocument();
});
