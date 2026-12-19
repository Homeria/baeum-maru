import { describe, expect, test } from "vitest";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { CourseStatusResponse } from "../../../api/generated/CourseStatusResponse";
import {
  closedCoursesFrom,
  confirmationProgressLabel,
  confirmedCount,
  courseResultBadge,
  courseResultMeta,
  filterClosedCourses,
  filterSelected,
  formatWithdrawnAt,
  matchesQuery,
  memberLabel,
  openSeatsLabel,
  orderSelected,
  restoreLabel,
  resultActionToast,
  rosterSavedToast,
  totalOpenSeats,
} from "./resultsData";

const member = {
  applicationId: 1,
  memberName: "김 회원",
  memberNo: "12-00034",
};

describe("matchesQuery", () => {
  test("이름 일부나 회원번호 일부와 맞는다", () => {
    expect(matchesQuery(member, "회원")).toBe(true);
    expect(matchesQuery(member, "0034")).toBe(true);
    expect(matchesQuery(member, "박")).toBe(false);
  });

  test("띄어쓰기는 무시한다", () => {
    expect(matchesQuery(member, " 김회 ")).toBe(true);
  });

  test("빈 글자는 아무도 맞지 않는다", () => {
    expect(matchesQuery(member, "  ")).toBe(false);
  });
});

describe("글자", () => {
  test("회원은 이름 (회원번호)", () => {
    expect(memberLabel(member)).toBe("김 회원 (12-00034)");
  });

  test("빈자리가 없으면 없다고 쓴다", () => {
    expect(openSeatsLabel(0)).toBe("빈자리 없음");
    expect(openSeatsLabel(2)).toBe("빈자리 2");
  });

  test("포기 시각을 MM-DD HH:mm으로 바꾼다", () => {
    expect(formatWithdrawnAt("2027-03-21T05:20:00.000Z")).toMatch(
      /^\d{2}-\d{2} \d{2}:\d{2}$/,
    );
    expect(formatWithdrawnAt("not-a-date")).toBe("");
  });
});

describe("restoreLabel", () => {
  test("당첨에서 포기했으면 당첨으로", () => {
    expect(
      restoreLabel({
        member,
        withdrawnFrom: "selected",
        withdrawnAt: "2027-01-01T00:00:00.000Z",
        waitlistNumber: null,
      }),
    ).toBe("당첨");
  });

  test("대기에서 포기했으면 원래 순번으로", () => {
    expect(
      restoreLabel({
        member,
        withdrawnFrom: "waitlisted",
        withdrawnAt: "2027-01-01T00:00:00.000Z",
        waitlistNumber: 2,
      }),
    ).toBe("대기 2번");
  });
});

describe("마감 강좌 필터와 상태 요약", () => {
  const courses: CourseResponse[] = [
    {
      id: 10,
      termId: 1,
      number: null,
      subjectId: 1,
      subjectName: "서예",
      level: "초급",
      section: "1반",
      takesApplications: true,
      capacity: 15,
      instructorId: null,
      instructorName: null,
      schedules: [],
    },
    {
      id: 20,
      termId: 1,
      number: null,
      subjectId: 2,
      subjectName: "요가",
      level: "중급",
      section: null,
      takesApplications: true,
      capacity: 10,
      instructorId: null,
      instructorName: null,
      schedules: [],
    },
    {
      id: 30,
      termId: 1,
      number: null,
      subjectId: 3,
      subjectName: "탁구",
      level: null,
      section: null,
      takesApplications: true,
      capacity: 8,
      instructorId: null,
      instructorName: null,
      schedules: [],
    },
  ];

  const statuses: CourseStatusResponse[] = [
    {
      courseId: 10,
      applicationCount: 21,
      guaranteedCount: 2,
      selectionStage: "closed",
      selectionSummary: {
        selected: 14,
        unconfirmed: 2,
        waitlisted: 7,
        withdrawn: 1,
        openSeats: 1,
        nextAdditional: { kind: "waitlisted", waitlistNumber: 8 },
      },
    },
    {
      courseId: 20,
      applicationCount: 10,
      guaranteedCount: 0,
      selectionStage: "closed",
      selectionSummary: {
        selected: 10,
        unconfirmed: 0,
        waitlisted: 0,
        withdrawn: 0,
        openSeats: 0,
        nextAdditional: { kind: "waitlisted", waitlistNumber: 1 },
      },
    },
    {
      courseId: 30,
      applicationCount: 5,
      guaranteedCount: 0,
      selectionStage: "drawn",
      selectionSummary: null,
    },
  ];

  test("마감 강좌만 추려 빈자리·미확정 필터와 빈자리 합계를 계산한다", () => {
    const closed = closedCoursesFrom(courses, statuses);
    expect(closed.map((item) => item.course.id)).toEqual([10, 20]);
    expect(totalOpenSeats(closed)).toBe(1);
    expect(
      filterClosedCourses(closed, "open_seats").map((item) => item.course.id),
    ).toEqual([10]);
    expect(
      filterClosedCourses(closed, "unconfirmed").map((item) => item.course.id),
    ).toEqual([10]);
    expect(courseResultMeta(15, closed[0]!.summary)).toBe(
      "당첨 14/15 · 대기 7 · 포기 1",
    );
    expect(courseResultMeta(10, closed[1]!.summary)).toBe(
      "당첨 10/10 · 대기 0",
    );
    expect(courseResultBadge(closed[0]!.summary, true)).toEqual({
      tone: "turn",
      label: "빈자리 1",
    });
    expect(courseResultBadge(closed[1]!.summary, true)).toEqual({
      tone: "ok",
      label: "확정 완료",
    });
    expect(courseResultBadge(closed[1]!.summary, false)).toEqual({
      tone: "neutral",
      label: "빈자리 없음",
    });
  });

  test("자유 수강 강좌는 선발 결과 목록에서 뺀다 (BR-T9)", () => {
    const openCourse: CourseResponse = {
      ...courses[0]!,
      id: 40,
      subjectName: "탁구",
      takesApplications: false,
      capacity: null,
    };
    const closed = closedCoursesFrom(
      [...courses, openCourse],
      [...statuses, { ...statuses[0]!, courseId: 40 }],
    );
    expect(closed.map((item) => item.course.id)).toEqual([10, 20]);
  });
});

describe("확정 받기 계산", () => {
  const selected = [
    {
      member: {
        applicationId: 3,
        memberName: "최일반확정",
        memberNo: "12-00036",
      },
      phoneNumber: null,
      guaranteed: false,
      waitlistNumber: null,
      confirmed: true,
    },
    {
      member,
      phoneNumber: null,
      guaranteed: true,
      waitlistNumber: null,
      confirmed: true,
    },
    {
      member: {
        applicationId: 2,
        memberName: "박미확정",
        memberNo: "12-00035",
      },
      phoneNumber: "01012345678",
      guaranteed: false,
      waitlistNumber: null,
      confirmed: false,
    },
  ];

  test("확정 인원과 진행 문구를 만든다", () => {
    expect(confirmedCount(selected)).toBe(2);
    expect(confirmationProgressLabel(selected)).toBe("확정 2 · 미확정 1");
    expect(confirmationProgressLabel([])).toBe("확정 0 · 미확정 0");
  });

  test("미확정 -> 우선 확정 -> 일반 확정 순으로 정렬한다", () => {
    expect(orderSelected(selected).map((item) => item.member.memberNo)).toEqual(
      ["12-00035", "12-00034", "12-00036"],
    );
  });

  test("미확정만 보기를 켜면 확정하지 않은 당첨자만 남긴다", () => {
    expect(filterSelected(selected, false)).toHaveLength(3);
    expect(
      filterSelected(selected, true).map((item) => item.member.memberNo),
    ).toEqual(["12-00035"]);
  });
});

describe("선발 결과 토스트 문구", () => {
  test("확정·포기·연락·바로잡기와 명단 저장 문구를 규칙대로 만든다", () => {
    expect(resultActionToast("홍길동", "confirm")).toEqual({
      title: "확정",
      detail: "홍길동",
    });
    expect(resultActionToast("홍길동", "withdraw")).toEqual({
      title: "포기",
      detail: "홍길동",
    });
    expect(resultActionToast("홍길동", "accepted")).toEqual({
      title: "수락",
      detail: "홍길동 → 당첨",
    });
    expect(resultActionToast("홍길동", "declined")).toEqual({
      title: "거절",
      detail: "홍길동 → 포기",
    });
    expect(resultActionToast("홍길동", "unreachable")).toEqual({
      title: "연락 안 됨",
      detail: "홍길동 · 대기 유지",
    });
    expect(resultActionToast("홍길동", "correct")).toEqual({
      title: "포기 바로잡기",
      detail: "홍길동",
    });
    expect(resultActionToast("홍길동", "correctConfirmation")).toEqual({
      title: "확정 바로잡기",
      detail: "홍길동",
    });
    expect(rosterSavedToast("/tmp/roster.xlsx")).toEqual({
      title: "명단 저장",
      detail: "/tmp/roster.xlsx",
    });
  });
});
