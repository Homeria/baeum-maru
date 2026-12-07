import { describe, expect, test } from "vitest";
import {
  confirmationProgressLabel,
  confirmedCount,
  filterSelected,
  matchesQuery,
  memberLabel,
  openSeatsLabel,
  restoreLabel,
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

describe("확정 받기 계산", () => {
  const selected = [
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
      phoneNumber: null,
      guaranteed: false,
      waitlistNumber: null,
      confirmed: false,
    },
  ];

  test("확정 인원과 진행 문구를 만든다", () => {
    expect(confirmedCount(selected)).toBe(1);
    expect(confirmationProgressLabel(selected)).toBe("확정 1 / 당첨 2");
    expect(confirmationProgressLabel([])).toBe("확정 0 / 당첨 0");
  });

  test("미확정만 보기를 켜면 확정하지 않은 당첨자만 남긴다", () => {
    expect(filterSelected(selected, false)).toHaveLength(2);
    expect(
      filterSelected(selected, true).map((item) => item.member.memberNo),
    ).toEqual(["12-00035"]);
  });
});
