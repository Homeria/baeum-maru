import type { ContactResultCode } from "../../../api/generated/ContactResultCode";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { CourseStatusResponse } from "../../../api/generated/CourseStatusResponse";
import type { ResultMemberResponse } from "../../../api/generated/ResultMemberResponse";
import type { SelectedResponse } from "../../../api/generated/SelectedResponse";
import type { SelectionSummaryResponse } from "../../../api/generated/SelectionSummaryResponse";
import type { WithdrawnFromCode } from "../../../api/generated/WithdrawnFromCode";
import type { WithdrawnResponse } from "../../../api/generated/WithdrawnResponse";
import type { StatusPillTone } from "../../../components/ui/StatusPill";
import { joinToastParts, type ToastMessage } from "../../../lib/toastMessage";
import { courseStatusesById, scheduleSummary } from "../courses";

/** 연락 결과의 화면 이름. 용어집의 이름과 같다(BR-W2). */
export const CONTACT_LABELS: Record<ContactResultCode, string> = {
  accepted: "수락",
  declined: "거절",
  unreachable: "연락 안 됨",
};

/** 포기 전 상태의 화면 이름. */
export const WITHDRAWN_FROM_LABELS: Record<WithdrawnFromCode, string> = {
  selected: "당첨에서 포기",
  waitlisted: "대기에서 포기",
};

/** 왼쪽 목록에 보여 줄 선발 마감 강좌 하나. */
export interface ClosedCourseItem {
  course: CourseResponse;
  summary: SelectionSummaryResponse;
}

/** 왼쪽 강좌 목록 필터. */
export type ResultFilter = "all" | "open_seats" | "unconfirmed";

/** 강좌 목록과 현황에서 선발 마감 강좌만 추려 원래 강좌 순서대로 묶는다. */
export function closedCoursesFrom(
  courses: readonly CourseResponse[],
  statuses: readonly CourseStatusResponse[],
): ClosedCourseItem[] {
  const byId = courseStatusesById(statuses);
  const items: ClosedCourseItem[] = [];
  for (const course of courses) {
    if (!course.takesApplications) {
      continue;
    }
    const status = byId.get(course.id);
    if (status?.selectionStage === "closed" && status.selectionSummary) {
      items.push({ course, summary: status.selectionSummary });
    }
  }
  return items;
}

/** 강좌 목록 필터를 적용한다. */
export function filterClosedCourses(
  items: readonly ClosedCourseItem[],
  filter: ResultFilter,
): ClosedCourseItem[] {
  if (filter === "open_seats") {
    return items.filter((item) => item.summary.openSeats > 0);
  }
  if (filter === "unconfirmed") {
    return items.filter((item) => item.summary.unconfirmed > 0);
  }
  return [...items];
}

/** 마감 강좌 전체의 빈자리 합계. */
export function totalOpenSeats(items: readonly ClosedCourseItem[]): number {
  return items.reduce((sum, item) => sum + item.summary.openSeats, 0);
}

/** 왼쪽 강좌 카드 오른쪽에 붙일 상태 꼬리표. */
export function courseResultBadge(
  summary: SelectionSummaryResponse,
  confirmationRequired: boolean,
): { tone: StatusPillTone; label: string } {
  if (summary.openSeats > 0) {
    return { tone: "turn", label: `빈자리 ${summary.openSeats}` };
  }
  if (confirmationRequired && summary.unconfirmed > 0) {
    return { tone: "primary", label: `미확정 ${summary.unconfirmed}` };
  }
  if (confirmationRequired) {
    return { tone: "ok", label: "확정 완료" };
  }
  return { tone: "neutral", label: "빈자리 없음" };
}

/** 왼쪽 강좌 카드 아래 줄 요약. 예: `당첨 14/15 · 대기 7 · 포기 1` */
export function courseResultMeta(
  capacity: number,
  summary: SelectionSummaryResponse,
): string {
  const base = `당첨 ${summary.selected}/${capacity} · 대기 ${summary.waitlisted}`;
  return summary.withdrawn > 0 ? `${base} · 포기 ${summary.withdrawn}` : base;
}

/** 강좌 보드 부제목. 수업 시간과 강의실이 있으면 묶고, 없으면 정원만 보여 준다. */
export function courseScheduleSubtitle(
  course: CourseResponse,
  showBuilding: boolean,
): string {
  if (course.schedules.length === 0) {
    return course.capacity !== null ? `정원 ${course.capacity}명` : "제한 없음";
  }
  const { times, room } = scheduleSummary(course.schedules, showBuilding);
  if (room !== "" && room !== "요일마다 다름") {
    return `${times} · ${room}`;
  }
  return times;
}

/** 결과 목록의 한 줄. 예: `회원1 (12-12345)` */
export function memberLabel(member: ResultMemberResponse): string {
  return `${member.memberName} (${member.memberNo})`;
}

/**
 * 이름 검색 칸의 글자와 맞는 회원인지. 이름이나 회원번호의 일부면 맞다.
 *
 * 앞뒤 공백과 사이 띄어쓰기는 무시한다. 빈 글자는 아무도 맞지 않는다.
 */
export function matchesQuery(
  member: ResultMemberResponse,
  query: string,
): boolean {
  const key = withoutSpaces(query);
  if (key === "") {
    return false;
  }
  return (
    withoutSpaces(member.memberName).includes(key) ||
    member.memberNo.includes(key)
  );
}

function withoutSpaces(text: string): string {
  return text.replace(/\s+/g, "");
}

/** 왼쪽 강좌 목록의 빈자리 글자. 예: `빈자리 2` */
export function openSeatsLabel(openSeats: number): string {
  return openSeats === 0 ? "빈자리 없음" : `빈자리 ${openSeats}`;
}

/**
 * 잘못 처리 바로잡기로 되돌아갈 곳(BR-W8). 예: `당첨`, `대기 2번`
 *
 * 당첨에서 포기했으면 당첨으로, 대기에서 포기했으면 추첨 때 받은 순번으로 간다.
 */
export function restoreLabel(entry: WithdrawnResponse): string {
  if (entry.withdrawnFrom === "selected" || entry.waitlistNumber === null) {
    return "당첨";
  }
  return `대기 ${entry.waitlistNumber}번`;
}

/** 당첨자 중 확정한 인원 수(BR-C2). */
export function confirmedCount(selected: readonly SelectedResponse[]): number {
  return selected.filter((entry) => entry.confirmed).length;
}

/** 확정 받기 진행 문구. 예: `확정 12 · 미확정 2` */
export function confirmationProgressLabel(
  selected: readonly SelectedResponse[],
): string {
  const confirmed = confirmedCount(selected);
  const unconfirmed = selected.length - confirmed;
  return `확정 ${confirmed} · 미확정 ${unconfirmed}`;
}

/** 미확정만 보기 필터를 적용한 당첨자 목록. */
export function filterSelected(
  selected: readonly SelectedResponse[],
  unconfirmedOnly: boolean,
): readonly SelectedResponse[] {
  return unconfirmedOnly
    ? selected.filter((entry) => !entry.confirmed)
    : selected;
}

/** 당첨자를 미확정 우선 -> 확정(우선 배정) -> 확정(일반) 순으로 정렬한다. */
export function orderSelected(
  selected: readonly SelectedResponse[],
): SelectedResponse[] {
  const rank = (entry: SelectedResponse) => {
    if (!entry.confirmed) {
      return 0;
    }
    return entry.guaranteed ? 1 : 2;
  };
  return [...selected].sort((a, b) => rank(a) - rank(b));
}

/** 포기 시각 ISO 문자열을 `MM-DD HH:mm`으로 바꾼다. */
export function formatWithdrawnAt(iso: string): string {
  const time = new Date(iso);
  if (Number.isNaN(time.getTime())) {
    return "";
  }
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(time.getMonth() + 1)}-${pad(time.getDate())} ${pad(time.getHours())}:${pad(time.getMinutes())}`;
}

/** 선발 결과 처리 완료 토스트의 동작 종류. */
export type ResultToastAction =
  | "confirm"
  | "withdraw"
  | "accepted"
  | "declined"
  | "unreachable"
  | "correct"
  | "correctConfirmation";

/** 선발 결과 확정·포기·연락·바로잡기 완료 토스트 문구. */
export function resultActionToast(
  memberName: string,
  action: ResultToastAction,
): ToastMessage {
  const name = memberName.trim();
  switch (action) {
    case "confirm":
      return { title: "확정", detail: name };
    case "withdraw":
      return { title: "포기", detail: name };
    case "accepted":
      return { title: "수락", detail: `${name} → 당첨` };
    case "declined":
      return { title: "거절", detail: `${name} → 포기` };
    case "unreachable":
      return {
        title: "연락 안 됨",
        detail: joinToastParts([name, "대기 유지"]),
      };
    case "correct":
      return { title: "포기 바로잡기", detail: name };
    case "correctConfirmation":
      return { title: "확정 바로잡기", detail: name };
  }
}

/** 명단 저장 완료 닫는 카드 토스트 문구. */
export function rosterSavedToast(path: string): ToastMessage {
  return { title: "명단 저장", detail: path };
}
