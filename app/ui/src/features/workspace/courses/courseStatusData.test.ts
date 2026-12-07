import { describe, expect, test } from "vitest";
import {
  countLabel,
  countsByCourse,
  courseStatusesById,
  isOverCapacity,
  stagesByCourse,
  totalApplications,
} from "./courseStatusData";

describe("courseStatusesById", () => {
  test("강좌 id로 신청·선발 현황을 찾는다", () => {
    const map = courseStatusesById([
      {
        courseId: 10,
        applicationCount: 22,
        guaranteedCount: 2,
        selectionStage: "not_drawn",
        selectionSummary: null,
      },
      {
        courseId: 11,
        applicationCount: 12,
        guaranteedCount: 0,
        selectionStage: "closed",
        selectionSummary: {
          selected: 12,
          unconfirmed: 2,
          waitlisted: 0,
          withdrawn: 0,
          openSeats: 3,
          nextAdditional: { kind: "selected" },
        },
      },
    ]);

    expect(map.get(10)?.applicationCount).toBe(22);
    expect(map.get(11)?.selectionStage).toBe("closed");
    expect(map.get(99)).toBeUndefined();
  });
});

describe("totalApplications", () => {
  test("모든 강좌의 신청 인원을 합산한다", () => {
    expect(
      totalApplications([
        {
          courseId: 1,
          applicationCount: 22,
          guaranteedCount: 0,
          selectionStage: "not_drawn",
          selectionSummary: null,
        },
        {
          courseId: 2,
          applicationCount: 14,
          guaranteedCount: 1,
          selectionStage: "drawn",
          selectionSummary: null,
        },
      ]),
    ).toBe(36);
  });
});

describe("isOverCapacity", () => {
  test("신청 인원이 정원을 초과할 때만 참이다", () => {
    expect(isOverCapacity(16, 15)).toBe(true);
    expect(isOverCapacity(15, 15)).toBe(false);
    expect(isOverCapacity(10, 15)).toBe(false);
  });
});

describe("stagesByCourse", () => {
  test("강좌 id로 단계를 찾는다", () => {
    const stages = stagesByCourse([
      { courseId: 1, stage: "drawn" },
      { courseId: 2, stage: "closed" },
    ]);

    expect(stages.get(1)).toBe("drawn");
    expect(stages.get(2)).toBe("closed");
    expect(stages.get(3)).toBeUndefined();
  });
});

describe("countsByCourse", () => {
  test("강좌 id로 인원을 찾고, 없는 강좌는 찾지 못한다", () => {
    const counts = countsByCourse([
      { courseId: 1, count: 12 },
      { courseId: 3, count: 1 },
    ]);

    expect(counts.get(1)).toBe(12);
    expect(counts.get(3)).toBe(1);
    expect(counts.get(2)).toBeUndefined();
  });
});

describe("countLabel", () => {
  test("신청 인원/정원으로 보여 준다", () => {
    expect(countLabel(12, 20)).toBe("12/20");
  });
});
