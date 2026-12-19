import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToastProvider } from "../../../components/overlay/ToastProvider";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { listLoginStaff, login } from "./api";
import { RecoveryCodeNotice } from "./RecoveryCodeNotice";
import { setup } from "./setupApi";
import { SetupPage } from "./SetupPage";

vi.mock("./setupApi", () => ({
  setup: vi.fn(),
}));

vi.mock("./api", () => ({
  listLoginStaff: vi.fn(),
  login: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

function renderWithQuery(ui: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

test("SetupPage는 5단계를 보여 주고 기관 이름 누락·PIN 확인 불일치 시 오류와 함께 초점을 옮긴다", async () => {
  const user = userEvent.setup();
  const onDone = vi.fn();

  renderWithQuery(<SetupPage onDone={onDone} />);

  const progress = screen.getByRole("navigation", { name: "진행 단계" });
  expect(within(progress).getAllByRole("listitem")).toHaveLength(5);
  expect(within(progress).getByText("강의실 등록")).toBeInTheDocument();
  expect(within(progress).getByText("우선 배정 사유 등록")).toBeInTheDocument();

  await user.type(screen.getByLabelText("관리자 이름"), "관리자1");
  await user.type(screen.getByLabelText("PIN (숫자 6~8자리)"), "123456");
  await user.type(screen.getByLabelText("PIN 한 번 더"), "123456");
  await user.click(screen.getByRole("button", { name: "등록하고 다음으로" }));

  const orgInput = screen.getByLabelText("기관 이름");
  expect(orgInput).toHaveAttribute("aria-invalid", "true");
  expect(orgInput).toHaveFocus();
  expect(setup).not.toHaveBeenCalled();

  await user.type(orgInput, "배움 문화센터");
  const confirmInput = screen.getByLabelText("PIN 한 번 더");
  await user.clear(confirmInput);
  await user.type(confirmInput, "654321");
  await user.click(screen.getByRole("button", { name: "등록하고 다음으로" }));

  expect(confirmInput).toHaveAttribute("aria-invalid", "true");
  expect(confirmInput).toHaveFocus();
  expect(setup).not.toHaveBeenCalled();
});

test("SetupPage는 기관 이름과 관리자 생성 뒤 자동 로그인까지 마치면 autoSignedIn=true로 넘긴다", async () => {
  const user = userEvent.setup();
  const onDone = vi.fn();
  vi.mocked(setup).mockResolvedValue({
    recoveryCode: "K7QF-M2XA-9TRE-HW4C",
  });
  vi.mocked(listLoginStaff).mockResolvedValue({
    items: [{ id: 1, name: "관리자1", role: "admin" }],
  });
  vi.mocked(login).mockResolvedValue({
    token: "tok",
    staff: { id: 1, name: "관리자1", role: "admin" },
  });

  renderWithQuery(<SetupPage onDone={onDone} />);

  await user.type(screen.getByLabelText("기관 이름"), "배움 문화센터");
  await user.type(screen.getByLabelText("관리자 이름"), "관리자1");
  await user.type(screen.getByLabelText("PIN (숫자 6~8자리)"), "123456");
  await user.type(screen.getByLabelText("PIN 한 번 더"), "123456");
  await user.click(screen.getByRole("button", { name: "등록하고 다음으로" }));

  expect(setup).toHaveBeenCalledWith({
    organizationName: "배움 문화센터",
    name: "관리자1",
    pin: "123456",
  });
  expect(login).toHaveBeenCalledWith({ staffId: 1, pin: "123456" });
  expect(onDone).toHaveBeenCalledWith({
    recoveryCode: "K7QF-M2XA-9TRE-HW4C",
    autoSignedIn: true,
  });
});

test("SetupPage는 자동 로그인만 실패해도 복구 코드를 잃지 않고 autoSignedIn=false로 넘긴다", async () => {
  const user = userEvent.setup();
  const onDone = vi.fn();
  vi.mocked(setup).mockResolvedValue({
    recoveryCode: "K7QF-M2XA-9TRE-HW4C",
  });
  vi.mocked(listLoginStaff).mockRejectedValue(new Error("네트워크 오류"));

  renderWithQuery(<SetupPage onDone={onDone} />);

  await user.type(screen.getByLabelText("기관 이름"), "배움 문화센터");
  await user.type(screen.getByLabelText("관리자 이름"), "관리자1");
  await user.type(screen.getByLabelText("PIN (숫자 6~8자리)"), "123456");
  await user.type(screen.getByLabelText("PIN 한 번 더"), "123456");
  await user.click(screen.getByRole("button", { name: "등록하고 다음으로" }));

  expect(onDone).toHaveBeenCalledWith({
    recoveryCode: "K7QF-M2XA-9TRE-HW4C",
    autoSignedIn: false,
  });
});

test("RecoveryCodeNotice는 처음 설정에서는 5단계, PIN 복구에서는 2단계를 보여 주고 복사·인쇄·체크 후 다음으로를 연다", async () => {
  const user = userEvent.setup();
  const onDone = vi.fn();
  const printSpy = vi.spyOn(window, "print").mockImplementation(() => {});
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });

  const { rerender } = render(
    <ToastProvider>
      <RecoveryCodeNotice code="K7QF-M2XA-9TRE-HW4C" onDone={onDone} />
    </ToastProvider>,
  );

  expect(
    within(screen.getByRole("navigation", { name: "진행 단계" })).getAllByRole(
      "listitem",
    ),
  ).toHaveLength(5);
  expect(screen.getByText("K7QF-M2XA-9TRE-HW4C")).toBeInTheDocument();
  const nextButton = screen.getByRole("button", { name: "다음으로" });
  expect(nextButton).toBeDisabled();

  await user.click(screen.getByRole("button", { name: "복구 코드 복사" }));
  expect(writeText).toHaveBeenCalledWith("K7QF-M2XA-9TRE-HW4C");
  expect(await screen.findByRole("status")).toHaveTextContent(
    "복구 코드 복사 완료",
  );

  await user.click(screen.getByRole("button", { name: "인쇄" }));
  expect(printSpy).toHaveBeenCalledTimes(1);

  await user.click(
    screen.getByRole("checkbox", {
      name: "복구 코드를 안전한 곳에 보관했습니다",
    }),
  );
  expect(nextButton).toBeEnabled();

  await user.click(nextButton);
  expect(onDone).toHaveBeenCalledTimes(1);

  rerender(
    <ToastProvider>
      <RecoveryCodeNotice
        code="ABCD-1234-EFGH-5678"
        mode="recovery"
        onDone={onDone}
      />
    </ToastProvider>,
  );
  expect(
    within(screen.getByRole("navigation", { name: "진행 단계" })).getAllByRole(
      "listitem",
    ),
  ).toHaveLength(2);
  expect(screen.queryByText("강의실 등록")).not.toBeInTheDocument();

  printSpy.mockRestore();
});

test("RecoveryCodeNotice에서 복사가 실패하면 실패 모달을 띄우고 확인 뒤 다시 복사해 성공하면 알약으로 알린다", async () => {
  const user = userEvent.setup();
  const writeText = vi
    .fn()
    .mockRejectedValueOnce(new Error("denied"))
    .mockResolvedValueOnce(undefined);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });

  render(
    <ToastProvider>
      <RecoveryCodeNotice code="K7QF-M2XA-9TRE-HW4C" onDone={() => undefined} />
    </ToastProvider>,
  );

  const statusRegion = screen.getByRole("status");

  await user.click(screen.getByRole("button", { name: "복구 코드 복사" }));
  const errorModal = await screen.findByRole("alertdialog", {
    name: "복구 코드 복사 실패",
  });
  expect(
    within(errorModal).getByText("직접 적어 두거나 인쇄해 주세요."),
  ).toBeInTheDocument();
  await user.click(within(errorModal).getByRole("button", { name: "확인" }));
  expect(
    screen.queryByRole("alertdialog", { name: "복구 코드 복사 실패" }),
  ).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "복구 코드 복사" }));
  expect(
    await within(statusRegion).findByText("복구 코드 복사 완료"),
  ).toBeInTheDocument();
});
