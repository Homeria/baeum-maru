import { describe, expect, test } from "vitest";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import { courseRuleHints, type TermApplicationRules } from "./courseRuleHints";

function makeCourse(
  id: number,
  subjectId: number,
  subjectName: string,
  schedules: Array<{ weekday: number; start: string; end: string }>,
  options: { level?: string | null; section?: string | null } = {},
): CourseResponse {
  return {
    id,
    termId: 1,
    number: null,
    subjectId,
    subjectName,
    level: options.level ?? null,
    section: options.section ?? null,
    takesApplications: true,
    capacity: 20,
    instructorId: null,
    instructorName: null,
    schedules: schedules.map((schedule) => ({ ...schedule, room: null })),
  };
}

const DEFAULT_RULES: TermApplicationRules = {
  timeOverlapRule: true,
  sameSubjectRule: true,
  maxApplications: null,
};

const YOGA_BASIC = makeCourse(
  1,
  10,
  "요가",
  [
    { weekday: 1, start: "10:00", end: "11:00" },
    { weekday: 3, start: "10:00", end: "11:00" },
  ],
  { level: "초급" },
);

const YOGA_MID = makeCourse(
  2,
  10,
  "요가",
  [{ weekday: 2, start: "14:00", end: "15:00" }],
  { level: "중급" },
);

const CALLIGRAPHY_OVERLAP = makeCourse(3, 11, "서예", [
  { weekday: 1, start: "10:30", end: "11:30" },
  { weekday: 3, start: "10:30", end: "11:30" },
]);

const KOREAN_BACK_TO_BACK = makeCourse(4, 12, "한글교실", [
  { weekday: 1, start: "11:00", end: "12:00" },
]);

const SINGING = makeCourse(5, 13, "노래교실", [
  { weekday: 5, start: "13:00", end: "14:00" },
]);

const COURSES = [
  YOGA_BASIC,
  YOGA_MID,
  CALLIGRAPHY_OVERLAP,
  KOREAN_BACK_TO_BACK,
  SINGING,
];

describe("courseRuleHints", () => {
  test("시간 겹침(BR-A1)과 같은 과목(BR-A2)을 이미 신청한 강좌와 비교해 알린다", () => {
    const hints = courseRuleHints(
      COURSES,
      new Set([YOGA_BASIC.id]),
      [],
      DEFAULT_RULES,
    );

    // 이미 신청한 강좌는 잠금 표시로 다루므로 힌트에서 제외한다
    expect(hints.has(YOGA_BASIC.id)).toBe(false);
    // 주 2회 모두 겹쳐도 같은 강좌에 대해 한 번만 표시한다
    expect(hints.get(CALLIGRAPHY_OVERLAP.id)).toEqual([
      "월 10:30 요가 초급과 겹침",
    ]);
    // 끝나는 시각과 시작하는 시각이 같으면(10:00~11:00, 11:00~12:00) 겹치지 않는다
    expect(hints.has(KOREAN_BACK_TO_BACK.id)).toBe(false);
    expect(hints.get(YOGA_MID.id)).toEqual(["요가를 이미 신청함"]);
    expect(hints.has(SINGING.id)).toBe(false);
  });

  test("방금 고른 강좌와 부딪히면 함께 고름으로 구분하고, 앞선 강좌에는 경고를 붙이지 않는다", () => {
    const hints = courseRuleHints(
      COURSES,
      new Set(),
      [YOGA_BASIC.id],
      DEFAULT_RULES,
    );

    expect(hints.has(YOGA_BASIC.id)).toBe(false);
    expect(hints.get(YOGA_MID.id)).toEqual(["요가를 함께 고름"]);
    expect(hints.get(CALLIGRAPHY_OVERLAP.id)).toEqual([
      "월 10:30 요가 초급과 겹침",
    ]);

    // 관리자·직원이 예외를 주려고 두 강좌를 함께 고르면 뒤에 고른 강좌에만 붙인다
    const bothChosen = courseRuleHints(
      COURSES,
      new Set(),
      [YOGA_BASIC.id, CALLIGRAPHY_OVERLAP.id],
      DEFAULT_RULES,
    );
    expect(bothChosen.has(YOGA_BASIC.id)).toBe(false);
    expect(bothChosen.get(CALLIGRAPHY_OVERLAP.id)).toEqual([
      "월 10:30 요가 초급과 겹침",
    ]);
  });

  test("최대 신청 개수(BR-A3)를 이미 신청한 수와 고른 순서로 센다", () => {
    const rules: TermApplicationRules = {
      timeOverlapRule: true,
      sameSubjectRule: true,
      maxApplications: 2,
    };

    // 신청 1개 + 고름 1개 = 2개 → 고른 강좌는 한도 안, 안 고른 강좌는 넘음
    const atLimit = courseRuleHints(
      COURSES,
      new Set([YOGA_BASIC.id]),
      [KOREAN_BACK_TO_BACK.id],
      rules,
    );
    expect(atLimit.has(KOREAN_BACK_TO_BACK.id)).toBe(false);
    expect(atLimit.get(SINGING.id)).toEqual(["최대 2개를 넘음"]);
    // 여러 규칙에 함께 걸리면 모두 표시한다
    expect(atLimit.get(YOGA_MID.id)).toEqual([
      "요가를 이미 신청함",
      "최대 2개를 넘음",
    ]);

    // 예외로 3번째 강좌까지 고르면 2번째는 정상, 3번째(뒤쪽)에만 표시한다
    const overLimit = courseRuleHints(
      COURSES,
      new Set([YOGA_BASIC.id]),
      [KOREAN_BACK_TO_BACK.id, SINGING.id],
      rules,
    );
    expect(overLimit.has(KOREAN_BACK_TO_BACK.id)).toBe(false);
    expect(overLimit.get(SINGING.id)).toEqual(["최대 2개를 넘음"]);
  });

  test("학기 설정에서 끈 규칙은 표시하지 않는다", () => {
    const hints = courseRuleHints(COURSES, new Set([YOGA_BASIC.id]), [], {
      timeOverlapRule: false,
      sameSubjectRule: false,
      maxApplications: null,
    });

    expect(hints.size).toBe(0);
  });
});
