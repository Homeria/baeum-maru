import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import {
  forgetHost,
  remoteSettings,
  requestDeviceApproval,
  saveHostAddress,
} from "./api";
import { approvalStatus } from "./approvalApi";
import { checkConnection } from "./connection";
import { RemoteGate } from "./RemoteGate";

vi.mock("./api", () => ({
  remoteSettings: vi.fn(),
  saveHostAddress: vi.fn(),
  requestDeviceApproval: vi.fn(),
  clearDeviceRequest: vi.fn().mockResolvedValue(undefined),
  forgetHost: vi.fn().mockResolvedValue(undefined),
  rememberApproved: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("./approvalApi", () => ({
  approvalStatus: vi.fn(),
}));

vi.mock("./connection", () => ({
  checkConnection: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(forgetHost).mockResolvedValue(undefined);
});

function renderWithQuery(ui: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

test("기억한 호스트 주소가 없으면 주소 입력 폼을 보여 주고 연결 시 저장한다", async () => {
  const user = userEvent.setup();
  vi.mocked(remoteSettings).mockResolvedValue({
    hostAddress: null,
    deviceToken: null,
    approvalCode: null,
    computerName: "접수 노트북",
    approvedOnce: false,
  });
  vi.mocked(saveHostAddress).mockResolvedValue("192.168.0.12");

  renderWithQuery(
    <RemoteGate leftoverData={false}>
      <p>로그인 화면</p>
    </RemoteGate>,
  );

  const input = await screen.findByLabelText("호스트 주소");
  await user.type(input, "192.168.0.12");
  await user.click(screen.getByRole("button", { name: "연결" }));

  expect(saveHostAddress).toHaveBeenCalledWith(
    "192.168.0.12",
    expect.anything(),
  );
});

test("호스트에 연결하지 못하면 오류 배너를 보여 주고 주소 다시 입력으로 전환한다", async () => {
  const user = userEvent.setup();
  vi.mocked(remoteSettings).mockResolvedValue({
    hostAddress: "192.168.0.12",
    deviceToken: "tok",
    approvalCode: null,
    computerName: "접수 노트북",
    approvedOnce: true,
  });
  vi.mocked(checkConnection).mockResolvedValue({ kind: "unreachable" });

  renderWithQuery(
    <RemoteGate leftoverData={false}>
      <p>로그인 화면</p>
    </RemoteGate>,
  );

  expect(await screen.findByRole("alert")).toHaveTextContent("192.168.0.12");
  await user.click(screen.getByRole("button", { name: "주소 다시 입력" }));
  expect(screen.getByLabelText("호스트 주소")).toHaveValue("192.168.0.12");
});

test("승인 대기 상태에서는 승인 번호와 남은 시간을 보여 주고, 준비되면 children을 렌더링한다", async () => {
  vi.mocked(remoteSettings).mockResolvedValue({
    hostAddress: "192.168.0.12",
    deviceToken: "tok",
    approvalCode: "482917",
    computerName: "접수 노트북",
    approvedOnce: false,
  });
  vi.mocked(checkConnection).mockResolvedValue({ kind: "waiting" });
  vi.mocked(approvalStatus).mockResolvedValue({
    status: "pending",
    remainingSeconds: 272,
  });

  const { unmount } = renderWithQuery(
    <RemoteGate leftoverData={false}>
      <p>로그인 화면</p>
    </RemoteGate>,
  );

  expect(await screen.findByText("482 917")).toBeInTheDocument();
  expect(
    screen.getByText(/호스트 PC \[기기·백업 > 기기\] 화면에 뜬 승인 번호와/),
  ).toBeInTheDocument();
  expect(
    await screen.findByText("남은 시간 4분 32초 (5분 유효)"),
  ).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("승인을 기다리는 중…");
  expect(
    screen.getByRole("button", { name: "주소 다시 넣기" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "승인 상태 확인" }),
  ).toBeInTheDocument();
  unmount();

  vi.mocked(checkConnection).mockResolvedValue({ kind: "ready" });
  renderWithQuery(
    <RemoteGate leftoverData={false}>
      <p>로그인 화면</p>
    </RemoteGate>,
  );
  expect(await screen.findByText("로그인 화면")).toBeInTheDocument();
});

test("BR-K18 다른 인증서의 호스트에서는 안내를 띄우고, 주소와 증표가 그대로여도 새로 승인 요청 시 연결을 다시 확인한다", async () => {
  const user = userEvent.setup();
  vi.mocked(remoteSettings).mockResolvedValue({
    hostAddress: "192.168.0.12",
    deviceToken: null,
    approvalCode: null,
    computerName: "접수 노트북",
    approvedOnce: true,
  });
  vi.mocked(checkConnection)
    .mockResolvedValueOnce({ kind: "otherCertificate" })
    .mockResolvedValueOnce({ kind: "request" });

  renderWithQuery(
    <RemoteGate leftoverData={false}>
      <p>로그인 화면</p>
    </RemoteGate>,
  );

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "이 주소의 호스트 PC(192.168.0.12)는 승인받은 호스트 PC가 아닙니다.",
  );
  expect(
    screen.getByRole("button", { name: "주소 다시 입력" }),
  ).toBeInTheDocument();

  await user.click(
    screen.getByRole("button", { name: "이 호스트에 새로 승인 요청" }),
  );

  expect(forgetHost).toHaveBeenCalledOnce();
  expect(
    await screen.findByRole("button", { name: "승인 요청" }),
  ).toBeInTheDocument();
  expect(checkConnection).toHaveBeenCalledTimes(2);
});

test("연결 오류가 나면 오류 문장을 보여 주고, 다시 시도와 같은 주소 재저장 뒤에도 연결을 다시 확인한다", async () => {
  const user = userEvent.setup();
  vi.mocked(remoteSettings).mockResolvedValue({
    hostAddress: "192.168.0.12",
    deviceToken: null,
    approvalCode: null,
    computerName: "접수 노트북",
    approvedOnce: false,
  });
  vi.mocked(saveHostAddress).mockResolvedValue("192.168.0.12");
  vi.mocked(checkConnection)
    .mockRejectedValueOnce(
      new Error("다른 프로그램이 포트 47800을 쓰고 있을 수 있습니다"),
    )
    .mockResolvedValueOnce({ kind: "unreachable" })
    .mockResolvedValueOnce({ kind: "request" });

  renderWithQuery(
    <RemoteGate leftoverData={false}>
      <p>로그인 화면</p>
    </RemoteGate>,
  );

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "다른 프로그램이 포트 47800을 쓰고 있을 수 있습니다",
  );

  await user.click(screen.getByRole("button", { name: "다시 시도" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("192.168.0.12");
  expect(checkConnection).toHaveBeenCalledTimes(2);

  await user.click(screen.getByRole("button", { name: "주소 다시 입력" }));
  await user.click(screen.getByRole("button", { name: "연결" }));

  expect(
    await screen.findByRole("button", { name: "승인 요청" }),
  ).toBeInTheDocument();
  expect(checkConnection).toHaveBeenCalledTimes(3);
});

test("승인 요청은 앱 명령 하나만 부르고, 실패하면 문장을 보여 주며 성공하면 설정을 다시 읽는다", async () => {
  const user = userEvent.setup();
  vi.mocked(remoteSettings)
    .mockResolvedValueOnce({
      hostAddress: "192.168.0.12",
      deviceToken: null,
      approvalCode: null,
      computerName: "접수 노트북",
      approvedOnce: false,
    })
    .mockResolvedValueOnce({
      hostAddress: "192.168.0.12",
      deviceToken: "new-tok",
      approvalCode: "654321",
      computerName: "접수 노트북",
      approvedOnce: false,
    });
  vi.mocked(checkConnection)
    .mockResolvedValueOnce({ kind: "request" })
    .mockResolvedValueOnce({ kind: "waiting" });
  vi.mocked(requestDeviceApproval)
    .mockRejectedValueOnce(new Error("기기 이름을 입력해 주세요"))
    .mockResolvedValueOnce(undefined);
  vi.mocked(approvalStatus).mockResolvedValue({
    status: "pending",
    remainingSeconds: 300,
  });

  renderWithQuery(
    <RemoteGate leftoverData={false}>
      <p>로그인 화면</p>
    </RemoteGate>,
  );

  await user.click(await screen.findByRole("button", { name: "승인 요청" }));
  expect(requestDeviceApproval).toHaveBeenCalledWith("접수 노트북");
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "기기 이름을 입력해 주세요",
  );

  await user.click(screen.getByRole("button", { name: "승인 요청" }));
  expect(await screen.findByText("654 321")).toBeInTheDocument();
  await waitFor(() => {
    expect(remoteSettings).toHaveBeenCalledTimes(2);
  });
});
