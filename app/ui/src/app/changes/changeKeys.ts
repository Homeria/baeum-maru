import type { QueryClient } from "@tanstack/react-query";
import type { ChangeKind } from "../../api/generated/ChangeKind";

/**
 * 변경 알림의 종류마다 다시 받을 목록의 키(앞부분).
 *
 * 다른 목록에 함께 보이는 것도 넣는다. 예: 회원 이름은 신청과 선발 결과에도 보인다.
 */
export const CHANGE_KEYS: Record<ChangeKind, readonly string[]> = {
  member: [
    "members",
    "applications",
    "selections",
    "lottery",
    "selection-result",
  ],
  room: ["rooms", "courses"],
  priority_reason: ["priority-reasons", "applications", "lottery"],
  subject: ["subjects", "courses"],
  instructor: ["instructors", "courses"],
  term: ["terms", "course-statuses", "selection-result"],
  course: [
    "courses",
    "course-statuses",
    "terms",
    "applicationCounts",
    "selections",
    "closed-courses",
  ],
  application: [
    "applications",
    "course-statuses",
    "priority-reasons",
    "applicationCounts",
    "selections",
    "lottery",
    "selection-result",
    "closed-courses",
  ],
  selection: [
    "selections",
    "course-statuses",
    "lottery",
    "closed-courses",
    "selection-result",
    "applications",
    "applicationCounts",
  ],
  staff: ["staff", "loginStaff"],
  device: ["devices", "deviceRequests"],
  backup: ["backups"],
};

/**
 * 변경 알림이 일부 변경을 포함하지 않아 화면을 열 때마다 다시 받아야 하는 키.
 *
 * `staff`의 마지막 로그인 시각은 로그인할 때 알림이 오지 않고, `loginStaff`는 로그인 전 화면에서 쓴다.
 */
const ALWAYS_REFRESH_KEYS = new Set<string>(["staff", "loginStaff"]);

/** 변경 알림으로 갱신되어 재조회 없이 캐시를 유지할 조회 키 목록. */
export const LIVE_QUERY_KEYS: readonly string[] = [
  ...new Set(Object.values(CHANGE_KEYS).flat()),
].filter((key) => !ALWAYS_REFRESH_KEYS.has(key));

/**
 * 변경 알림으로 갱신되는 조회에만 `staleTime: Infinity`를 설정한다.
 *
 * 알림이 없는 접속 기록·직원 목록·로그인 직원 목록·설정 상태는 기본값으로 두어 화면을 열 때 다시 받는다.
 */
export function configureLiveQueryCache(queryClient: QueryClient): void {
  for (const key of LIVE_QUERY_KEYS) {
    queryClient.setQueryDefaults([key], { staleTime: Infinity });
  }
}
