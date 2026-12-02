import { getJson, patchJson, postJson, sendDelete } from "../../../api/client";
import type { CreateInstructorResponse } from "../../../api/generated/CreateInstructorResponse";
import type { InstructorListResponse } from "../../../api/generated/InstructorListResponse";
import type { InstructorRequest } from "../../../api/generated/InstructorRequest";
import type { InstructorResponse } from "../../../api/generated/InstructorResponse";

/** 강사를 모두 받는다. 이름, 생년(없으면 뒤) 순서. */
export function listInstructors(): Promise<InstructorListResponse> {
  return getJson<InstructorListResponse>("/api/instructors");
}

/** 새 강사를 저장하고 새 id를 받는다. */
export function createInstructor(
  request: InstructorRequest,
): Promise<CreateInstructorResponse> {
  return postJson<CreateInstructorResponse>("/api/instructors", request);
}

/** 강사의 이름·생년을 바꾸고 고친 뒤 모습을 받는다. */
export function updateInstructor(
  id: number,
  request: InstructorRequest,
): Promise<InstructorResponse> {
  return patchJson<InstructorResponse>(`/api/instructors/${id}`, request);
}

/** 강사를 지운다. 강좌가 쓰면 거절된다 (BR-I2). */
export function deleteInstructor(id: number): Promise<void> {
  return sendDelete(`/api/instructors/${id}`);
}
