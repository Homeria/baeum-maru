import { describe, expect, test } from "vitest";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import {
  clearSlotFrom,
  computeSlotCount,
  pickSlotCourse,
  prunePriorities,
  slotCandidates,
} from "./courseSlotData";

const COURSES: CourseResponse[] = [
  {
    id: 1,
    termId: 1,
    number: null,
    subjectId: 10,
    subjectName: "서예",
    level: "초급",
    section: "A반",
    takesApplications: true,
    capacity: 15,
    instructorId: null,
    instructorName: null,
    schedules: [
      {
        weekday: 1,
        start: "10:00",
        end: "11:30",
        room: { id: 1, building: "본관", name: "201호" },
      },
    ],
  },
  {
    id: 2,
    termId: 1,
    number: null,
    subjectId: 11,
    subjectName: "한국화",
    level: "초급",
    section: null,
    takesApplications: true,
    capacity: 15,
    instructorId: null,
    instructorName: null,
    schedules: [
      {
        weekday: 1,
        start: "10:30",
        end: "12:00",
        room: { id: 2, building: "본관", name: "202호" },
      },
    ],
  },
  {
    id: 3,
    termId: 1,
    number: null,
    subjectId: 12,
    subjectName: "수채화",
    level: "중급",
    section: null,
    takesApplications: true,
    capacity: 15,
    instructorId: null,
    instructorName: null,
    schedules: [
      {
        weekday: 2,
        start: "14:00",
        end: "15:30",
        room: { id: 1, building: "본관", name: "201호" },
      },
    ],
  },
];

describe("pickSlotCourse / clearSlotFrom / prunePriorities", () => {
  test("앞 칸을 바꾸거나 비우면 뒤 칸 선택과 우선 배정 사유가 함께 정리된다", () => {
    expect(pickSlotCourse([1, 2, 3], 1, 9)).toEqual([1, 9]);
    expect(clearSlotFrom([1, 2, 3], 1)).toEqual([1]);

    const priorities = new Map<number, readonly number[]>([
      [1, [7]],
      [2, [8]],
    ]);
    const pruned = prunePriorities(priorities, [1]);
    expect(pruned.get(1)).toEqual([7]);
    expect(pruned.has(2)).toBe(false);
  });
});

describe("slotCandidates", () => {
  const rules = {
    timeOverlapRule: true,
    sameSubjectRule: true,
    maxApplications: 4,
  };

  test("기본 모드에서는 시간 겹침 강좌를 숨기고 빠진 개수를 돌려준다", () => {
    const result = slotCandidates({
      courses: COURSES,
      counts: new Map([
        [1, 22],
        [2, 10],
        [3, 9],
      ]),
      appliedIds: new Set([1]),
      prefixChosen: [],
      stages: new Map(),
      additional: new Map(),
      termEnded: false,
      rules,
      showRuleViolations: false,
    });

    expect(result.candidates.map((item) => item.course.id)).toEqual([3]);
    expect(result.hiddenByRulesCount).toBe(1);
    expect(result.candidates[0].willDraw).toBe(false);
  });

  test("규칙에 걸린 강좌도 보기를 켜면 사유와 함께 후보에 포함한다", () => {
    const result = slotCandidates({
      courses: COURSES,
      counts: new Map([
        [1, 22],
        [2, 15],
        [3, 9],
      ]),
      appliedIds: new Set([1]),
      prefixChosen: [],
      stages: new Map(),
      additional: new Map(),
      termEnded: false,
      rules,
      showRuleViolations: true,
    });

    expect(result.candidates.map((item) => item.course.id)).toEqual([2, 3]);
    expect(result.hiddenByRulesCount).toBe(0);
    expect(result.candidates[0].willDraw).toBe(true);
    expect(result.candidates[0].ruleHints?.[0]).toContain("겹침");
  });

  test("자유 수강 강좌는 신청 후보에서 뺀다 (BR-T9)", () => {
    const openCourse: CourseResponse = {
      ...COURSES[2],
      id: 4,
      subjectName: "탁구",
      takesApplications: false,
      capacity: null,
    };
    const result = slotCandidates({
      courses: [...COURSES, openCourse],
      counts: new Map(),
      appliedIds: new Set(),
      prefixChosen: [],
      stages: new Map(),
      additional: new Map(),
      termEnded: false,
      rules,
      showRuleViolations: true,
    });

    expect(result.candidates.map((item) => item.course.id)).toEqual([1, 2, 3]);
  });
});

describe("computeSlotCount", () => {
  test("최대 신청 개수가 있으면 그 수만큼, 예외 허용 시 한 칸 더 연다", () => {
    expect(
      computeSlotCount({
        appliedCount: 1,
        chosenCount: 1,
        maxApplications: 4,
        selectable: true,
        showRuleViolations: false,
        canOverride: true,
      }),
    ).toBe(4);

    expect(
      computeSlotCount({
        appliedCount: 2,
        chosenCount: 2,
        maxApplications: 4,
        selectable: true,
        showRuleViolations: true,
        canOverride: true,
      }),
    ).toBe(5);

    expect(
      computeSlotCount({
        appliedCount: 1,
        chosenCount: 0,
        maxApplications: null,
        selectable: true,
        showRuleViolations: false,
        canOverride: false,
      }),
    ).toBe(2);
  });
});
