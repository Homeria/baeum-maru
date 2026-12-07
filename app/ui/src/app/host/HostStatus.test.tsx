import { render, screen } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { useIsHostPc } from "../../features/gate/run-mode";
import { HostStatus } from "./HostStatus";
import { useHostVersion } from "./useHostVersion";

vi.mock("../../features/gate/run-mode", () => ({
  useIsHostPc: vi.fn(),
}));

vi.mock("./useHostVersion", () => ({
  useHostVersion: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

test("호스트 PC와 접속 PC의 정상 연결 표기를 구분한다", () => {
  vi.mocked(useHostVersion).mockReturnValue({
    data: { hostVersion: "0.9.0", compatible: true },
    isPending: false,
    isError: false,
  } as ReturnType<typeof useHostVersion>);

  vi.mocked(useIsHostPc).mockReturnValue(true);
  const { rerender } = render(<HostStatus connection="open" />);
  expect(screen.getByText("호스트 PC · 0.9.0")).toBeInTheDocument();

  vi.mocked(useIsHostPc).mockReturnValue(false);
  rerender(<HostStatus connection="open" />);
  expect(screen.getByText("호스트에 연결됨 · 0.9.0")).toBeInTheDocument();
});

test("연결 끊김·오류·버전 불일치·확인 중 상태를 표시한다", () => {
  vi.mocked(useIsHostPc).mockReturnValue(false);
  vi.mocked(useHostVersion).mockReturnValue({
    data: { hostVersion: "0.9.0", compatible: true },
    isPending: false,
    isError: false,
  } as ReturnType<typeof useHostVersion>);

  const { rerender } = render(<HostStatus connection="lost" />);
  expect(screen.getByText("호스트 연결 끊김")).toBeInTheDocument();

  vi.mocked(useHostVersion).mockReturnValue({
    data: undefined,
    isPending: true,
    isError: false,
  } as ReturnType<typeof useHostVersion>);
  rerender(<HostStatus connection="open" />);
  expect(screen.getByText("호스트 확인 중")).toBeInTheDocument();

  vi.mocked(useHostVersion).mockReturnValue({
    data: { hostVersion: "2.0.0", compatible: false },
    isPending: false,
    isError: false,
  } as ReturnType<typeof useHostVersion>);
  rerender(<HostStatus connection="open" />);
  expect(screen.getByText(/버전 불일치.*호스트 2\.0\.0/)).toBeInTheDocument();
});
