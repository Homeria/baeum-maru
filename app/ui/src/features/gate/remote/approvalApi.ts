import { getJson } from "../../../api/client";
import type { ApprovalStatusResponse } from "../../../api/generated/ApprovalStatusResponse";

/** 요청에 실린 기기 증표의 승인 요청 상태. */
export function approvalStatus(): Promise<ApprovalStatusResponse> {
  return getJson<ApprovalStatusResponse>("/api/approval/status");
}
