import { describe, expect, test } from "vitest";
import { HostError } from "../../../api/client";
import type { TermResponse } from "../../../api/generated/TermResponse";
import {
  currentTerm,
  defaultConfirmationRequired,
  defaultTermSettings,
  matchesTermFilter,
  termCreatedToast,
  termDeletedToast,
  termFormErrorsFrom,
  termFormValuesFrom,
  termPeriodLabel,
  termRuleSummary,
  termSettingsSummary,
  termShortPeriodLabel,
  termStatus,
  termUpdatedToast,
  toTermRequest,
  validateMaxApplications,
} from "./termFormData";

function term(
  id: number,
  name: string,
  startsOn: string,
  overrides: Partial<TermResponse> = {},
): TermResponse {
  return {
    id,
    name,
    startsOn,
    endsOn: "2027-12-31",
    confirmationRequired: false,
    timeOverlapRule: true,
    sameSubjectRule: true,
    maxApplications: null,
    courseCount: 0,
    ...overrides,
  };
}

const TERMS = [
  term(2, "2027년 2학기", "2027-09-01", {
    confirmationRequired: true,
    timeOverlapRule: false,
    sameSubjectRule: true,
    maxApplications: 3,
  }),
  term(1, "2027년 1학기", "2027-03-02"),
];

describe("currentTerm", () => {
  test("고른 학기가 있으면 그 학기", () => {
    expect(currentTerm(TERMS, 1)?.name).toBe("2027년 1학기");
  });

  test("고르지 않았으면 시작일이 가장 늦은 학기(목록 맨 앞)", () => {
    expect(currentTerm(TERMS, null)?.name).toBe("2027년 2학기");
  });

  test("고른 학기가 지워졌으면 맨 앞 학기로", () => {
    expect(currentTerm(TERMS, 99)?.name).toBe("2027년 2학기");
  });

  test("학기가 없으면 null", () => {
    expect(currentTerm([], null)).toBeNull();
  });
});

describe("toTermRequest", () => {
  test("비운 날짜와 최대 신청 개수는 null이고 규칙 값을 그대로 싣는다", () => {
    expect(
      toTermRequest({
        name: "2027년 1학기",
        startsOn: "",
        endsOn: "",
        confirmationRequired: true,
        timeOverlapRule: false,
        sameSubjectRule: true,
        maxApplications: "",
      }),
    ).toEqual({
      name: "2027년 1학기",
      startsOn: null,
      endsOn: null,
      confirmationRequired: true,
      timeOverlapRule: false,
      sameSubjectRule: true,
      maxApplications: null,
    });
  });

  test("최대 신청 개수를 숫자로 바꾸고 숫자가 아닌 글자는 0으로 보내 검증을 탄다", () => {
    expect(
      toTermRequest({
        name: "2027년 2학기",
        startsOn: "2027-09-01",
        endsOn: "2027-12-20",
        confirmationRequired: false,
        timeOverlapRule: true,
        sameSubjectRule: false,
        maxApplications: "3",
      }).maxApplications,
    ).toBe(3);

    expect(
      toTermRequest({
        name: "2027년 2학기",
        startsOn: "2027-09-01",
        endsOn: "2027-12-20",
        confirmationRequired: false,
        timeOverlapRule: true,
        sameSubjectRule: false,
        maxApplications: "1.5",
      }).maxApplications,
    ).toBe(0);
  });
});

describe("defaultTermSettings", () => {
  test("최근 학기(목록 맨 앞)의 확정 받기와 신청 규칙 설정을 복사한다", () => {
    expect(defaultTermSettings(TERMS)).toEqual({
      confirmationRequired: true,
      timeOverlapRule: false,
      sameSubjectRule: true,
      maxApplications: "3",
    });
    expect(defaultTermSettings([])).toEqual({
      confirmationRequired: false,
      timeOverlapRule: true,
      sameSubjectRule: true,
      maxApplications: "",
    });
    expect(defaultConfirmationRequired(TERMS)).toBe(true);
    expect(defaultConfirmationRequired([])).toBe(false);
  });

  test("고칠 학기의 설정 값을 폼에 채운다", () => {
    expect(termFormValuesFrom(TERMS[0])).toMatchObject({
      confirmationRequired: true,
      timeOverlapRule: false,
      sameSubjectRule: true,
      maxApplications: "3",
    });
    expect(termFormValuesFrom(TERMS[1])).toMatchObject({
      confirmationRequired: false,
      timeOverlapRule: true,
      sameSubjectRule: true,
      maxApplications: "",
    });
  });
});

describe("validateMaxApplications", () => {
  test("빈 칸과 1~50 정수는 통과하고 범위 밖이나 소수는 오류를 낸다", () => {
    expect(validateMaxApplications("")).toBeNull();
    expect(validateMaxApplications("1")).toBeNull();
    expect(validateMaxApplications("50")).toBeNull();
    expect(validateMaxApplications("0")).not.toBeNull();
    expect(validateMaxApplications("51")).not.toBeNull();
    expect(validateMaxApplications("2.5")).not.toBeNull();
  });
});

describe("termRuleSummary", () => {
  test("세 신청 규칙 상태를 한 줄로 요약한다", () => {
    expect(
      termRuleSummary({
        timeOverlapRule: true,
        sameSubjectRule: false,
        maxApplications: "3",
      }),
    ).toBe("시간 겹침 금지 · 같은 과목 중복 허용 · 최대 3개");

    expect(
      termRuleSummary({
        timeOverlapRule: false,
        sameSubjectRule: true,
        maxApplications: "",
      }),
    ).toBe("시간 겹침 허용 · 같은 과목 중복 금지 · 최대 신청 개수 제한 없음");
  });
});

describe("termPeriodLabel", () => {
  test("시작일 ~ 종료일", () => {
    expect(termPeriodLabel(term(1, "2027년 1학기", "2027-09-01"))).toBe(
      "2027-09-01 ~ 2027-12-31",
    );
  });
});

describe("termShortPeriodLabel", () => {
  test("같은 해면 뒤쪽 연도를 줄이고 해가 바뀌면 연도를 함께 쓴다", () => {
    expect(
      termShortPeriodLabel({ startsOn: "2026-06-01", endsOn: "2026-08-31" }),
    ).toBe("2026-06-01 ~ 08-31");
    expect(
      termShortPeriodLabel({ startsOn: "2026-12-01", endsOn: "2027-02-28" }),
    ).toBe("2026-12-01 ~ 2027-02-28");
  });
});

describe("termStatus와 matchesTermFilter", () => {
  const upcoming = term(1, "예정 학기", "2026-09-01", { endsOn: "2026-11-30" });
  const active = term(2, "진행 학기", "2026-06-01", { endsOn: "2026-08-31" });
  const ended = term(3, "종료 학기", "2026-03-01", { endsOn: "2026-05-31" });
  const today = "2026-07-15";

  test("오늘 날짜 기준으로 예정·진행 중·종료를 나눈다", () => {
    expect(termStatus(upcoming, today)).toBe("upcoming");
    expect(termStatus(active, today)).toBe("active");
    expect(termStatus(ended, today)).toBe("ended");
  });

  test("예정·진행 중과 종료 필터가 알맞게 걸러진다", () => {
    expect(matchesTermFilter(upcoming, "open", today)).toBe(true);
    expect(matchesTermFilter(active, "open", today)).toBe(true);
    expect(matchesTermFilter(ended, "open", today)).toBe(false);
    expect(matchesTermFilter(ended, "ended", today)).toBe(true);
    expect(matchesTermFilter(active, "ended", today)).toBe(false);
  });
});

describe("termSettingsSummary", () => {
  test("켜진 규칙과 확정 받기만 모아 요약하고 모두 꺼져 있으면 규칙 없음", () => {
    expect(
      termSettingsSummary({
        maxApplications: 4,
        timeOverlapRule: true,
        sameSubjectRule: true,
        confirmationRequired: true,
      }),
    ).toBe("최대 4개 · 시간 겹침 금지 · 같은 과목 금지 · 확정 받기");

    expect(
      termSettingsSummary({
        maxApplications: null,
        timeOverlapRule: false,
        sameSubjectRule: false,
        confirmationRequired: false,
      }),
    ).toBe("규칙 없음");
  });
});

describe("termFormErrorsFrom", () => {
  test("이름이 겹치면 이름 칸에 붙인다 (BR-T1)", () => {
    const error = new HostError(
      409,
      "같은 이름의 학기가 있습니다",
      "DUPLICATE_TERM_NAME",
      "BR-T1",
    );

    expect(termFormErrorsFrom(error).fields).toEqual({
      name: "같은 이름의 학기가 있습니다",
    });
  });

  test("최대 신청 개수 422 오류를 해당 칸에 붙인다 (BR-A3)", () => {
    const error = new HostError(
      422,
      "입력값을 확인해 주세요",
      "INVALID_INPUT",
      null,
      [{ field: "maxApplications", message: "1~50 사이로 입력해 주세요" }],
    );

    expect(termFormErrorsFrom(error).fields).toEqual({
      maxApplications: "1~50 사이로 입력해 주세요",
    });
  });

  test("강좌가 있는 학기를 지우려 하면 전체 문구로 (BR-T5)", () => {
    const message =
      "강좌가 있는 학기는 지울 수 없습니다. 강좌를 먼저 지워 주세요";
    const error = new HostError(409, message, "TERM_IN_USE", "BR-T5");

    expect(termFormErrorsFrom(error)).toEqual({ fields: {}, form: message });
  });
});

describe("학기 토스트 문구", () => {
  test("등록·수정·삭제 문구를 규칙대로 만든다", () => {
    const base = {
      name: "2027년 1학기",
      startsOn: "2027-03-01",
      endsOn: "2027-06-30",
      confirmationRequired: false,
      timeOverlapRule: true,
      sameSubjectRule: true,
      maxApplications: "",
    };

    expect(termCreatedToast(base)).toEqual({
      title: "학기 등록",
      detail: "2027년 1학기 · 2027-03-01 ~ 2027-06-30",
    });
    expect(
      termUpdatedToast(base, {
        ...base,
        confirmationRequired: true,
        maxApplications: "4",
      }),
    ).toEqual({
      title: "학기 수정",
      detail: "2027년 1학기 · 최대 신청 개수 제한 없음 → 4개 · 확정 받기 켬",
    });
    expect(termDeletedToast("2027년 1학기")).toEqual({
      title: "학기 삭제",
      detail: "2027년 1학기",
    });
  });
});
