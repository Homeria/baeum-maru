import type { HostCheckResponse } from "../../../api/generated/HostCheckResponse";
import type { HostConnectionResponse } from "../../../api/generated/HostConnectionResponse";
import type { RemoteSettingsResponse } from "../../../api/generated/RemoteSettingsResponse";
import { invokeCommand } from "../../../api/appCommands";

/** 접속 모드(ADR 0021)에서 이 PC가 기억한 호스트 주소와 기기 증표. 앱에 묻는다. */
export function remoteSettings(): Promise<RemoteSettingsResponse> {
  return invokeCommand<RemoteSettingsResponse>("remote_settings");
}

/** 호스트 주소를 기억한다. 앱이 다듬은 주소(예: `http://` 뗌)를 돌려준다. */
export function saveHostAddress(address: string): Promise<string> {
  return invokeCommand<string>("save_host_address", { address });
}

/** 기억한 주소의 호스트에 암호화 통로를 잇는다(BR-K18, ADR 0029). */
export function connectHost(): Promise<HostConnectionResponse> {
  return invokeCommand<HostConnectionResponse>("connect_host");
}

/** 이어진 호스트에 이 PC의 승인을 요청한다(BR-K15, BR-K18). 앱이 증표·번호·인증서를 기억한다. */
export function requestDeviceApproval(name: string): Promise<void> {
  return invokeCommand<void>("request_device_approval", { name });
}

/** 기기 증표와 승인 번호, 호스트 인증서 지문을 버린다. 거절·만료되었거나 승인을 취소당했을 때. */
export function clearDeviceRequest(): Promise<void> {
  return invokeCommand<void>("clear_device_request");
}

/** 승인받아 호스트에 이어졌다고 기억한다. 이 뒤로는 호스트로 바꿀 때 관리자 PIN이 필요하다. */
export function rememberApproved(): Promise<void> {
  return invokeCommand<void>("remember_approved");
}

/** 만난 호스트를 이 PC가 기억한 호스트와 견준다(BR-H5). 기억하지는 않는다. */
export function checkHostIdentity(
  bundleId: string,
  generation: number,
): Promise<HostCheckResponse> {
  return invokeCommand<HostCheckResponse>("check_host_identity", {
    bundleId,
    generation,
  });
}

/** 승인받아 이어진 호스트를 기억한다(BR-H5). 붙지 않을 호스트면 앱이 거절한다. */
export function rememberHostIdentity(
  bundleId: string,
  generation: number,
): Promise<void> {
  return invokeCommand<void>("remember_host_identity", {
    bundleId,
    generation,
  });
}

/** 기억한 호스트와 인증서, 기기 증표를 버린다. 다른 데이터나 인증서의 호스트에 새로 승인받을 때(BR-H5, BR-K18). */
export function forgetHost(): Promise<void> {
  return invokeCommand<void>("forget_host");
}
