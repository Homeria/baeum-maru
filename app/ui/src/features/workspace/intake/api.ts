import { postJson } from "../../../api/client";
import type { IntakeRequest } from "../../../api/generated/IntakeRequest";
import type { IntakeResponse } from "../../../api/generated/IntakeResponse";

/**
 * 새 회원 등록과 신청 여러 건을 한 트랜잭션으로 저장한다.
 *
 * 회원 입력이 틀리거나(422) 회원번호가 겹치면(409) 아무것도 저장하지 않는다.
 * 신청 규칙을 어기면 `RULES_BROKEN` 오류의 `violations`에 어긴 규칙이 모두 온다(BR-A5).
 */
export function submitIntake(
  termId: number,
  request: IntakeRequest,
): Promise<IntakeResponse> {
  return postJson<IntakeResponse>(`/api/terms/${termId}/intakes`, request);
}
