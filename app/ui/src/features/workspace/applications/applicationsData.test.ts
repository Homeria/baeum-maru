import { describe, expect, test } from "vitest";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { TermResponse } from "../../../api/generated/TermResponse";
import {
  additionalLabel,
  isTermEnded,
  priorityRequests,
  splitSubmittedNotices,
  toggleChoice,
  toggleId,
  togglePriority,
  violationMessage,
} from "./applicationsData";

describe("toggleChoice", () => {
  test("없으면 뒤에 넣고, 있으면 뺀다", () => {
    expect(toggleChoice([3, 1], 2)).toEqual([3, 1, 2]);
    expect(toggleChoice([3, 1, 2], 1)).toEqual([3, 2]);
  });
});

describe("violationMessage", () => {
  const course = (id: number, subjectName: string, level: string | null) =>
    ({
      id,
      termId: 1,
      number: null,
      subjectId: id,
      subjectName,
      level,
      section: null,
      takesApplications: true,
      capacity: 20,
      instructorId: null,
      instructorName: null,
      schedules: [],
    }) satisfies CourseResponse;
  const courses = [course(1, "요가", "초급"), course(3, "한글교실", null)];

  test("어긴 강좌, 규칙, 부딪힌 강좌를 보여 준다", () => {
    const message = violationMessage(
      {
        courseId: 3,
        rule: "no_time_overlap",
        otherCourseId: 1,
        canOverride: true,
      },
      courses,
    );

    expect(message).toBe("한글교실: 시간 겹침 (요가 초급)");
  });

  test("같은 강좌 두 번은 이미 신청한 강좌라고 쓴다", () => {
    const message = violationMessage(
      {
        courseId: 1,
        rule: "no_duplicate",
        otherCourseId: 1,
        canOverride: false,
      },
      courses,
    );

    expect(message).toBe("요가 초급: 이미 신청한 강좌");
  });

  test("최대 신청 개수 위반은 상대 강좌 없이 한도와 함께 보여 준다 (BR-A3)", () => {
    const violation = {
      courseId: 3,
      rule: "max_applications" as const,
      otherCourseId: null,
      canOverride: true,
    };

    expect(violationMessage(violation, courses, 3)).toBe(
      "한글교실: 최대 신청 개수 초과 (최대 3개)",
    );
    expect(violationMessage(violation, courses, null)).toBe(
      "한글교실: 최대 신청 개수 초과",
    );
  });
});

describe("toggleId", () => {
  test("없으면 넣고 작은 id부터 둔다", () => {
    expect(toggleId([3], 1)).toEqual([1, 3]);
  });

  test("있으면 뺀다", () => {
    expect(toggleId([1, 3], 3)).toEqual([1]);
  });
});

describe("togglePriority", () => {
  test("사유가 다 빠진 강좌는 지운다", () => {
    const once = togglePriority(new Map(), 10, 1);
    const twice = togglePriority(once, 10, 1);

    expect(once.get(10)).toEqual([1]);
    expect(twice.has(10)).toBe(false);
  });
});

describe("priorityRequests", () => {
  test("BR-S12 고른 강좌의 사유만, 고른 순서로", () => {
    const priorities = new Map([
      [10, [2, 1]],
      [20, [1]],
      [30, [1]],
    ]);

    expect(priorityRequests([20, 10], priorities)).toEqual([
      { courseId: 20, reasonIds: [1] },
      { courseId: 10, reasonIds: [2, 1] },
    ]);
  });

  test("사유가 없는 강좌는 싣지 않는다", () => {
    expect(priorityRequests([10], new Map())).toEqual([]);
  });
});

describe("추가 신청 (BR-X1, BR-X2)", () => {
  const course = (id: number, subjectName: string): CourseResponse =>
    ({ id, subjectName, level: null, section: null }) as CourseResponse;
  const courses = [course(1, "요가"), course(2, "한글교실")];
  const waitlisted = (waitlistNumber: number) =>
    ({ kind: "waitlisted", waitlistNumber }) as const;

  test("결과 글자", () => {
    expect(additionalLabel({ kind: "selected" })).toBe("바로 당첨");
    expect(additionalLabel(waitlisted(3))).toBe("대기 3번째");
  });

  test("학기 종료일 당일까지 받는다", () => {
    const term = { endsOn: "2027-06-30" } as TermResponse;

    expect(isTermEnded(term, "2027-06-30")).toBe(false);
    expect(isTermEnded(term, "2027-07-01")).toBe(true);
  });

  test("보통 신청은 건수, 추가 신청은 강좌마다 결과를 1번 문구로 묶어 알린다", () => {
    const split = splitSubmittedNotices(
      "홍길동",
      [
        { id: 10, courseId: 2, additional: null },
        { id: 11, courseId: 1, additional: waitlisted(4) },
      ],
      new Map([[1, waitlisted(4)]]),
      courses,
    );

    expect(split).toEqual({
      auto: {
        title: "신청",
        detail: "홍길동 · 강좌 1개 · 요가 → 대기 4번째",
      },
      modal: null,
    });

    // 추가 신청만 있으면 제목이 '추가 신청'이다
    expect(
      splitSubmittedNotices(
        "홍길동",
        [{ id: 12, courseId: 1, additional: { kind: "selected" } }],
        new Map([[1, { kind: "selected" } as const]]),
        courses,
      ),
    ).toEqual({
      auto: {
        title: "추가 신청",
        detail: "홍길동 · 요가 → 바로 당첨",
      },
      modal: null,
    });
  });

  test("바로 당첨으로 보았는데 대기로 받았으면 여러 강좌라도 알림 모달 하나로 모은다", () => {
    const split = splitSubmittedNotices(
      "홍길동",
      [
        { id: 11, courseId: 1, additional: waitlisted(1) },
        { id: 12, courseId: 2, additional: waitlisted(3) },
      ],
      new Map([
        [1, { kind: "selected" } as const],
        [2, { kind: "selected" } as const],
      ]),
      courses,
    );

    expect(split).toEqual({
      auto: null,
      modal: {
        tone: "info",
        title: "대기로 접수",
        subject: "홍길동",
        items: [
          { course: "요가", value: "대기 1번째" },
          { course: "한글교실", value: "대기 3번째" },
        ],
        note: "자리가 방금 찼습니다. 회원에게 대기 순번을 알려 주세요.",
        containsMemberName: true,
      },
    });
  });

  test("보통 신청과 동시 마감 대기 전환이 섞이면 알약 없이 모달 하나에 모두 담는다", () => {
    const split = splitSubmittedNotices(
      "홍길동",
      [
        { id: 10, courseId: 2, additional: null },
        { id: 11, courseId: 1, additional: waitlisted(2) },
      ],
      new Map([[1, { kind: "selected" } as const]]),
      courses,
    );

    expect(split).toEqual({
      auto: null,
      modal: {
        tone: "info",
        title: "대기로 접수",
        subject: "홍길동",
        items: [{ course: "요가", value: "대기 2번째" }],
        note: "자리가 방금 찼습니다. 회원에게 대기 순번을 알려 주세요. 그 밖에 강좌 1개 신청.",
        containsMemberName: true,
      },
    });
  });
});
