import { describe, expect, test } from "vitest";
import { accessEventTone, isFailure } from "./accessLogData";

describe("isFailure", () => {
  test("로그인, 잠금 풀기, 기기 승인의 PIN 실패만", () => {
    expect(isFailure("login_failed")).toBe(true);
    expect(isFailure("unlock_failed")).toBe(true);
    expect(isFailure("device_approval_failed")).toBe(true);
    expect(isFailure("device_rejected")).toBe(false);
    expect(isFailure("login")).toBe(false);
    expect(isFailure("recovery_used")).toBe(false);
  });
});

describe("accessEventTone", () => {
  test("로그인은 ok, 실패는 bad, 기기 승인은 primary, 로그아웃은 neutral", () => {
    expect(accessEventTone("login")).toBe("ok");
    expect(accessEventTone("login_failed")).toBe("bad");
    expect(accessEventTone("device_approved")).toBe("primary");
    expect(accessEventTone("logout")).toBe("neutral");
  });
});
