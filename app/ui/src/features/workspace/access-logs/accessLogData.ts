import type { AccessEventCode } from "../../../api/generated/AccessEventCode";
import type { StatusPillTone } from "../../../components/ui/StatusPill";

/** 접속 기록에 남은 일의 화면 이름. */
export const ACCESS_EVENT_LABELS: Record<AccessEventCode, string> = {
  login: "로그인",
  login_failed: "로그인 실패",
  logout: "로그아웃",
  unlock_failed: "잠금 풀기 실패",
  recovery_used: "복구 코드 사용",
  restore: "복원",
  device_approved: "기기 승인",
  device_rejected: "기기 거절",
  device_revoked: "기기 승인 취소",
  device_approval_failed: "기기 승인 실패",
  run_mode_changed: "실행 모드 바꾸기",
  handover: "호스트 넘기기",
  handover_canceled: "넘기기 취소",
  take_over: "넘겨받기",
};

/** 실패라서 눈에 띄게 보여 줄 일. */
export function isFailure(event: AccessEventCode): boolean {
  return (
    event === "login_failed" ||
    event === "unlock_failed" ||
    event === "device_approval_failed"
  );
}

/** 접속 기록 종류별 배지 색 성격. */
export function accessEventTone(event: AccessEventCode): StatusPillTone {
  if (isFailure(event)) {
    return "bad";
  }
  if (event === "login") {
    return "ok";
  }
  if (
    event === "device_approved" ||
    event === "restore" ||
    event === "take_over"
  ) {
    return "primary";
  }
  return "neutral";
}
