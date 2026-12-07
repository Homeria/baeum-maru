import { getJson, patchJson, postJson } from "../../../api/client";
import type { OrganizationRequest } from "../../../api/generated/OrganizationRequest";
import type { OrganizationResponse } from "../../../api/generated/OrganizationResponse";
import type { SetupRequest } from "../../../api/generated/SetupRequest";
import type { SetupResponse } from "../../../api/generated/SetupResponse";
import type { SetupStatusResponse } from "../../../api/generated/SetupStatusResponse";

/** 처음 설정이 필요한지 묻는다. 직원이 하나도 없으면 필요하다. */
export function fetchSetupStatus(): Promise<SetupStatusResponse> {
  return getJson<SetupStatusResponse>("/api/setup");
}

/** 첫 관리자를 만들고 복구 코드를 받는다 (BR-K11). 복구 코드는 이때 한 번만 온다. */
export function setup(request: SetupRequest): Promise<SetupResponse> {
  return postJson<SetupResponse>("/api/setup", request);
}

/** 기관 이름을 고친다 (BR-O1, 관리자 전용). */
export function updateOrganization(
  request: OrganizationRequest,
): Promise<OrganizationResponse> {
  return patchJson<OrganizationResponse>("/api/organization", request);
}
