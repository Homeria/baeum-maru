import { afterEach, describe, expect, test, vi } from "vitest";
import {
  clearDeviceRequest,
  connectHost,
  requestDeviceApproval,
  saveHostAddress,
} from "./api";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

describe("접속 설정 앱 명령", () => {
  afterEach(() => {
    invoke.mockReset();
  });

  test("주소 저장, 통로 연결, 승인 요청, 기기 증표 비우기를 앱에 맡긴다", async () => {
    invoke
      .mockResolvedValueOnce("192.168.0.12")
      .mockResolvedValueOnce("connected")
      .mockResolvedValue(undefined);

    expect(await saveHostAddress("http://192.168.0.12")).toBe("192.168.0.12");
    expect(await connectHost()).toBe("connected");
    await requestDeviceApproval("접수 노트북");
    await clearDeviceRequest();

    expect(invoke).toHaveBeenNthCalledWith(1, "save_host_address", {
      address: "http://192.168.0.12",
    });
    expect(invoke).toHaveBeenNthCalledWith(2, "connect_host");
    expect(invoke).toHaveBeenNthCalledWith(3, "request_device_approval", {
      name: "접수 노트북",
    });
    expect(invoke).toHaveBeenNthCalledWith(4, "clear_device_request");
  });

  test("앱이 보낸 실패 문장을 그대로 오류로 던진다", async () => {
    invoke.mockRejectedValue("호스트 주소를 넣어 주세요");

    await expect(saveHostAddress(" ")).rejects.toThrow(
      "호스트 주소를 넣어 주세요",
    );
  });
});
