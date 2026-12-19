import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { clearSession, setSession } from "../api/session";
import { useToast, type ToastActions } from "../components/overlay/useToast";
import { fetchSetupStatus } from "../features/gate/auth";
import { startupState } from "../features/gate/broken-db";
import { useRunMode } from "../features/gate/run-mode";
import { App } from "./App";

let capturedMainToast: ToastActions | null = null;

vi.mock("../features/gate/run-mode", () => ({
  useRunMode: vi.fn(),
  useIsHostPc: vi.fn(() => true),
  ChooseRunModePage: () => <p>실행 모드 선택</p>,
  RunModeSwitch: () => null,
}));

vi.mock("../features/gate/broken-db", () => ({
  startupState: vi.fn(),
  BrokenDbPage: () => <p>복원 화면</p>,
  StartupProblemPage: () => <p>시작 문제</p>,
}));

vi.mock("../features/gate/handover", () => ({
  HandedOverPage: () => <p>넘김 완료</p>,
  HandingOverPage: () => {
    const toast = useToast();
    return (
      <div>
        <p>호스트 넘기기 화면</p>
        <button
          type="button"
          onClick={() => toast.manual({ detail: "저장하지 않았습니다." })}
        >
          게이트 알림
        </button>
      </div>
    );
  },
}));

vi.mock("../features/gate/remote", () => ({
  RemoteGate: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("../features/gate/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../features/gate/auth")>();
  return {
    ...actual,
    fetchSetupStatus: vi.fn(),
    useIdleLock: vi.fn(),
    LoginPage: () => <p>로그인 화면</p>,
  };
});

vi.mock("./MainScreen", () => ({
  MainScreen: () => {
    const toast = useToast();
    capturedMainToast = toast;
    return (
      <div>
        <p>메인 작업 화면</p>
        <button
          type="button"
          onClick={() => toast.ok({ title: "회원 추가", detail: "회원1" })}
        >
          작업 알림
        </button>
      </div>
    );
  },
}));

afterEach(() => {
  capturedMainToast = null;
  clearSession();
});

function renderApp() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>,
  );
}

test("App은 별도 래퍼 없이 토스트를 띄우고, 세션이 끝나면 기존 토스트를 지우며 늦은 작업 화면 토스트도 막는다", async () => {
  const user = userEvent.setup();
  vi.mocked(useRunMode).mockReturnValue({
    data: { mode: "host", leftoverData: false },
    isPending: false,
    isError: false,
  } as ReturnType<typeof useRunMode>);
  vi.mocked(startupState).mockResolvedValue({
    state: "ready",
    backups: [],
    suggestion: null,
  });
  vi.mocked(fetchSetupStatus).mockResolvedValue({
    needed: false,
    organizationName: "배움 문화센터",
  });
  setSession({
    token: "session-a",
    staff: { id: 1, name: "직원1", role: "staff" },
  });

  renderApp();

  expect(await screen.findByText("메인 작업 화면")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "작업 알림" }));
  expect(screen.getByRole("status")).toHaveTextContent("회원 추가 회원1");

  const staleMainToast = capturedMainToast;
  expect(staleMainToast).not.toBeNull();

  // 로그아웃·세션 만료 시 떠 있던 토스트를 모두 지운다
  act(() => {
    clearSession();
  });
  expect(await screen.findByText("로그인 화면")).toBeInTheDocument();
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
  expect(screen.getByRole("alert")).toBeEmptyDOMElement();

  // 세션 종료 뒤 늦게 도착한 응답이 작업 화면 toast를 불러도 로그인 화면에 뜨지 않는다
  act(() => {
    staleMainToast?.error({ title: "저장 실패", detail: "세션이 끝났습니다" });
    staleMainToast?.ok({ title: "회원 수정", detail: "회원2" });
  });
  expect(screen.getByRole("alert")).toBeEmptyDOMElement();
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
});

test("로그인 전 게이트 화면의 토스트는 세션이 없어도 정상적으로 뜬다", async () => {
  const user = userEvent.setup();
  vi.mocked(useRunMode).mockReturnValue({
    data: { mode: "handing_over", leftoverData: false },
    isPending: false,
    isError: false,
  } as ReturnType<typeof useRunMode>);

  renderApp();

  expect(await screen.findByText("호스트 넘기기 화면")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "게이트 알림" }));
  expect(screen.getByRole("status")).toHaveTextContent("저장하지 않았습니다.");
});
