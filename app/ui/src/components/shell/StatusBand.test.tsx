import { useState } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { StatusBandList, type StatusBandItem } from "./StatusBand";

test("연결 끊김은 닫기 버튼 없이, 기기 승인 요청과 백업 실패는 확인하기·닫기 버튼과 함께 쌓아 그린다", async () => {
  const user = userEvent.setup();
  const onCheckDevice = vi.fn();
  const onDismissDevice = vi.fn();
  const onCheckBackup = vi.fn();
  const onDismissBackup = vi.fn();

  render(
    <StatusBandList
      items={[
        {
          id: "connection-lost",
          tone: "error",
          label: "연결 끊김",
          message: "호스트와 연결이 끊겼습니다.",
        },
        {
          id: "device-requests",
          tone: "info",
          label: "기기 승인 요청",
          message: "승인을 기다리는 기기가 2대 있습니다.",
          actionLabel: "확인하기",
          onAction: onCheckDevice,
          onDismiss: onDismissDevice,
        },
        {
          id: "backup-failure",
          tone: "error",
          label: "백업 실패",
          message: "최근 하루 한 번에 실패했습니다.",
          actionLabel: "확인하기",
          onAction: onCheckBackup,
          onDismiss: onDismissBackup,
        },
      ]}
    />,
  );

  const alerts = screen.getAllByRole("alert");
  expect(alerts).toHaveLength(2);
  expect(alerts[0]).toHaveTextContent("연결 끊김호스트와 연결이 끊겼습니다.");
  expect(within(alerts[0]).queryByRole("button")).not.toBeInTheDocument();

  const infoBand = screen.getByRole("status");
  expect(infoBand).toHaveTextContent(
    "기기 승인 요청승인을 기다리는 기기가 2대 있습니다.",
  );
  await user.click(within(infoBand).getByRole("button", { name: "확인하기" }));
  await user.click(within(infoBand).getByRole("button", { name: "닫기" }));
  expect(onCheckDevice).toHaveBeenCalledTimes(1);
  expect(onDismissDevice).toHaveBeenCalledTimes(1);

  await user.click(within(alerts[1]).getByRole("button", { name: "확인하기" }));
  await user.click(within(alerts[1]).getByRole("button", { name: "닫기" }));
  expect(onCheckBackup).toHaveBeenCalledTimes(1);
  expect(onDismissBackup).toHaveBeenCalledTimes(1);
});

test("표시할 상태 띠가 없으면 DOM을 만들지 않는다", () => {
  const { container } = render(<StatusBandList items={[]} />);
  expect(container).toBeEmptyDOMElement();
});

test("키보드로 띠를 닫으면 다음 띠의 버튼으로, 다음 띠가 없으면 본문 제목으로 초점을 옮긴다", async () => {
  const user = userEvent.setup();

  function DismissHarness() {
    const [hidden, setHidden] = useState<string[]>([]);
    const all: StatusBandItem[] = [
      {
        id: "device-requests",
        tone: "info",
        label: "기기 승인 요청",
        message: "승인을 기다리는 기기가 1대 있습니다.",
        actionLabel: "확인하기",
        onAction: () => undefined,
        onDismiss: () => setHidden((prev) => [...prev, "device-requests"]),
      },
      {
        id: "backup-failure",
        tone: "error",
        label: "백업 실패",
        message: "최근 백업을 하지 못했습니다. 백업 상태를 확인해 주세요.",
        actionLabel: "확인하기",
        onAction: () => undefined,
        onDismiss: () => setHidden((prev) => [...prev, "backup-failure"]),
      },
    ];
    return (
      <div>
        <h1 tabIndex={-1}>신청</h1>
        <StatusBandList
          items={all.filter((item) => !hidden.includes(item.id))}
        />
      </div>
    );
  }

  render(<DismissHarness />);

  const requestBand = screen.getByRole("status");
  const firstClose = within(requestBand).getByRole("button", { name: "닫기" });
  firstClose.focus();
  await user.keyboard("{Enter}");

  // 다음 띠(백업 실패)의 첫 버튼으로 초점이 이동한다
  const backupBand = screen.getByRole("alert");
  await waitFor(() =>
    expect(
      within(backupBand).getByRole("button", { name: "확인하기" }),
    ).toHaveFocus(),
  );

  // 마지막 띠를 키보드로 닫으면 본문 제목(h1)으로 초점이 이동한다
  const lastClose = within(backupBand).getByRole("button", { name: "닫기" });
  lastClose.focus();
  await user.keyboard("{Enter}");
  await waitFor(() =>
    expect(screen.getByRole("heading", { name: "신청" })).toHaveFocus(),
  );
});
