import { getJson, postJson, sendDelete } from "../../../api/client";
import type { CreateSharedMemoResponse } from "../../../api/generated/CreateSharedMemoResponse";
import type { SharedMemoListResponse } from "../../../api/generated/SharedMemoListResponse";
import type { SharedMemoRequest } from "../../../api/generated/SharedMemoRequest";

/** 공용 메모 목록을 모두 받는다. 새 메모가 위. */
export function listSharedMemos(): Promise<SharedMemoListResponse> {
  return getJson<SharedMemoListResponse>("/api/shared-memos");
}

/** 공용 메모를 새로 등록하고 새 id를 받는다. */
export function createSharedMemo(
  request: SharedMemoRequest,
): Promise<CreateSharedMemoResponse> {
  return postJson<CreateSharedMemoResponse>("/api/shared-memos", request);
}

/** 공용 메모를 지운다. 쓴 사람이나 관리자만 지울 수 있다(BR-N2). */
export function deleteSharedMemo(id: number): Promise<void> {
  return sendDelete(`/api/shared-memos/${id}`);
}
