import type { AdditionalOutcomeResponse } from "../../../api/generated/AdditionalOutcomeResponse";
import type { ApplicationRuleCode } from "../../../api/generated/ApplicationRuleCode";
import type { CoursePrioritiesRequest } from "../../../api/generated/CoursePrioritiesRequest";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { RuleViolationResponse } from "../../../api/generated/RuleViolationResponse";
import type { SubmittedResponse } from "../../../api/generated/SubmittedResponse";
import type { TermResponse } from "../../../api/generated/TermResponse";
import {
  joinToastParts,
  type NoticeModalItem,
  type NoticeWaitlistItem,
  type ToastMessage,
} from "../../../lib/toastMessage";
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

/** 신청 완료 토스트·알림 모달 분류 결과. */
export interface SubmissionNotices {
  /** 4초 뒤 저절로 닫히는 완료 알약 토스트 문구. */
  auto: ToastMessage | null;
  /** 직원이 읽고 확인해야 넘어가는 가운데 알림 모달(동시 마감 대기 전환 등). */
  modal: NoticeModalItem | null;
}

/** 신청 완료 토스트 분류 결과(신규 접수 이관 전 임시 유지). */
export interface SplitSubmissionNotices {
  /** 4초 뒤 저절로 닫히는 완료 알약 토스트 문구. */
  auto: ToastMessage | null;
  /** 직접 닫아야 하는 카드 토스트 문구(신규 접수 이관 전 임시 유지). */
  manual: ToastMessage[];
}

/** 동시 마감으로 대기로 접수된 강좌의 닫는 카드 토스트 문구(신규 접수 이관 전 임시 유지). */
export function suddenFullWaitlistToast(
  memberName: string,
  courseTitle: string,
  outcome: AdditionalOutcomeResponse,
): ToastMessage {
  return {
    title: "대기로 접수",
    detail: joinToastParts([
      memberName,
      `${courseTitle} → ${additionalLabel(outcome)}`,
      "자리가 방금 찼습니다",
    ]),
  };
}

/**
 * 신청 결과를 완료 알약(`auto`)과 가운데 알림 모달(`modal`)로 나눈다.
 *
 * 보통 신청과 예상대로 처리된 추가 신청은 한 알약으로 묶어 보내고,
 * 바로 당첨으로 미리 보았으나 그사이 자리가 차 대기로 받은 강좌는 모두 모아 모달 하나로 알린다.
 */
export function splitSubmittedNotices(
  memberName: string,
  items: readonly SubmittedResponse[],
  previews: ReadonlyMap<number, AdditionalOutcomeResponse>,
  courses: readonly CourseResponse[],
): SubmissionNotices {
  const nameOf = (id: number) => {
    const course = courses.find((candidate) => candidate.id === id);
    return course ? courseName(course) : "지워진 강좌";
  };
  const regular = items.filter((item) => item.additional === null).length;
  const additionalParts: string[] = [];
  const suddenFullItems: NoticeWaitlistItem[] = [];
  for (const item of items) {
    const outcome = item.additional;
    if (outcome === null) {
      continue;
    }
    const name = nameOf(item.courseId);
    const preview = previews.get(item.courseId);
    if (preview?.kind === "selected" && outcome.kind === "waitlisted") {
      suddenFullItems.push({
        course: name,
        value: additionalLabel(outcome),
      });
    } else {
      additionalParts.push(`${name} → ${additionalLabel(outcome)}`);
    }
  }
  const hasAuto = regular > 0 || additionalParts.length > 0;
  return {
    auto: hasAuto
      ? {
          title: regular > 0 ? "신청" : "추가 신청",
          detail: joinToastParts([
            memberName,
            regular > 0 ? `강좌 ${regular}개` : "",
            ...additionalParts,
          ]),
        }
      : null,
    modal:
      suddenFullItems.length > 0
        ? {
            tone: "info",
            title: "대기로 접수",
            subject: memberName,
            items: suddenFullItems,
            note: "자리가 방금 찼습니다. 회원에게 대기 순번을 알려 주세요.",
          }
        : null,
  };
}

/** 신청 삭제 완료 토스트 문구. */
export function applicationDeletedToast(
  memberName: string,
  courseTitle: string,
): ToastMessage {
  return {
    title: "신청 삭제",
    detail: joinToastParts([memberName, courseTitle]),
  };
}

/** 우선 배정 수정 완료 토스트 문구(추첨이 취소되지 않았을 때). */
export function priorityUpdatedToast(
  memberName: string,
  courseTitle: string,
): ToastMessage {
  return {
    title: "우선 배정 수정",
    detail: joinToastParts([memberName, courseTitle]),
  };
}

/** 우선 배정 변경으로 추첨이 취소됐을 때의 알림 모달 입력. */
export function lotteryCancelledModal(courseTitle: string): NoticeModalItem {
  return {
    tone: "warn",
    title: "추첨 취소",
    subject: courseTitle,
    callout: "우선 배정이 바뀌어 기존 추첨이 취소되었습니다",
    note: "추첨 탭에서 이 강좌를 다시 추첨해 주세요.",
  };
}
