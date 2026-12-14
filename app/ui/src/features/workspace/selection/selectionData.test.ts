import { describe, expect, test } from "vitest";
import type { CourseLotteryResponse } from "../../../api/generated/CourseLotteryResponse";
import type { EntrantResponse } from "../../../api/generated/EntrantResponse";
import {
  SHUFFLE_INTERVAL_MS,
  adjacentCourses,
  drawPool,
  entrantLabel,
  guaranteedOf,
  isCourseDone,
  lotteryButtons,
  lotteryCourseBadge,
  needsShuffle,
  remainingSeats,
  resultColumns,
  shuffled,
  splitResult,
} from "./selectionData";

/** 지어낸 신청자 `count`명. */
function entrants(count: number): EntrantResponse[] {
  return Array.from({ length: count }, (_, index) => ({
    applicationId: index + 1,
    memberName: `회원${index + 1}`,
    memberNo: `12-${String(index + 1).padStart(5, "0")}`,
    guaranteed: false,
  }));
}

/** 앞에서 `guaranteed`명이 자리 보장인 신청자 `count`명. */
function withGuaranteed(count: number, guaranteed: number): EntrantResponse[] {
  return entrants(count).map((entrant, index) => ({
    ...entrant,
    guaranteed: index < guaranteed,
  }));
}

function lottery(
  overrides: Partial<CourseLotteryResponse>,
): CourseLotteryResponse {
  return {
    capacity: 2,
    stage: "not_drawn",
    entrants: entrants(3),
    selectedCount: 0,
    canDraw: true,
    ...overrides,
  };
}

describe("entrantLabel", () => {
  test("이름 (회원번호)", () => {
    expect(entrantLabel({ memberName: "회원1", memberNo: "12-12345" })).toBe(
      "회원1 (12-12345)",
    );
  });
});

describe("splitResult", () => {
  test("앞에서 당첨 인원만큼 당첨, 나머지는 순서대로 대기", () => {
    const { selected, waitlisted } = splitResult(entrants(5), 2);

    expect(selected.map((e) => e.applicationId)).toEqual([1, 2]);
    expect(waitlisted.map((e) => e.applicationId)).toEqual([3, 4, 5]);
  });

  test("추첨 전(당첨 0명)이면 당첨이 없다", () => {
    expect(splitResult(entrants(2), 0).selected).toEqual([]);
  });
});

describe("resultColumns", () => {
  const ids = (list: readonly EntrantResponse[]) =>
    list.map((entrant) => entrant.applicationId);

  test("섞는 간격은 0.05초(50ms)다", () => {
    expect(SHUFFLE_INTERVAL_MS).toBe(50);
  });

  test("추첨 전 정원보다 많으면 둘 다 비운다", () => {
    const result = resultColumns(lottery({}), null);

    expect(result).toEqual({ selected: [], waitlisted: [] });
  });

  test("추첨 전 정원 이하이면 모두 당첨자 칸에 미리 보인다", () => {
    const result = resultColumns(lottery({ entrants: entrants(2) }), null);

    expect(ids(result.selected)).toEqual([1, 2]);
    expect(result.waitlisted).toEqual([]);
  });

  test("섞는 중에는 섞인 신청자를 정원만큼 당첨자, 나머지를 대기자에 채운다", () => {
    const drawn = lottery({ stage: "drawn", selectedCount: 2 });
    const pool = [drawn.entrants[2], drawn.entrants[0], drawn.entrants[1]];

    const result = resultColumns(drawn, pool);

    expect(ids(result.selected)).toEqual([3, 1]);
    expect(ids(result.waitlisted)).toEqual([2]);
  });

  test("추첨 뒤에는 뽑힌 순서를 당첨과 대기로 나눈다", () => {
    const result = resultColumns(
      lottery({ stage: "drawn", selectedCount: 2 }),
      null,
    );

    expect(ids(result.selected)).toEqual([1, 2]);
    expect(ids(result.waitlisted)).toEqual([3]);
  });
});

describe("shuffled", () => {
  test("모두 그대로 있고 원래 목록은 바꾸지 않는다", () => {
    const original = [1, 2, 3, 4, 5];

    const result = shuffled(original);

    expect([...result].sort()).toEqual(original);
    expect(original).toEqual([1, 2, 3, 4, 5]);
  });

  test("난수가 늘 0이면 맨 앞이 차례로 끝과 바뀐다", () => {
    expect(shuffled([1, 2, 3], () => 0)).toEqual([2, 3, 1]);
  });
});

describe("lotteryButtons", () => {
  test("정원보다 많으면 시작, 정원 이하이면 전원 당첨", () => {
    expect(lotteryButtons(lottery({}))).toBe("start");
    expect(lotteryButtons(lottery({ entrants: entrants(2) }))).toBe(
      "selectAll",
    );
  });

  test("추첨한 뒤 정원 초과면 다시 추첨·마감, 정원 이하면 마감만", () => {
    expect(lotteryButtons(lottery({ stage: "drawn", selectedCount: 2 }))).toBe(
      "redraw",
    );
    expect(
      lotteryButtons(
        lottery({ stage: "drawn", entrants: entrants(2), selectedCount: 2 }),
      ),
    ).toBe("closeOnly");
  });

  test("마감, 신청 없음, 이 PC·역할로 할 수 없음은 버튼 없음", () => {
    expect(lotteryButtons(lottery({ stage: "closed" }))).toBe("none");
    expect(lotteryButtons(lottery({ entrants: [] }))).toBe("none");
    expect(lotteryButtons(lottery({ canDraw: false }))).toBe("none");
  });
});

describe("needsShuffle", () => {
  test("정원보다 많을 때만 섞는다", () => {
    expect(needsShuffle(lottery({}))).toBe(true);
    expect(needsShuffle(lottery({ entrants: entrants(2) }))).toBe(false);
  });
});

describe("자리 보장(BR-S4, BR-S5)", () => {
  test("자리 보장과 추첨할 신청을 나누고 남은 자리를 센다", () => {
    const current = lottery({ capacity: 3, entrants: withGuaranteed(5, 1) });

    expect(guaranteedOf(current.entrants).map((e) => e.applicationId)).toEqual([
      1,
    ]);
    expect(drawPool(current.entrants)).toHaveLength(4);
    expect(remainingSeats(current)).toBe(2);
  });

  test("추첨 전에는 빈 상태를 보이고 섞는 중에는 자리 보장을 당첨자 맨 위에 고정한다", () => {
    const current = lottery({ capacity: 3, entrants: withGuaranteed(5, 1) });

    const before = resultColumns(current, null);
    expect(before.selected).toEqual([]);
    expect(before.waitlisted).toEqual([]);

    const pool = drawPool(current.entrants).slice().reverse();
    const during = resultColumns(current, pool);
    expect(during.selected.map((e) => e.applicationId)).toEqual([1, 5, 4]);
    expect(during.waitlisted.map((e) => e.applicationId)).toEqual([3, 2]);
  });

  test("추첨할 신청이 남은 자리 이하이면 섞지 않고 전원 당첨", () => {
    const current = lottery({ capacity: 3, entrants: withGuaranteed(3, 1) });

    expect(needsShuffle(current)).toBe(false);
    expect(lotteryButtons(current)).toBe("selectAll");
    expect(resultColumns(current, null).selected).toHaveLength(3);
  });

  test("남은 자리보다 많으면 섞는다", () => {
    const current = lottery({ capacity: 3, entrants: withGuaranteed(5, 2) });

    expect(needsShuffle(current)).toBe(true);
    expect(lotteryButtons(current)).toBe("start");
  });

  test("자리 보장이 정원보다 많으면 추첨할 수 없고 모두에게 알린다", () => {
    const current = lottery({ capacity: 2, entrants: withGuaranteed(4, 3) });

    expect(remainingSeats(current)).toBe(0);
    expect(lotteryButtons(current)).toBe("overCapacity");
    expect(lotteryButtons({ ...current, canDraw: false })).toBe("overCapacity");
  });
});

describe("강좌 목록 버킷과 상태 배지", () => {
  test("마감된 강좌만 끝남 탭에 들어가고 정원 이하면 전원 당첨 배지를 준다", () => {
    expect(isCourseDone("not_drawn")).toBe(false);
    expect(isCourseDone("drawn")).toBe(false);
    expect(isCourseDone("closed")).toBe(true);

    expect(
      lotteryCourseBadge(
        {
          courseId: 1,
          applicationCount: 12,
          guaranteedCount: 0,
          selectionStage: "closed",
          selectionSummary: null,
        },
        15,
        false,
      ),
    ).toEqual({ label: "전원 당첨", tone: "ok" });

    expect(
      lotteryCourseBadge(
        {
          courseId: 1,
          applicationCount: 22,
          guaranteedCount: 2,
          selectionStage: "closed",
          selectionSummary: null,
        },
        15,
        false,
      ),
    ).toEqual({ label: "선발 마감", tone: "ok" });

    expect(lotteryCourseBadge(undefined, 15, true)).toEqual({
      label: "섞는 중",
      tone: "primary",
    });
  });
});

describe("adjacentCourses", () => {
  const course = (id: number, subjectName: string) => ({
    id,
    termId: 1,
    number: null,
    subjectId: id,
    subjectName,
    level: null,
    section: null,
    takesApplications: true,
    capacity: 10,
    instructorId: null,
    instructorName: null,
    schedules: [],
  });
  const all = [
    course(1, "서예"),
    course(2, "요가"),
    course(3, "탁구"),
    course(4, "노래"),
  ];

  test("방금 마감해 남은 목록에서 빠진 강좌에서도 다음 미마감 강좌를 가리킨다", () => {
    const remaining = [all[1]!, all[2]!];
    expect(adjacentCourses(all, remaining, all[0]!)).toEqual({
      prevCourse: null,
      nextCourse: all[1],
    });
  });

  test("뒤쪽 강좌를 먼저 마감했을 때 앞쪽에 남은 강좌가 있으면 첫 남은 강좌로 이어 준다", () => {
    const remaining = [all[0]!, all[1]!];
    expect(adjacentCourses(all, remaining, all[2]!)).toEqual({
      prevCourse: all[1],
      nextCourse: all[0],
    });
  });

  test("남은 강좌가 모두 끝나면 이미 마감된 강좌로 넘어가지 않는다", () => {
    expect(adjacentCourses(all, [], all[2]!)).toEqual({
      prevCourse: null,
      nextCourse: null,
    });
  });
});
