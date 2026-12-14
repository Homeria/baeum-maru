import type { AdditionalOutcomeResponse } from "../../../api/generated/AdditionalOutcomeResponse";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { SelectionStageCode } from "../../../api/generated/SelectionStageCode";
import type { ChosenPriorities } from "./applicationsData";
import { courseRuleHints, type TermApplicationRules } from "./courseRuleHints";

/** 단계형 강좌 선택 드롭다운의 후보 강좌 한 건. */
export interface SlotCandidate {
  course: CourseResponse;
  /** 현재 신청 인원. */
  count: number;
  /** 지금 한 명 더 신청하면 정원을 넘기거나(이미 정원 이상) 추첨이 필요한지. */
  willDraw: boolean;
  /** 마감 강좌의 추가 신청 미리 보기. 일반 강좌면 `undefined`. */
  preview?: AdditionalOutcomeResponse;
  /** 신청 규칙(BR-A1~A3)에 걸리는 이유. 없으면 `undefined`. */
  ruleHints?: readonly string[];
}

/** 한 슬롯의 후보 목록과 규칙으로 걸러진 개수. */
export interface SlotCandidatesResult {
  candidates: SlotCandidate[];
  hiddenByRulesCount: number;
}

/**
 * `slotIndex`번째 새 선택 칸의 강좌를 바꾸고 그 뒤 칸의 선택은 모두 비운다.
 *
 * 앞 칸이 바뀌면 시간 겹침·같은 과목 조건이 달라지므로 뒤 칸을 다시 고르게 한다.
 */
export function pickSlotCourse(
  chosen: readonly number[],
  slotIndex: number,
  courseId: number,
): readonly number[] {
  return [...chosen.slice(0, slotIndex), courseId];
}

/** `slotIndex`번째 새 선택 칸과 그 뒤 칸을 모두 비운다. */
export function clearSlotFrom(
  chosen: readonly number[],
  slotIndex: number,
): readonly number[] {
  return chosen.slice(0, slotIndex);
}

/** 남아 있는 선택 강좌 목록에 없는 강좌의 우선 배정 사유를 정리한다. */
export function prunePriorities(
  priorities: ChosenPriorities,
  keptChosen: readonly number[],
): ChosenPriorities {
  if (priorities.size === 0) {
    return priorities;
  }
  const kept = new Set(keptChosen);
  const next = new Map<number, readonly number[]>();
  for (const [courseId, reasonIds] of priorities) {
    if (kept.has(courseId)) {
      next.set(courseId, reasonIds);
    }
  }
  return next;
}

/**
 * 특정 슬롯에서 고를 수 있는 후보 강좌를 계산한다.
 *
 * - 이미 신청한 강좌(`appliedIds`)와 앞 칸에 고른 강좌(`prefixChosen`)는 제외한다.
 * - 추첨 중이거나 추가 신청을 받을 수 없는 마감 강좌는 제외한다.
 * - `showRuleViolations`가 거짓이면 규칙에 걸린 강좌를 목록에서 숨기고 그 개수를 함께 돌려준다.
 */
export function slotCandidates({
  courses,
  counts,
  appliedIds,
  prefixChosen,
  stages,
  additional,
  termEnded,
  rules,
  showRuleViolations,
}: {
  courses: readonly CourseResponse[];
  counts: ReadonlyMap<number, number>;
  appliedIds: ReadonlySet<number>;
  prefixChosen: readonly number[];
  stages: ReadonlyMap<number, SelectionStageCode>;
  additional: ReadonlyMap<number, AdditionalOutcomeResponse>;
  termEnded: boolean;
  rules: TermApplicationRules;
  showRuleViolations: boolean;
}): SlotCandidatesResult {
  const prefixSet = new Set(prefixChosen);
  const hintsByCourse = courseRuleHints(
    courses,
    appliedIds,
    prefixChosen,
    rules,
  );

  const candidates: SlotCandidate[] = [];
  let hiddenByRulesCount = 0;

  for (const course of courses) {
    if (
      !course.takesApplications ||
      appliedIds.has(course.id) ||
      prefixSet.has(course.id)
    ) {
      continue;
    }
    const stage = stages.get(course.id) ?? "not_drawn";
    const preview =
      stage === "closed" && !termEnded ? additional.get(course.id) : undefined;
    const open = stage === "not_drawn" || preview !== undefined;
    if (!open) {
      continue;
    }

    const ruleHints = hintsByCourse.get(course.id);
    if (ruleHints && !showRuleViolations) {
      hiddenByRulesCount += 1;
      continue;
    }

    const count = counts.get(course.id) ?? 0;
    candidates.push({
      course,
      count,
      willDraw: course.capacity !== null && count >= course.capacity,
      preview,
      ruleHints,
    });
  }

  return { candidates, hiddenByRulesCount };
}

/** 화면에 표시할 전체 단계 슬롯 개수를 계산한다. */
export function computeSlotCount({
  appliedCount,
  chosenCount,
  maxApplications,
  selectable,
  showRuleViolations,
  canOverride,
}: {
  appliedCount: number;
  chosenCount: number;
  maxApplications: number | null;
  selectable: boolean;
  showRuleViolations: boolean;
  canOverride: boolean;
}): number {
  const filled = appliedCount + chosenCount;
  if (!selectable) {
    return appliedCount;
  }
  if (maxApplications === null) {
    return filled + 1;
  }
  if (showRuleViolations && canOverride) {
    return Math.max(maxApplications, filled + 1);
  }
  return Math.max(maxApplications, filled);
}
