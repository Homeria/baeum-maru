import type { AdditionalOutcomeResponse } from "../../../api/generated/AdditionalOutcomeResponse";
import type { ApplicationRuleCode } from "../../../api/generated/ApplicationRuleCode";
import type { CoursePrioritiesRequest } from "../../../api/generated/CoursePrioritiesRequest";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { RuleViolationResponse } from "../../../api/generated/RuleViolationResponse";
import type { SubmittedResponse } from "../../../api/generated/SubmittedResponse";
import type { TermResponse } from "../../../api/generated/TermResponse";
import { courseName } from "../courses";

/** 신청 규칙의 화면 이름. 용어집의 "신청 규칙 종류"를 따른다. */
export const RULE_LABELS: Record<ApplicationRuleCode, string> = {
  no_duplicate: "같은 강좌 두 번",
  no_time_overlap: "시간 겹침",
  no_same_subject: "같은 과목 중복",
  max_applications: "최대 신청 개수",
};

/** 고른 강좌 목록에서 `id`를 넣거나 뺀다. 고른 순서를 지킨다. */
export function toggleChoice(
  chosen: readonly number[],
  id: number,
): readonly number[] {
  return chosen.includes(id)
    ? chosen.filter((chosenId) => chosenId !== id)
    : [...chosen, id];
}

/**
 * 어긴 규칙 한 줄. 예: `한글교실: 시간 겹침 (요가 초급)`
 *
 * 같은 강좌 두 번(BR-A4)은 상대가 자기 자신이라 `요가 초급: 이미 신청한 강좌`로 쓰고,
 * 최대 신청 개수(BR-A3)는 부딪힌 강좌가 없어 학기 한도가 있으면 함께 붙인다.
 */
export function violationMessage(
  violation: RuleViolationResponse,
  courses: readonly CourseResponse[],
  maxApplications?: number | null,
): string {
  const nameOf = (id: number) => {
    const course = courses.find((candidate) => candidate.id === id);
    return course ? courseName(course) : "지워진 강좌";
  };
  const name = nameOf(violation.courseId);
  if (violation.rule === "no_duplicate") {
    return `${name}: 이미 신청한 강좌`;
  }
  if (violation.rule === "max_applications") {
    return maxApplications != null
      ? `${name}: 최대 신청 개수 초과 (최대 ${maxApplications}개)`
      : `${name}: 최대 신청 개수 초과`;
  }
  if (violation.otherCourseId === null) {
    return `${name}: ${RULE_LABELS[violation.rule]}`;
  }
  return `${name}: ${RULE_LABELS[violation.rule]} (${nameOf(violation.otherCourseId)})`;
}

/** 강좌 id로 찾는, 고른 강좌에 붙일 우선 배정 사유 id들. */
export type ChosenPriorities = ReadonlyMap<number, readonly number[]>;

/** id 목록에서 `id`를 넣거나 뺀다. 늘 작은 id부터. */
export function toggleId(
  ids: readonly number[],
  id: number,
): readonly number[] {
  return ids.includes(id)
    ? ids.filter((other) => other !== id)
    : [...ids, id].sort((a, b) => a - b);
}

/** 고른 강좌 `courseId`의 사유 `reasonId`를 넣거나 뺀다. 사유가 다 빠진 강좌는 지운다. */
export function togglePriority(
  priorities: ChosenPriorities,
  courseId: number,
  reasonId: number,
): ChosenPriorities {
  const next = new Map(priorities);
  const ids = toggleId(priorities.get(courseId) ?? [], reasonId);
  if (ids.length === 0) {
    next.delete(courseId);
  } else {
    next.set(courseId, ids);
  }
  return next;
}

/** 신청 요청의 `priorities`. 고른 강좌의 것만, 고른 순서로 싣는다(BR-S12). */
export function priorityRequests(
  chosen: readonly number[],
  priorities: ChosenPriorities,
): CoursePrioritiesRequest[] {
  return chosen.flatMap((courseId) => {
    const reasonIds = priorities.get(courseId) ?? [];
    return reasonIds.length === 0
      ? []
      : [{ courseId, reasonIds: [...reasonIds] }];
  });
}

/** 추가 신청 결과의 화면 글자. 예: `바로 당첨`, `대기 3번째` */
export function additionalLabel(outcome: AdditionalOutcomeResponse): string {
  return outcome.kind === "selected"
    ? "바로 당첨"
    : `대기 ${outcome.waitlistNumber}번째`;
}

/** 학기 종료일이 지나 추가 신청을 받지 않는지(BR-X1). `today`는 `YYYY-MM-DD`. */
export function isTermEnded(term: TermResponse, today: string): boolean {
  return today > term.endsOn;
}

/** 신청 완료 토스트 분류 결과. */
export interface SplitSubmissionNotices {
  /** 4초 뒤 저절로 닫히는 보통·추가 신청 완료 문구. */
  auto: string | null;
  /** 자리가 방금 차 대기로 바뀐 강좌 안내(직접 닫는 2번 토스트). */
  manual: string[];
}

/**
 * 신청 결과를 1번(자동 닫힘)과 2번(직접 닫음) 토스트 문구로 나눈다.
 *
 * 보통 신청과 예상대로 처리된 추가 신청은 한 줄로 묶어 1번으로 보내고,
 * 바로 당첨으로 미리 보았으나 그사이 자리가 차 대기로 받은 강좌는 놓치지 않게 2번으로 따로 나눈다.
 */
export function splitSubmittedNotices(
  items: readonly SubmittedResponse[],
  previews: ReadonlyMap<number, AdditionalOutcomeResponse>,
  courses: readonly CourseResponse[],
): SplitSubmissionNotices {
  const nameOf = (id: number) => {
    const course = courses.find((candidate) => candidate.id === id);
    return course ? courseName(course) : "지워진 강좌";
  };
  const regular = items.filter((item) => item.additional === null).length;
  const autoLines = regular > 0 ? [`${regular}건 신청했습니다`] : [];
  const manual: string[] = [];
  for (const item of items) {
    const outcome = item.additional;
    if (outcome === null) {
      continue;
    }
    const name = nameOf(item.courseId);
    const preview = previews.get(item.courseId);
    if (preview?.kind === "selected" && outcome.kind === "waitlisted") {
      manual.push(
        `${name}: 자리가 방금 찼습니다. ${additionalLabel(outcome)}로 받았습니다`,
      );
    } else {
      autoLines.push(`${name}: 추가 신청, ${additionalLabel(outcome)}`);
    }
  }
  return {
    auto: autoLines.length > 0 ? autoLines.join(" / ") : null,
    manual,
  };
}

/**
 * 신청을 저장한 뒤 보여 줄 알림 줄들.
 *
 * 보통 신청은 건수만, 추가 신청은 강좌마다 결과를 쓴다. 바로 당첨으로 미리 보았는데
 * 그사이 다른 PC가 자리를 채워 대기로 받았으면 그렇게 알린다.
 *
 * @param previews 신청할 때 화면에 보였던 추가 신청 미리 보기. 강좌 id로 찾는다.
 */
export function submittedNotice(
  items: readonly SubmittedResponse[],
  previews: ReadonlyMap<number, AdditionalOutcomeResponse>,
  courses: readonly CourseResponse[],
): string[] {
  const nameOf = (id: number) => {
    const course = courses.find((candidate) => candidate.id === id);
    return course ? courseName(course) : "지워진 강좌";
  };
  const regular = items.filter((item) => item.additional === null).length;
  const lines = regular > 0 ? [`${regular}건 신청했습니다`] : [];
  for (const item of items) {
    const outcome = item.additional;
    if (outcome === null) {
      continue;
    }
    const name = nameOf(item.courseId);
    const preview = previews.get(item.courseId);
    if (preview?.kind === "selected" && outcome.kind === "waitlisted") {
      lines.push(
        `${name}: 자리가 방금 찼습니다. ${additionalLabel(outcome)}로 받았습니다`,
      );
    } else {
      lines.push(`${name}: 추가 신청, ${additionalLabel(outcome)}`);
    }
  }
  return lines;
}
