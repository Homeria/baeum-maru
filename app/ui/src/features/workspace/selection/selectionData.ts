import type { CourseLotteryResponse } from "../../../api/generated/CourseLotteryResponse";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { CourseStatusResponse } from "../../../api/generated/CourseStatusResponse";
import type { EntrantResponse } from "../../../api/generated/EntrantResponse";
import type { SelectionStageCode } from "../../../api/generated/SelectionStageCode";
import type { StatusPillTone } from "../../../components/ui/StatusPill";

/**
 * 추첨 화면에서 당첨자·대기자 목록을 섞어 보여 주는 간격(밀리초).
 *
 * 보여 주기만 할 뿐 결과와 상관없다(ADR 0016).
 */
export const SHUFFLE_INTERVAL_MS = 50;

/** 왼쪽 강좌 목록 탭. 마감 전 강좌는 남음, 마감 강좌는 끝남에 들어간다. */
export type LotteryListTab = "remaining" | "done";

/**
 * 추첨 화면의 한 줄. 예: `회원1 (12-12345)`
 */
export function entrantLabel(
  entrant: Pick<EntrantResponse, "memberName" | "memberNo">,
): string {
  return `${entrant.memberName} (${entrant.memberNo})`;
}

/** 자리 보장 신청(BR-S4). 호스트가 늘 맨 앞에 둔다. */
export function guaranteedOf(
  entrants: readonly EntrantResponse[],
): readonly EntrantResponse[] {
  return entrants.filter((entrant) => entrant.guaranteed);
}

/** 추첨할 신청. 자리 보장이 아닌 신청이다. */
export function drawPool(
  entrants: readonly EntrantResponse[],
): readonly EntrantResponse[] {
  return entrants.filter((entrant) => !entrant.guaranteed);
}

/** 자리 보장 신청이 정원보다 많아 추첨할 수 없는지(BR-S5). */
export function overCapacity(lottery: CourseLotteryResponse): boolean {
  return guaranteedOf(lottery.entrants).length > lottery.capacity;
}

/** 추첨으로 채울 자리. 정원에서 자리 보장 인원을 뺀다. 모자라면 0. */
export function remainingSeats(lottery: CourseLotteryResponse): number {
  return Math.max(0, lottery.capacity - guaranteedOf(lottery.entrants).length);
}

/** 뽑힌 순서를 당첨과 대기로 나눈다. 대기는 앞에서부터 대기 순번 1, 2, … */
export function splitResult(
  entrants: readonly EntrantResponse[],
  selectedCount: number,
): {
  selected: readonly EntrantResponse[];
  waitlisted: readonly EntrantResponse[];
} {
  return {
    selected: entrants.slice(0, selectedCount),
    waitlisted: entrants.slice(selectedCount),
  };
}

/**
 * 당첨자·대기자 칸에 보여 줄 것.
 *
 * - 섞는 중(`shuffledPool` 전달): 자리 보장을 맨 위에 고정하고 남은 자리만큼 섞인 신청자를 당첨자에, 나머지를 대기자에 채운다.
 * - 추첨 전: 추첨이 필요하면 아직 추첨 전 빈 상태를 보여 준다. 정원 이하이면 모두 당첨될 사람이라 당첨자 칸에 미리 보여 준다(BR-S6).
 * - 추첨 뒤·마감: 뽑힌 순서를 당첨과 대기로 나눈다.
 */
export function resultColumns(
  lottery: CourseLotteryResponse,
  shuffledPool: readonly EntrantResponse[] | null = null,
): {
  selected: readonly EntrantResponse[];
  waitlisted: readonly EntrantResponse[];
} {
  if (shuffledPool !== null) {
    const guaranteed = guaranteedOf(lottery.entrants);
    const seats = remainingSeats(lottery);
    return {
      selected: [...guaranteed, ...shuffledPool.slice(0, seats)],
      waitlisted: shuffledPool.slice(seats),
    };
  }
  if (lottery.stage === "not_drawn") {
    return needsShuffle(lottery) || overCapacity(lottery)
      ? { selected: [], waitlisted: [] }
      : { selected: lottery.entrants, waitlisted: [] };
  }
  return splitResult(lottery.entrants, lottery.selectedCount);
}

/**
 * `items`를 섞은 새 목록. 화면에서 섞이는 모습을 보여 줄 때만 쓴다.
 *
 * 실제 결과는 호스트가 멈춤을 누른 순간 정한다(ADR 0016).
 */
export function shuffled<T>(
  items: readonly T[],
  random: () => number = Math.random,
): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

/** 추첨 화면의 상태에 맞는 동작 묶음. */
export type LotteryButtons =
  "start" | "selectAll" | "redraw" | "closeOnly" | "overCapacity" | "none";

/** 추첨 화면의 상태에 맞는 버튼. */
export function lotteryButtons(lottery: CourseLotteryResponse): LotteryButtons {
  if (lottery.stage === "closed" || lottery.entrants.length === 0) {
    return "none";
  }
  if (lottery.stage === "not_drawn" && overCapacity(lottery)) {
    return "overCapacity";
  }
  if (!lottery.canDraw) {
    return "none";
  }
  if (lottery.stage === "drawn") {
    return needsShuffle(lottery) ? "redraw" : "closeOnly";
  }
  return needsShuffle(lottery) ? "start" : "selectAll";
}

/**
 * 섞는 모습을 보여 줄지. 추첨할 신청이 남은 자리 이하이면 모두 당첨이라 섞을 까닭이 없다.
 */
export function needsShuffle(lottery: CourseLotteryResponse): boolean {
  return drawPool(lottery.entrants).length > remainingSeats(lottery);
}

/** 강좌가 선발 마감 탭에 속하는지. */
export function isCourseDone(stage: SelectionStageCode): boolean {
  return stage === "closed";
}

/** 왼쪽 강좌 카드의 상태 배지 문구와 색 성격. */
export function lotteryCourseBadge(
  status: CourseStatusResponse | undefined,
  capacity: number | null,
  shuffling: boolean,
): { label: string; tone: StatusPillTone } {
  if (shuffling) {
    return { label: "섞는 중", tone: "primary" };
  }
  const stage = status?.selectionStage ?? "not_drawn";
  if (stage === "closed") {
    const count = status?.applicationCount ?? 0;
    return {
      label: capacity !== null && count <= capacity ? "전원 당첨" : "선발 마감",
      tone: "ok",
    };
  }
  if (stage === "drawn") {
    return { label: "추첨 완료", tone: "primary" };
  }
  return { label: "추첨 전", tone: "turn" };
}

/**
 * 현재 강좌를 기준으로 현재 탭 목록(`visibleCourses`) 안의 이전·다음 강좌를 구한다.
 *
 * 방금 선발 마감해 `visibleCourses`에서 빠진 강좌를 보고 있을 때도 전체 강좌 순서(`allCourses`)를
 * 기준으로 남아 있는 다음 강좌를 가리킨다. 뒤쪽에 남은 강좌가 없고 앞쪽에 남은 강좌가 있으면
 * 첫 번째 남은 강좌를 다음 강좌로 연결한다.
 */
export function adjacentCourses(
  allCourses: readonly CourseResponse[],
  visibleCourses: readonly CourseResponse[],
  selectedCourse: CourseResponse | null,
): {
  prevCourse: CourseResponse | null;
  nextCourse: CourseResponse | null;
} {
  if (!selectedCourse || visibleCourses.length === 0) {
    return { prevCourse: null, nextCourse: null };
  }

  const visibleIndex = visibleCourses.findIndex(
    (course) => course.id === selectedCourse.id,
  );
  if (visibleIndex >= 0) {
    return {
      prevCourse: visibleIndex > 0 ? visibleCourses[visibleIndex - 1] : null,
      nextCourse:
        visibleIndex + 1 < visibleCourses.length
          ? visibleCourses[visibleIndex + 1]
          : null,
    };
  }

  const orderById = new Map(
    allCourses.map((course, index) => [course.id, index]),
  );
  const currentOrder = orderById.get(selectedCourse.id);
  if (currentOrder === undefined) {
    return { prevCourse: null, nextCourse: visibleCourses[0] ?? null };
  }

  let prevCourse: CourseResponse | null = null;
  let nextCourse: CourseResponse | null = null;
  for (const candidate of visibleCourses) {
    const candidateOrder = orderById.get(candidate.id) ?? -1;
    if (candidateOrder < currentOrder) {
      prevCourse = candidate;
    } else if (candidateOrder > currentOrder && nextCourse === null) {
      nextCourse = candidate;
    }
  }

  return {
    prevCourse,
    nextCourse: nextCourse ?? visibleCourses[0] ?? null,
  };
}
