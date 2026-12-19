import { describe, expect, test } from "vitest";
import { HostError } from "../../../api/client";
import type { TermResponse } from "../../../api/generated/TermResponse";
import {
  hasTermInfoErrors,
  termSetupErrorsFrom,
  termSetupNotice,
  termSetupSteps,
  toTermSetupRequest,
  validateTermInfoStep,
} from "./termSetupData";

const EXISTING_TERMS: readonly TermResponse[] = [
  {
    id: 2,
    name: "2027년 1학기",
    startsOn: "2027-03-02",
    endsOn: "2027-06-30",
    confirmationRequired: true,
    timeOverlapRule: true,
    sameSubjectRule: true,
    maxApplications: null,
    courseCount: 0,
  },
];

describe("termSetupSteps", () => {
  test("지난 학기가 있으면 3단계 모두 보여 준다", () => {
    expect(termSetupSteps(true).map((step) => step.key)).toEqual([
      "info",
      "courses",
      "confirm",
    ]);
  });

  test("지난 학기가 없으면 강좌 가져오기 단계를 건너뛴다", () => {
    expect(termSetupSteps(false).map((step) => step.key)).toEqual([
      "info",
      "confirm",
    ]);
  });
});

describe("validateTermInfoStep", () => {
  const RULE_DEFAULTS = {
    timeOverlapRule: true,
    sameSubjectRule: true,
    maxApplications: "",
  };

  test("올바른 학기 정보는 오류가 없다 (하루짜리 학기 포함, BR-T2)", () => {
    const errors = validateTermInfoStep(
      {
        name: "2027년 2학기",
        startsOn: "2027-09-01",
        endsOn: "2027-09-01",
        confirmationRequired: false,
        ...RULE_DEFAULTS,
      },
      EXISTING_TERMS,
    );
    expect(hasTermInfoErrors(errors)).toBe(false);
  });

  test("빈 칸과 잘못된 날짜 형식을 각 칸 오류로 잡는다", () => {
    const errors = validateTermInfoStep(
      {
        name: "   ",
        startsOn: "2027-02-30",
        endsOn: "",
        confirmationRequired: false,
        ...RULE_DEFAULTS,
      },
      EXISTING_TERMS,
    );
    expect(errors.fields.name).toBeDefined();
    expect(errors.fields.startsOn).toBeDefined();
    expect(errors.fields.endsOn).toBeDefined();
  });

  test("종료일이 시작일보다 앞서면 종료일 칸 오류를 낸다 (BR-T2)", () => {
    const errors = validateTermInfoStep(
      {
        name: "2027년 2학기",
        startsOn: "2027-09-10",
        endsOn: "2027-09-01",
        confirmationRequired: false,
        ...RULE_DEFAULTS,
      },
      EXISTING_TERMS,
    );
    expect(errors.fields).toEqual({
      endsOn: "종료일은 시작일보다 앞설 수 없습니다",
    });
  });

  test("이미 있는 학기 이름과 같으면 이름 칸 오류를 낸다 (BR-T1)", () => {
    const errors = validateTermInfoStep(
      {
        name: " 2027년 1학기 ",
        startsOn: "2027-09-01",
        endsOn: "2027-12-20",
        confirmationRequired: false,
        ...RULE_DEFAULTS,
      },
      EXISTING_TERMS,
    );
    expect(errors.fields).toEqual({
      name: "같은 이름의 학기가 있습니다",
    });
  });

  test("최대 신청 개수가 1~50 범위를 벗어나면 maxApplications 오류를 낸다 (BR-A3)", () => {
    const zero = validateTermInfoStep(
      {
        name: "2027년 2학기",
        startsOn: "2027-09-01",
        endsOn: "2027-12-20",
        confirmationRequired: false,
        ...RULE_DEFAULTS,
        maxApplications: "0",
      },
      EXISTING_TERMS,
    );
    expect(zero.fields.maxApplications).toBeDefined();

    const over = validateTermInfoStep(
      {
        name: "2027년 2학기",
        startsOn: "2027-09-01",
        endsOn: "2027-12-20",
        confirmationRequired: false,
        ...RULE_DEFAULTS,
        maxApplications: "51",
      },
      EXISTING_TERMS,
    );
    expect(over.fields.maxApplications).toBeDefined();
  });
});

describe("toTermSetupRequest", () => {
  const VALUES = {
    name: "2027년 2학기",
    startsOn: "2027-09-01",
    endsOn: "2027-12-20",
    confirmationRequired: true,
    timeOverlapRule: true,
    sameSubjectRule: true,
    maxApplications: "",
  };

  test("가져올 강좌가 있으면 fromTermId와 courseIds를 함께 싣는다", () => {
    expect(toTermSetupRequest(VALUES, 2, [10, 11])).toEqual({
      name: "2027년 2학기",
      startsOn: "2027-09-01",
      endsOn: "2027-12-20",
      confirmationRequired: true,
      timeOverlapRule: true,
      sameSubjectRule: true,
      maxApplications: null,
      fromTermId: 2,
      courseIds: [10, 11],
    });
  });

  test("강좌를 하나도 고르지 않으면 fromTermId를 null로 보낸다", () => {
    expect(toTermSetupRequest(VALUES, 2, [])).toEqual({
      name: "2027년 2학기",
      startsOn: "2027-09-01",
      endsOn: "2027-12-20",
      confirmationRequired: true,
      timeOverlapRule: true,
      sameSubjectRule: true,
      maxApplications: null,
      fromTermId: null,
      courseIds: [],
    });
  });
});

describe("termSetupErrorsFrom", () => {
  test("이름 겹침(409)은 1단계 이름 칸으로 보낸다", () => {
    const error = new HostError(
      409,
      "같은 이름의 학기가 있습니다",
      "DUPLICATE_TERM_NAME",
      "BR-T1",
    );
    expect(termSetupErrorsFrom(error)).toEqual({
      step: "info",
      termErrors: {
        fields: { name: "같은 이름의 학기가 있습니다" },
        form: null,
      },
      courseError: null,
      formError: null,
    });
  });

  test("학기 칸 오류와 courseIds 오류가 함께 오면 1단계로 보낸다", () => {
    const error = new HostError(
      422,
      "입력값을 확인해 주세요",
      "INVALID_INPUT",
      null,
      [
        { field: "endsOn", message: "종료일은 시작일보다 앞설 수 없습니다" },
        { field: "courseIds", message: "고른 학기의 강좌가 아닙니다" },
      ],
    );
    expect(termSetupErrorsFrom(error)).toEqual({
      step: "info",
      termErrors: {
        fields: { endsOn: "종료일은 시작일보다 앞설 수 없습니다" },
        form: null,
      },
      courseError: "고른 학기의 강좌가 아닙니다",
      formError: null,
    });
  });

  test("원본 학기 없음(TERM_NOT_FOUND)은 2단계로 보낸다", () => {
    const error = new HostError(
      404,
      "가져올 학기를 찾지 못했습니다",
      "TERM_NOT_FOUND",
      null,
    );
    expect(termSetupErrorsFrom(error)).toEqual({
      step: "courses",
      termErrors: { fields: {}, form: null },
      courseError: "가져올 학기를 찾지 못했습니다",
      formError: null,
    });
  });

  test("courseIds만 422로 오면 2단계로 보낸다", () => {
    const error = new HostError(
      422,
      "입력값을 확인해 주세요",
      "INVALID_INPUT",
      null,
      [{ field: "courseIds", message: "고른 학기의 강좌가 아닙니다" }],
    );
    expect(termSetupErrorsFrom(error)).toEqual({
      step: "courses",
      termErrors: { fields: {}, form: null },
      courseError: "고른 학기의 강좌가 아닙니다",
      formError: null,
    });
  });

  test("최대 신청 개수 422 오류는 1단계 해당 칸으로 보낸다 (BR-A3)", () => {
    const error = new HostError(
      422,
      "입력값을 확인해 주세요",
      "INVALID_INPUT",
      null,
      [{ field: "maxApplications", message: "1~50 사이로 입력해 주세요" }],
    );
    expect(termSetupErrorsFrom(error)).toEqual({
      step: "info",
      termErrors: {
        fields: { maxApplications: "1~50 사이로 입력해 주세요" },
        form: null,
      },
      courseError: null,
      formError: null,
    });
  });

  test("그 밖의 오류는 확인 단계 전체 오류로 남긴다", () => {
    const error = new HostError(
      500,
      "잠시 뒤 다시 시도해 주세요",
      "INTERNAL",
      null,
    );
    expect(termSetupErrorsFrom(error)).toEqual({
      step: "confirm",
      termErrors: { fields: {}, form: null },
      courseError: null,
      formError: "잠시 뒤 다시 시도해 주세요",
    });
  });
});

describe("termSetupNotice", () => {
  test("강좌를 가져온 수에 따라 완료 문구를 만든다", () => {
    const term = {
      name: "2027년 2학기",
      startsOn: "2027-09-01",
      endsOn: "2027-12-20",
    };
    expect(termSetupNotice(term, 10)).toEqual({
      title: "새 학기 준비",
      detail: "2027년 2학기 · 강좌 10개 가져옴",
    });
    expect(termSetupNotice(term, 0)).toEqual({
      title: "학기 등록",
      detail: "2027년 2학기 · 2027-09-01 ~ 2027-12-20",
    });
  });
});
