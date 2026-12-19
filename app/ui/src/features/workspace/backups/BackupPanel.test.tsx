import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToastProvider } from "../../../components/overlay/ToastProvider";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { restartApp } from "../../../api/appCommands";
import { startHandover } from "../../gate/handover";
import {
  createBackup,
  listBackups,
  prepareRestore,
  previewRestore,
  setSecondLocation,
} from "./api";
import { BackupPanel } from "./BackupPanel";

vi.mock("../../../api/appCommands", () => ({
  pickBackupFile: vi.fn(),
  restartApp: vi.fn(),
}));

vi.mock("./api", () => ({
  listBackups: vi.fn(),
  createBackup: vi.fn(),
  previewRestore: vi.fn(),
  prepareRestore: vi.fn(),
  setSecondLocation: vi.fn(),
}));

vi.mock("../../gate/handover/api", () => ({
  startHandover: vi.fn(),
}));

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>{ui}</ToastProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(restartApp).mockResolvedValue(undefined);
  vi.mocked(listBackups).mockResolvedValue({
    items: [
      {
        fileName: "manual-2026-06-01.db",
        takenAt: "2026-06-01T10:00:00",
        kind: "manual",
        courseId: null,
        courseName: null,
        size: 1024 * 64,
      },
    ],
    lastFailure: null,
    lastRestore: null,
    secondLocation: {
      path: null,
      reachable: false,
      lastCopiedAt: null,
      changeable: true,
    },
  });
  vi.mocked(createBackup).mockResolvedValue({
    fileName: "manual-2026-06-02.db",
    takenAt: "2026-06-02T11:00:00",
    kind: "manual",
    courseId: null,
    courseName: null,
    size: 1024 * 64,
  });
  vi.mocked(previewRestore).mockResolvedValue({
    takenAt: "2026-06-01T10:00:00",
    kind: "manual",
    termNames: ["2026년 2학기"],
    memberCount: 12,
    applicationCount: 30,
  });
  vi.mocked(prepareRestore).mockResolvedValue(undefined);
  vi.mocked(setSecondLocation).mockResolvedValue({
    path: null,
    reachable: false,
    lastCopiedAt: null,
    changeable: true,
  });
  vi.mocked(startHandover).mockResolvedValue(undefined);
});

test("백업 탭에서 지금 백업 만들기, 복원 확인 대화상자, 호스트 넘기기 PIN 확인이 동작한다", async () => {
  const user = userEvent.setup();
  renderWithQuery(<BackupPanel />);

  expect(await screen.findByText("64.0 KB")).toBeInTheDocument();
  expect(
    screen.getByText(/자동 백업 정상 · 최근 백업: 2026-06-01 10:00/),
  ).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "지금 백업 만들기" }));
  expect(createBackup).toHaveBeenCalledTimes(1);
  expect(await screen.findByRole("status")).toHaveTextContent(
    "백업 완료 2026-06-02 11:00",
  );

  await user.click(screen.getByRole("button", { name: /백업으로 복원/ }));
  const restoreDialog = await screen.findByRole("dialog", {
    name: "이 백업으로 되돌릴까요?",
  });
  expect(within(restoreDialog).getByRole("alert")).toHaveTextContent(
    "직원 계정과 PIN도 백업 때로 돌아갑니다. 되돌린 뒤 직원 목록을 확인해 주세요.",
  );
  expect(
    within(restoreDialog).getByRole("button", { name: "취소" }),
  ).toHaveFocus();
  await user.click(within(restoreDialog).getByRole("button", { name: "취소" }));

  await user.click(screen.getByRole("button", { name: "호스트 넘기기" }));
  const handoverDialog = screen.getByRole("dialog", {
    name: "이 PC의 호스트를 다른 PC로 넘길까요?",
  });
  await user.click(
    within(handoverDialog).getByRole("button", { name: "넘기기 시작" }),
  );
  expect(startHandover).not.toHaveBeenCalled();
  expect(
    within(handoverDialog).getByText("PIN을 넣어 주세요"),
  ).toBeInTheDocument();

  await user.type(within(handoverDialog).getByLabelText("내 PIN"), "123456");
  await user.click(
    within(handoverDialog).getByRole("button", { name: "넘기기 시작" }),
  );
  expect(startHandover).toHaveBeenCalledWith("123456");
  expect(restartApp).toHaveBeenCalledTimes(1);
});

test("백업 만들기 실패는 오류 토스트로 띄우고, 같은 작업을 다시 시도하면 앞 실패 토스트를 지운다", async () => {
  const user = userEvent.setup();
  vi.mocked(createBackup)
    .mockRejectedValueOnce(new Error("디스크 공간이 부족합니다"))
    .mockResolvedValueOnce({
      fileName: "manual-2026-06-02.db",
      takenAt: "2026-06-02T11:00:00",
      kind: "manual",
      courseId: null,
      courseName: null,
      size: 1024 * 64,
    });

  renderWithQuery(<BackupPanel />);
  expect(await screen.findByText("64.0 KB")).toBeInTheDocument();

  const alertRegion = screen.getByRole("alert");
  await user.click(screen.getByRole("button", { name: "지금 백업 만들기" }));
  expect(await within(alertRegion).findByText("백업 실패")).toBeInTheDocument();
  expect(alertRegion).toHaveTextContent("백업 실패 디스크 공간이 부족합니다");

  // 호스트 넘기기 창을 열기만 해서는 앞 백업 실패 토스트가 사라지지 않는다
  await user.click(screen.getByRole("button", { name: "호스트 넘기기" }));
  await user.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "그만두기",
    }),
  );
  expect(alertRegion).toHaveTextContent("백업 실패 디스크 공간이 부족합니다");

  // 같은 작업(지금 백업 만들기)을 다시 시도하면 앞 실패가 지워지고 성공 토스트가 뜬다
  await user.click(screen.getByRole("button", { name: "지금 백업 만들기" }));
  expect(
    await within(screen.getByRole("status")).findByText("백업 완료"),
  ).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent(
    "백업 완료 2026-06-02 11:00",
  );
  expect(alertRegion).toBeEmptyDOMElement();
});

test("두 번째 위치 변경과 복원 미리보기 실패도 2번 오류 토스트를 띄우고 재시도하면 지운다", async () => {
  const user = userEvent.setup();
  vi.mocked(listBackups).mockResolvedValue({
    items: [
      {
        fileName: "manual-2026-06-01.db",
        takenAt: "2026-06-01T10:00:00",
        kind: "manual",
        courseId: null,
        courseName: null,
        size: 1024 * 64,
      },
    ],
    lastFailure: null,
    lastRestore: null,
    secondLocation: {
      path: "D:\\backups",
      reachable: true,
      lastCopiedAt: "2026-06-01T10:00:00",
      changeable: true,
    },
  });
  vi.mocked(setSecondLocation)
    .mockRejectedValueOnce(new Error("두 번째 위치를 바꾸지 못했습니다"))
    .mockResolvedValueOnce({
      path: null,
      reachable: false,
      lastCopiedAt: null,
      changeable: true,
    });
  vi.mocked(previewRestore)
    .mockRejectedValueOnce(new Error("백업 파일을 읽지 못했습니다"))
    .mockResolvedValueOnce({
      takenAt: "2026-06-01T10:00:00",
      kind: "manual",
      termNames: ["2026년 2학기"],
      memberCount: 12,
      applicationCount: 30,
    });

  renderWithQuery(<BackupPanel />);
  expect(await screen.findByText("64.0 KB")).toBeInTheDocument();

  const toastRegion = screen.getByRole("region", { name: "알림" });
  const alertRegion = within(toastRegion).getByRole("alert");
  const statusRegion = within(toastRegion).getByRole("status");

  // 두 번째 위치 끄기 실패 -> 재시도 성공 시 앞 실패 지워짐
  await user.click(screen.getByRole("button", { name: "끄기" }));
  expect(
    await within(alertRegion).findByText("두 번째 위치 변경 실패"),
  ).toBeInTheDocument();
  expect(alertRegion).toHaveTextContent(
    "두 번째 위치 변경 실패 두 번째 위치를 바꾸지 못했습니다",
  );
  expect(
    within(alertRegion).getByRole("button", { name: "닫기" }),
  ).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "끄기" }));
  expect(
    await within(statusRegion).findByText("두 번째 위치 끔"),
  ).toBeInTheDocument();
  expect(alertRegion).toBeEmptyDOMElement();

  // 복원 미리보기 실패 -> 재시도 성공 시 앞 실패 지워짐
  await user.click(screen.getByRole("button", { name: /백업으로 복원/ }));
  expect(
    await within(alertRegion).findByText("백업 확인 실패"),
  ).toBeInTheDocument();
  expect(alertRegion).toHaveTextContent(
    "백업 확인 실패 백업 파일을 읽지 못했습니다",
  );

  await user.click(screen.getByRole("button", { name: /백업으로 복원/ }));
  expect(
    await screen.findByRole("dialog", { name: "이 백업으로 되돌릴까요?" }),
  ).toBeInTheDocument();
  expect(alertRegion).toBeEmptyDOMElement();
});
