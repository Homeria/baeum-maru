import { useQuery } from "@tanstack/react-query";
import type { AdditionalOutcomeResponse } from "../../../api/generated/AdditionalOutcomeResponse";
import type { SelectionStageCode } from "../../../api/generated/SelectionStageCode";
import { todayText } from "../../../lib/dates";
import {
  courseStatusesById,
  listCourses,
  listCourseStatuses,
} from "../courses";
import { listPriorityReasons } from "../priority-reasons";
import { hasSeveralBuildings, listRooms } from "../rooms";
import { currentTerm, listTerms } from "../terms";
import { isTermEnded } from "./applicationsData";

/**
 * 신청 탭과 신규 접수 탭이 함께 쓰는 학기·강좌·신청 현황·강의실·우선 배정 사유 조회.
 *
 * `GET /api/terms/{termId}/course-statuses` 한 번으로 신청 인원, 선발 단계,
 * 마감 강좌의 추가 신청 미리 보기(BR-X2)를 모두 파생한다.
 */
export function useTermApplicationData(selectedTermId: number | null) {
  const terms = useQuery({ queryKey: ["terms"], queryFn: listTerms });
  const current = terms.data
    ? currentTerm(terms.data.items, selectedTermId)
    : null;
  const termId = current?.id ?? null;

  const courses = useQuery({
    queryKey: ["courses", termId],
    // enabled가 학기 없을 때 막으므로 0으로 부를 일은 없음
    queryFn: () => listCourses(termId ?? 0),
    enabled: termId !== null,
  });
  const statuses = useQuery({
    queryKey: ["course-statuses", termId],
    queryFn: () => listCourseStatuses(termId ?? 0),
    enabled: termId !== null,
  });
  const rooms = useQuery({ queryKey: ["rooms"], queryFn: listRooms });
  const reasons = useQuery({
    queryKey: ["priority-reasons"],
    queryFn: listPriorityReasons,
  });

  const showBuilding = rooms.data
    ? hasSeveralBuildings(rooms.data.items)
    : false;
  const reasonItems = reasons.data?.items ?? [];
  const statusItems = statuses.data?.items ?? [];
  const statusMap = courseStatusesById(statusItems);

  const stages = new Map<number, SelectionStageCode>();
  const additional = new Map<number, AdditionalOutcomeResponse>();
  const countsMap = new Map<number, number>();
  for (const status of statusItems) {
    countsMap.set(status.courseId, status.applicationCount);
    stages.set(status.courseId, status.selectionStage);
    if (
      status.selectionStage === "closed" &&
      status.selectionSummary !== null
    ) {
      additional.set(status.courseId, status.selectionSummary.nextAdditional);
    }
  }

  const termEnded = current ? isTermEnded(current, todayText()) : false;
  const courseCounts = statuses.data ? countsMap : null;

  return {
    terms,
    current,
    termId,
    courses,
    statuses,
    statusMap,
    courseCounts,
    showBuilding,
    reasonItems,
    stages,
    additional,
    termEnded,
  };
}
