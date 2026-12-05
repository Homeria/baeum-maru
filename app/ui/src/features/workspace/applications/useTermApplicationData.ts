import { useQuery } from "@tanstack/react-query";
import { todayText } from "../../../lib/dates";
import {
  countsByCourse,
  listApplicationCounts,
  listCourses,
  listSelections,
  stagesByCourse,
} from "../courses";
import { listPriorityReasons } from "../priority-reasons";
import { hasSeveralBuildings, listRooms } from "../rooms";
import { listClosedCourses } from "../selection-results";
import { currentTerm, listTerms } from "../terms";
import { additionalByCourse, isTermEnded } from "./applicationsData";

/**
 * 신청 탭과 신규 접수 탭이 함께 쓰는 학기·강좌·인원·추첨·마감·강의실·우선 배정 사유 조회.
 *
 * 학기가 바뀔 때마다 같은 7개 조회와 파생 계산(동 표시 여부, 단계, 추가 신청 미리 보기 등)을
 * 한 곳에서 맞춘다.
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
  const counts = useQuery({
    queryKey: ["applicationCounts", termId],
    queryFn: () => listApplicationCounts(termId ?? 0),
    enabled: termId !== null,
  });
  // 추첨한 강좌는 고르지 못하게 (BR-L3)
  const selections = useQuery({
    queryKey: ["selections", termId],
    queryFn: () => listSelections(termId ?? 0),
    enabled: termId !== null,
  });
  // 마감한 강좌에 추가 신청을 받으면 어떻게 되는지 미리 보기 (BR-X2)
  const closedCourses = useQuery({
    queryKey: ["closed-courses", termId],
    queryFn: () => listClosedCourses(termId ?? 0),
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
  const stages = stagesByCourse(selections.data?.items ?? []);
  const additional = additionalByCourse(closedCourses.data?.items ?? []);
  const termEnded = current ? isTermEnded(current, todayText()) : false;
  const courseCounts = counts.data ? countsByCourse(counts.data.items) : null;

  return {
    terms,
    current,
    termId,
    courses,
    counts,
    courseCounts,
    showBuilding,
    reasonItems,
    stages,
    additional,
    termEnded,
  };
}
