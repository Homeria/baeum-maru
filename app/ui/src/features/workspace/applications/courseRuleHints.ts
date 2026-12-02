import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { ScheduleResponse } from "../../../api/generated/ScheduleResponse";
import type { TermResponse } from "../../../api/generated/TermResponse";
import { courseName, weekdayLabel } from "../courses/courseFormData";

/** 학기별 신청 규칙 설정(BR-A1~A3). */
export type TermApplicationRules = Pick<
  TermResponse,
  "timeOverlapRule" | "sameSubjectRule" | "maxApplications"
>;

interface ActiveEntry {
  course: CourseResponse;
  source: "applied" | "chosen";
  /** `chosen`에서의 위치(0부터). 이미 신청한 강좌는 `-1`. */
  order: number;
}

interface ScheduledEntry {
  entry: ActiveEntry;
  schedule: ScheduleResponse;
}

/** 끝나는 시각과 시작하는 시각이 같으면(10:00~11:00, 11:00~12:00) 겹치지 않는다(BR-A1). */
function schedulesOverlap(a: ScheduleResponse, b: ScheduleResponse): boolean {
  return a.weekday === b.weekday && a.start < b.end && b.start < a.end;
}

/** 한국어 조사를 자연스럽게 붙이기 위해 마지막 글자에 받침이 있는지 본다. */
function hasBatchim(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return false;
  }
  const last = trimmed.charCodeAt(trimmed.length - 1);
  if (last >= 0xac00 && last <= 0xd7a3) {
    return (last - 0xac00) % 28 !== 0;
  }
  // 숫자 0·1·3·6·7·8은 읽을 때 받침이 있다(영·일·삼·육·칠·팔)
  return "013678".includes(trimmed[trimmed.length - 1]);
}

function withGwaWa(text: string): string {
  return `${text}${hasBatchim(text) ? "과" : "와"}`;
}

function withEulReul(text: string): string {
  return `${text}${hasBatchim(text) ? "을" : "를"}`;
}

/**
 * 강좌 목록의 각 강좌가 지금 신청 규칙(BR-A1~A3)에 걸리는 이유를 미리 계산한다.
 *
 * - 이미 신청한 강좌(`appliedIds`, BR-A4)는 별도 잠금 표시를 쓰므로 결과에서 뺀다.
 * - 이미 고른 강좌(`chosen[i]`)는 서버 `check_application`과 같이 `applied + chosen[0..i]`와만 비교한다.
 * - 아직 고르지 않은 강좌는 `applied + chosen 전체`와 비교해 지금 고르면 걸릴 이유를 알린다.
 * - 학기 설정에서 끈 규칙은 계산하지 않는다.
 */
export function courseRuleHints(
  courses: readonly CourseResponse[],
  appliedIds: ReadonlySet<number>,
  chosen: readonly number[],
  rules: TermApplicationRules,
): ReadonlyMap<number, readonly string[]> {
  const result = new Map<number, readonly string[]>();
  const rulesOff =
    !rules.timeOverlapRule &&
    !rules.sameSubjectRule &&
    rules.maxApplications === null;
  if (rulesOff || courses.length === 0) {
    return result;
  }

  const courseById = new Map<number, CourseResponse>();
  for (const course of courses) {
    courseById.set(course.id, course);
  }

  const activeEntries: ActiveEntry[] = [];
  for (const id of appliedIds) {
    const course = courseById.get(id);
    if (course) {
      activeEntries.push({ course, source: "applied", order: -1 });
    }
  }

  const chosenRankById = new Map<number, number>();
  let effectiveChosenCount = 0;
  for (const id of chosen) {
    if (appliedIds.has(id) || chosenRankById.has(id)) {
      continue;
    }
    const rank = effectiveChosenCount;
    chosenRankById.set(id, rank);
    effectiveChosenCount += 1;
    const course = courseById.get(id);
    if (course) {
      activeEntries.push({ course, source: "chosen", order: rank });
    }
  }

  const bySubject = new Map<number, ActiveEntry[]>();
  const byWeekday = new Map<number, ScheduledEntry[]>();
  for (const entry of activeEntries) {
    if (rules.sameSubjectRule) {
      const subjectList = bySubject.get(entry.course.subjectId);
      if (subjectList) {
        subjectList.push(entry);
      } else {
        bySubject.set(entry.course.subjectId, [entry]);
      }
    }
    if (rules.timeOverlapRule) {
      for (const schedule of entry.course.schedules) {
        const dayList = byWeekday.get(schedule.weekday);
        const item: ScheduledEntry = { entry, schedule };
        if (dayList) {
          dayList.push(item);
        } else {
          byWeekday.set(schedule.weekday, [item]);
        }
      }
    }
  }

  const appliedCount = appliedIds.size;

  for (const course of courses) {
    if (appliedIds.has(course.id)) {
      continue;
    }
    const chosenIndex = chosenRankById.get(course.id);
    const reasons: string[] = [];

    if (rules.timeOverlapRule) {
      const seenOverlapCourseIds = new Set<number>();
      for (const schedule of course.schedules) {
        const candidates = byWeekday.get(schedule.weekday);
        if (!candidates) {
          continue;
        }
        for (const { entry, schedule: otherSchedule } of candidates) {
          if (
            entry.course.id === course.id ||
            (chosenIndex !== undefined && entry.order >= chosenIndex)
          ) {
            continue;
          }
          if (
            !seenOverlapCourseIds.has(entry.course.id) &&
            schedulesOverlap(schedule, otherSchedule)
          ) {
            seenOverlapCourseIds.add(entry.course.id);
            reasons.push(
              `${weekdayLabel(schedule.weekday)} ${schedule.start} ${withGwaWa(courseName(entry.course))} 겹침`,
            );
          }
        }
      }
    }

    if (rules.sameSubjectRule) {
      const sameSubjectEntries = bySubject.get(course.subjectId);
      const conflict = sameSubjectEntries?.find(
        (entry) =>
          entry.course.id !== course.id &&
          (chosenIndex === undefined || entry.order < chosenIndex),
      );
      if (conflict) {
        reasons.push(
          conflict.source === "applied"
            ? `${withEulReul(course.subjectName)} 이미 신청함`
            : `${withEulReul(course.subjectName)} 함께 고름`,
        );
      }
    }

    if (rules.maxApplications !== null) {
      const nextCount =
        chosenIndex !== undefined
          ? appliedCount + chosenIndex + 1
          : appliedCount + effectiveChosenCount + 1;
      if (nextCount > rules.maxApplications) {
        reasons.push(`최대 ${rules.maxApplications}개를 넘음`);
      }
    }

    if (reasons.length > 0) {
      result.set(course.id, reasons);
    }
  }

  return result;
}
