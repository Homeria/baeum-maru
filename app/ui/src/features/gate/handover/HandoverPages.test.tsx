import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToastProvider } from "../../../components/overlay/ToastProvider";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { changeRunMode } from "../../../api/runMode";
import {
  abortHandover,
  cancelHandover,
  handedOverAdmins,
  handoverFile,
  pickHandoverFile,
  previewTakeOver,
  saveHandoverFile,
  takeOver,
} from "./api";
import { HandedOverPage } from "./HandedOverPage";
import { HandingOverPage } from "./HandingOverPage";
import { TakeOverPage } from "./TakeOverPage";

vi.mock("./api", () => ({
  handoverFile: vi.fn(),
  saveHandoverFile: vi.fn(),
  abortHandover: vi.fn(),
  handedOverAdmins: vi.fn(),
  cancelHandover: vi.fn(),
  pickHandoverFile: vi.fn(),
  previewTakeOver: vi.fn(),
  takeOver: vi.fn(),
}));

vi.mock("../../../api/runMode", () => ({
  changeRunMode: vi.fn(),
}));

function renderWithQuery(ui: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>{ui}</ToastProvider>
    </QueryClientProvider>,
  );
}

test("HandingOverPage는 넘기기 파일 내용을 보여 주고 미저장 안내와 돌아가기를 처리한다", async () => {
  const user = userEvent.setup();
  vi.mocked(handoverFile).mockResolvedValue({
    termNames: ["2026년 4분기"],
    memberCount: 50,
    applicationCount: 120,
  });
  vi.mocked(saveHandoverFile).mockResolvedValue(false);
  vi.mocked(abortHandover).mockResolvedValue(undefined);

  renderWithQuery(<HandingOverPage />);

  expect(await screen.findByText(/회원 50명/)).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "넘기기 파일 저장" }));
  const cancelModal = await screen.findByRole("alertdialog", {
    name: "넘기기 파일 저장 취소",
  });
  expect(
    within(cancelModal).getByText("저장하지 않았습니다."),
  ).toBeInTheDocument();
  expect(
    within(cancelModal).getByText("다시 저장하거나 넘기지 않고 돌아가 주세요."),
  ).toBeInTheDocument();
  await user.click(within(cancelModal).getByRole("button", { name: "확인" }));
  expect(
    screen.queryByRole("alertdialog", { name: "넘기기 파일 저장 취소" }),
  ).not.toBeInTheDocument();

  await user.click(
    screen.getByRole("button", { name: "넘기지 않고 돌아가기" }),
  );
  expect(abortHandover).toHaveBeenCalledTimes(1);
});

test("HandingOverPage의 저장·돌아가기 실패는 실패 모달로 띄우고 확인 뒤 재시도한다", async () => {
  const user = userEvent.setup();
  vi.mocked(handoverFile).mockResolvedValue({
    termNames: ["2026년 4분기"],
    memberCount: 50,
    applicationCount: 120,
  });
  vi.mocked(saveHandoverFile)
    .mockRejectedValueOnce(new Error("USB에 쓸 수 없습니다"))
    .mockResolvedValueOnce(true);
  vi.mocked(abortHandover)
    .mockRejectedValueOnce(new Error("돌아가지 못했습니다"))
    .mockResolvedValueOnce(undefined);

  renderWithQuery(<HandingOverPage />);
  expect(await screen.findByText(/회원 50명/)).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "넘기기 파일 저장" }));
  let errorModal = await screen.findByRole("alertdialog", {
    name: "넘기기 파일 저장 실패",
  });
  expect(
    within(errorModal).getByText("USB에 쓸 수 없습니다"),
  ).toBeInTheDocument();
  await user.click(within(errorModal).getByRole("button", { name: "확인" }));
  await user.click(screen.getByRole("button", { name: "넘기기 파일 저장" }));
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

  await user.click(
    screen.getByRole("button", { name: "넘기지 않고 돌아가기" }),
  );
  errorModal = await screen.findByRole("alertdialog", {
    name: "호스트 넘기기 취소 실패",
  });
  expect(
    within(errorModal).getByText("돌아가지 못했습니다"),
  ).toBeInTheDocument();
  await user.click(within(errorModal).getByRole("button", { name: "확인" }));
  await user.click(
    screen.getByRole("button", { name: "넘기지 않고 돌아가기" }),
  );
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
});

test("HandedOverPage는 넘기기 취소 대화상자와 접속 모드 전환 확인 창을 연다", async () => {
  const user = userEvent.setup();
  vi.mocked(handedOverAdmins).mockResolvedValue([{ id: 1, name: "관리자1" }]);
  vi.mocked(cancelHandover).mockResolvedValue(undefined);
  vi.mocked(changeRunMode).mockResolvedValue(undefined);

  renderWithQuery(<HandedOverPage />);

  await user.click(
    screen.getByRole("button", {
      name: "호스트 넘기기 취소 (관리자 PIN 필요)",
    }),
  );
  expect(await screen.findByText("관리자1")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "취소하고 다시 켜기" }));
  expect(screen.getByLabelText("PIN")).toHaveAttribute("aria-invalid", "true");
  await user.click(screen.getByRole("button", { name: "그만두기" }));

  await user.click(
    screen.getByRole("button", { name: "새 호스트에 접속하기" }),
  );
  expect(
    screen.getByRole("dialog", {
      name: "이 PC를 다른 PC에 접속하는 모드로 바꿀까요?",
    }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "바꾸고 다시 켜기" }));
  expect(changeRunMode).toHaveBeenCalledWith("remote");
});

test("TakeOverPage는 파일을 고르면 미리보기와 관리자 PIN을 보여 주고 넘겨받기를 실행한다", async () => {
  const user = userEvent.setup();
  vi.mocked(pickHandoverFile).mockResolvedValue("/usb/handover.bmaru");
  vi.mocked(previewTakeOver).mockResolvedValue({
    termNames: ["2026년 4분기"],
    memberCount: 50,
    applicationCount: 120,
    admins: [{ id: 1, name: "관리자1" }],
  });
  vi.mocked(takeOver).mockResolvedValue(undefined);

  renderWithQuery(<TakeOverPage onBack={() => {}} />);

  await user.click(screen.getByRole("button", { name: "넘기기 파일 고르기" }));
  expect(await screen.findByText("관리자1")).toBeInTheDocument();

  await user.click(screen.getByText("관리자1"));
  await user.type(screen.getByLabelText("PIN"), "123456");
  await user.click(
    screen.getByRole("button", { name: "이 파일로 호스트 시작" }),
  );
  expect(takeOver).toHaveBeenCalledWith("/usb/handover.bmaru", 1, "123456");
});
