import type { CourseStatusResponse } from "../../../api/generated/CourseStatusResponse";
import type { SelectionStageCode } from "../../../api/generated/SelectionStageCode";

/** 선발 단계의 화면 이름. */
export const STAGE_LABELS: Record<SelectionStageCode, string> = {
  not_drawn: "추첨 전",
  drawn: "추첨함",
  closed: "마감",
};

/** 강좌 id로 신청·선발 현황을 찾는 표. */
export function courseStatusesById(
  statuses: readonly CourseStatusResponse[],
): ReadonlyMap<number, CourseStatusResponse> {
  return new Map(statuses.map((status) => [status.courseId, status]));
}

/** 학기 전체의 유효 신청 합계. */
export function totalApplications(
  statuses: readonly CourseStatusResponse[],
): number {
  return statuses.reduce((sum, status) => sum + status.applicationCount, 0);
}

/** 신청 인원이 정원을 넘겼는지 여부. 넘겼으면 추첨 예정, 아니면 전원 당첨. */
export function isOverCapacity(
  applicationCount: number,
  capacity: number,
): boolean {
  return applicationCount > capacity;
}
