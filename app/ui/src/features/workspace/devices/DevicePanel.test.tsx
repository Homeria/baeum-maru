import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToastProvider } from "../../../components/overlay/ToastProvider";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { useIsHostPc } from "../../gate/run-mode";
import {
  approveDevice,
  hostAddress,
  listDeviceRequests,
  listDevices,
  rejectDevice,
  revokeDevice,
} from "./api";
import { DevicePanel } from "./DevicePanel";
import { useOpenRequestCount } from "./useOpenRequestCount";

vi.mock("../../gate/run-mode/useRunMode", () => ({
  useIsHostPc: vi.fn(),
}));

vi.mock("./api", () => ({
  hostAddress: vi.fn(),
  listDeviceRequests: vi.fn(),
  approveDevice: vi.fn(),
  rejectDevice: vi.fn(),
  listDevices: vi.fn(),
  revokeDevice: vi.fn(),
}));

vi.mock("./useOpenRequestCount", () => ({
  useOpenRequestCount: vi.fn(),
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
  vi.mocked(useIsHostPc).mockReturnValue(true);
  vi.mocked(useOpenRequestCount).mockReturnValue(1);
  vi.mocked(hostAddress).mockResolvedValue("192.168.0.10:41234");
  vi.mocked(listDeviceRequests).mockResolvedValue({
    items: [
      {
        id: 5,
        name: "접수 노트북",
        code: "123456",
        requestedAt: "2026-06-01T01:00:00Z",
      },
    ],
  });
  vi.mocked(approveDevice).mockResolvedValue(undefined);
  vi.mocked(rejectDevice).mockResolvedValue(undefined);
  vi.mocked(listDevices).mockResolvedValue({
    items: [
      {
        id: 8,
        name: "상담실 PC",
        approvedAt: "2026-05-20T01:00:00Z",
        approvedBy: "관리자1",
      },
    ],
  });
  vi.mocked(revokeDevice).mockResolvedValue(undefined);
});

test("기기 탭에서 주소 복사, 승인 대기 기기 승인, 승인 취소 확인 대화상자가 동작한다", async () => {
  const user = userEvent.setup();
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
  renderWithQuery(<DevicePanel />);

  expect(await screen.findByText("192.168.0.10:41234")).toBeInTheDocument();
  expect(screen.getByText("123 456")).toBeInTheDocument();
  expect(
    screen.getByText(
      "상대 화면의 승인 번호와 같은지 확인하세요. 다르면 거절해 주세요.",
    ),
  ).toBeInTheDocument();
  expect(screen.getByText("승인 대기 1대")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "주소 복사" }));
  expect(writeText).toHaveBeenCalledWith("192.168.0.10:41234");

  await user.type(screen.getByLabelText("관리자 PIN"), "123456");
  await user.click(screen.getByRole("button", { name: "기기 승인" }));
  expect(approveDevice).toHaveBeenCalledWith(5, "123456");
  expect(await screen.findByRole("status")).toHaveTextContent(
    "접수 노트북을(를) 승인했습니다",
  );

  await user.click(screen.getByRole("button", { name: "승인 취소" }));
  const confirm = screen.getByRole("dialog", {
    name: "상담실 PC의 승인을 취소할까요?",
  });
  expect(within(confirm).getByRole("button", { name: "취소" })).toHaveFocus();
  await user.click(within(confirm).getByRole("button", { name: "승인 취소" }));

  expect(revokeDevice).toHaveBeenCalledWith(8);
  expect(await screen.findByRole("status")).toHaveTextContent(
    "상담실 PC의 승인을 취소했습니다",
  );
});
