import { getJson, patchJson, postJson, sendDelete } from "../../../api/client";
import type { CourseBatchRequest } from "../../../api/generated/CourseBatchRequest";
import type { CourseBatchResponse } from "../../../api/generated/CourseBatchResponse";
import type { CourseListResponse } from "../../../api/generated/CourseListResponse";
import type { CourseRequest } from "../../../api/generated/CourseRequest";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { CourseStatusListResponse } from "../../../api/generated/CourseStatusListResponse";
import type { CreateCourseResponse } from "../../../api/generated/CreateCourseResponse";
import type { TermSetupRequest } from "../../../api/generated/TermSetupRequest";
import type { TermSetupResponse } from "../../../api/generated/TermSetupResponse";

/** 학기의 강좌를 모두 받는다. 과목 이름, 등록 순서. */
export function listCourses(termId: number): Promise<CourseListResponse> {
  return getJson<CourseListResponse>(`/api/terms/${termId}/courses`);
}

/** 학기의 강좌별 신청 인원·선발 단계·마감 결과 요약을 한 번에 받는다. */
export function listCourseStatuses(
  termId: number,
): Promise<CourseStatusListResponse> {
  return getJson<CourseStatusListResponse>(
    `/api/terms/${termId}/course-statuses`,
  );
}

/** 학기에 새 강좌를 저장하고 새 id를 받는다. */
export function createCourse(
  termId: number,
  request: CourseRequest,
): Promise<CreateCourseResponse> {
  return postJson<CreateCourseResponse>(
    `/api/terms/${termId}/courses`,
    request,
  );
}

/** 학기에 강좌 여러 개를 한 트랜잭션으로 저장하고 새 id 목록을 받는다. */
export function createCoursesBatch(
  termId: number,
  request: CourseBatchRequest,
): Promise<CourseBatchResponse> {
  return postJson<CourseBatchResponse>(
    `/api/terms/${termId}/courses/batch`,
    request,
  );
}

/** 강좌의 칸과 수업 시간을 모두 바꾸고 고친 뒤 모습을 받는다. */
export function updateCourse(
  id: number,
  request: CourseRequest,
): Promise<CourseResponse> {
  return patchJson<CourseResponse>(`/api/courses/${id}`, request);
}

/** 강좌와 그 수업 시간을 지운다. */
export function deleteCourse(id: number): Promise<void> {
  return sendDelete(`/api/courses/${id}`);
}

/** 새 학기와 선택한 지난 학기 강좌를 한 트랜잭션으로 저장한다 (BR-T7). */
export function createTermSetup(
  request: TermSetupRequest,
): Promise<TermSetupResponse> {
  return postJson<TermSetupResponse>("/api/term-setups", request);
}
