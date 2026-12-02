import { describe, expect, test } from "vitest";
import { HostError } from "../../../api/client";
import type { InstructorResponse } from "../../../api/generated/InstructorResponse";
import {
  courseInstructorLabel,
  duplicateCourseInstructorNames,
  duplicateInstructorNames,
  instructorFormErrorsFrom,
  instructorFormValuesFrom,
  instructorLabel,
  toInstructorRequest,
} from "./instructorFormData";

const KIM_65: InstructorResponse = { id: 1, name: "김강사", birthYear: 1965 };
const KIM_72: InstructorResponse = { id: 2, name: "김강사", birthYear: 1972 };
const KIM_NONE: InstructorResponse = { id: 3, name: "김강사", birthYear: null };
const LEE: InstructorResponse = { id: 4, name: "이강사", birthYear: null };

describe("toInstructorRequest", () => {
  test("비운 생년은 null이고 숫자 생년은 정수로 보낸다", () => {
    expect(toInstructorRequest({ name: "이강사", birthYear: "" })).toEqual({
      name: "이강사",
      birthYear: null,
    });
    expect(toInstructorRequest({ name: "김강사", birthYear: "1965" })).toEqual({
      name: "김강사",
      birthYear: 1965,
    });
  });

  test("숫자가 아닌 생년 글자는 0으로 보내 서버 422 검증을 탄다", () => {
    expect(
      toInstructorRequest({ name: "김강사", birthYear: "1965.5" }).birthYear,
    ).toBe(0);
  });

  test("고칠 강사의 값을 폼으로 채운다", () => {
    expect(instructorFormValuesFrom(KIM_65)).toEqual({
      name: "김강사",
      birthYear: "1965",
    });
    expect(instructorFormValuesFrom(LEE)).toEqual({
      name: "이강사",
      birthYear: "",
    });
  });
});

describe("동명이인 구분 표시 (BR-I1)", () => {
  test("이름이 같은 강사만 생년 또는 생년 없음으로 구분한다", () => {
    const duplicates = duplicateInstructorNames([
      KIM_65,
      KIM_72,
      KIM_NONE,
      LEE,
    ]);

    expect(instructorLabel(KIM_65, duplicates)).toBe("김강사(1965)");
    expect(instructorLabel(KIM_72, duplicates)).toBe("김강사(1972)");
    expect(instructorLabel(KIM_NONE, duplicates)).toBe("김강사(생년 없음)");
    expect(instructorLabel(LEE, duplicates)).toBe("이강사");
  });

  test("강좌 응답에서도 동명이인을 생년으로 구분하고 미지정은 빈 글자다", () => {
    const courses = [
      { instructorId: 1, instructorName: "김강사", instructorBirthYear: 1965 },
      { instructorId: 2, instructorName: "김강사", instructorBirthYear: 1972 },
      { instructorId: 4, instructorName: "이강사", instructorBirthYear: null },
      { instructorId: null, instructorName: null, instructorBirthYear: null },
    ];
    const duplicates = duplicateCourseInstructorNames(courses);

    expect(courseInstructorLabel(courses[0], duplicates)).toBe("김강사(1965)");
    expect(courseInstructorLabel(courses[1], duplicates)).toBe("김강사(1972)");
    expect(courseInstructorLabel(courses[2], duplicates)).toBe("이강사");
    expect(courseInstructorLabel(courses[3], duplicates)).toBe("");
  });
});

describe("instructorFormErrorsFrom", () => {
  test("입력 오류(422)를 칸마다 붙이고 사용 중(409)은 전체 문구로 둔다", () => {
    const invalid = new HostError(
      422,
      "입력값을 확인해 주세요",
      "INVALID_INPUT",
      null,
      [
        { field: "name", message: "이름을 입력해 주세요" },
        {
          field: "birthYear",
          message: "생년은 1900~2026 사이로 입력해 주세요",
        },
      ],
    );
    expect(instructorFormErrorsFrom(invalid)).toEqual({
      fields: {
        name: "이름을 입력해 주세요",
        birthYear: "생년은 1900~2026 사이로 입력해 주세요",
      },
      form: null,
    });

    const inUse = new HostError(
      409,
      "강좌에서 쓰고 있는 강사는 지울 수 없습니다",
      "INSTRUCTOR_IN_USE",
      "BR-I2",
    );
    expect(instructorFormErrorsFrom(inUse)).toEqual({
      fields: {},
      form: "강좌에서 쓰고 있는 강사는 지울 수 없습니다",
    });
  });
});
