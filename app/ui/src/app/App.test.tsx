import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import {
  clearSession,
  lockSession,
  setSession,
  unlockSession,
} from "../api/session";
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
          onClick={() =>
            toast.modal({
              tone: "info",
              title: "넘기기 파일 저장 취소",
              callout: "저장하지 않았습니다.",
            })
          }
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
        <button
          type="button"
          onClick={() =>
            toast.modal({
              tone: "info",
              title: "대기로 접수",
              subject: "회원1",
              items: [{ course: "요가 초급", value: "대기 1번째" }],
            })
          }
        >
          작업 모달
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

test("화면 잠금 중에는 모달을 DOM에서 숨겼다가 잠금 해제 뒤 띄우고(해제 Enter로 바로 안 닫힘), 로그아웃·다른 직원 로그인 때는 모두 버린다", async () => {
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
  await user.click(screen.getByRole("button", { name: "작업 모달" }));
  expect(
    screen.getByRole("alertdialog", { name: "대기로 접수" }),
  ).toBeInTheDocument();

  const staleMainToast = capturedMainToast;
  expect(staleMainToast).not.toBeNull();

  // 1) 화면 잠금 시 떠 있던 모달과 알약이 화면·DOM에서 사라져 회원 이름이 남지 않는다
  act(() => {
    lockSession();
  });
  expect(
    screen.queryByRole("alertdialog", { name: "대기로 접수" }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
  expect(document.body).not.toHaveTextContent("회원1");

  // 잠긴 사이에 도착한 모달도 버리지 않고 보관하되 잠근 동안에는 DOM에 띄우지 않는다
  act(() => {
    staleMainToast?.modal({
      tone: "error",
      title: "신청 실패",
      subject: "회원2",
      callout: "잠금 중 도착한 실패",
      containsMemberName: true,
    });
    staleMainToast?.ok({ title: "회원 수정", detail: "회원3" });
  });
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
  expect(document.body).not.toHaveTextContent("회원2");
  expect(document.body).not.toHaveTextContent("회원3");

  // 2) 잠금을 Enter로 풀 때 누르고 있던 Enter로 모달이 바로 닫히지 않고, 뗀 뒤 눌러야 차례로 닫힌다
  fireEvent.keyDown(document.body, { key: "Enter" });
  act(() => {
    unlockSession();
  });
  const resumedFirst = screen.getByRole("alertdialog", { name: "대기로 접수" });
  const resumedOk = within(resumedFirst).getByRole("button", { name: "확인" });
  fireEvent.keyDown(resumedOk, { key: "Enter", repeat: true });
  expect(
    screen.getByRole("alertdialog", { name: "대기로 접수" }),
  ).toBeInTheDocument();

  fireEvent.keyUp(resumedOk, { key: "Enter" });
  fireEvent.keyDown(resumedOk, { key: "Enter" });
  fireEvent.keyUp(document.body, { key: "Enter" });

  // 잠긴 사이에 줄 섰던 두 번째 모달이 이어서 나타난다
  const resumedSecond = screen.getByRole("alertdialog", { name: "신청 실패" });
  expect(within(resumedSecond).getByText("회원2")).toBeInTheDocument();

  // 3) 로그아웃·세션 만료 시 떠 있던 모달과 대기 줄을 모두 버리고, 다시 로그인해도 절대 뜨지 않는다
  act(() => {
    staleMainToast?.modal({
      tone: "info",
      title: "신규 접수 · 대기 순번",
      subject: "회원4",
      items: [{ course: "요가 초급", value: "대기 2번째" }],
      containsMemberName: true,
    });
    clearSession();
  });
  expect(await screen.findByText("로그인 화면")).toBeInTheDocument();
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

  // 로그아웃 뒤 늦은 응답이 와도 뜨지 않고, 다른 직원이 로그인해도 절대 뜨지 않는다
  act(() => {
    staleMainToast?.modal({
      tone: "error",
      title: "저장 실패",
      callout: "세션이 끝났습니다",
    });
    staleMainToast?.ok({ title: "회원 수정", detail: "회원5" });
    setSession({
      token: "session-b",
      staff: { id: 2, name: "직원2", role: "staff" },
    });
  });
  expect(await screen.findByText("메인 작업 화면")).toBeInTheDocument();
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(screen.getByRole("status")).toBeEmptyDOMElement();

  // 4) 모달이 떠 있는 상태에서 다른 직원 세션으로 바로 바뀌어도 이전 직원 모달이 사라진다
  await user.click(screen.getByRole("button", { name: "작업 모달" }));
  expect(
    screen.getByRole("alertdialog", { name: "대기로 접수" }),
  ).toBeInTheDocument();
  act(() => {
    setSession({
      token: "session-c",
      staff: { id: 3, name: "직원3", role: "staff" },
    });
  });
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
});

test("로그인 전 게이트 화면의 알림 모달은 세션이 없어도 정상적으로 뜬다", async () => {
  const user = userEvent.setup();
  vi.mocked(useRunMode).mockReturnValue({
    data: { mode: "handing_over", leftoverData: false },
    isPending: false,
    isError: false,
  } as ReturnType<typeof useRunMode>);

  renderApp();

  expect(await screen.findByText("호스트 넘기기 화면")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "게이트 알림" }));
  expect(
    screen.getByRole("alertdialog", { name: "넘기기 파일 저장 취소" }),
  ).toHaveTextContent("저장하지 않았습니다.");
});
