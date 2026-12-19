import { describe, expect, test } from "vitest";
import { HostError } from "../../../api/client";
import type { InstructorResponse } from "../../../api/generated/InstructorResponse";
import {
  courseInstructorLabel,
  duplicateInstructorNames,
  instructorCreatedToast,
  instructorDeletedToast,
  instructorFormErrorsFrom,
  instructorFormValuesFrom,
  instructorLabel,
  instructorLabelsById,
  instructorUpdatedToast,
  toInstructorRequest,
} from "./instructorFormData";

const KIM_1: InstructorResponse = {
  id: 1,
  name: "김강사",
  phone: "01000009001",
  memo: "수채화 전문",
};
const KIM_2: InstructorResponse = {
  id: 2,
  name: "김강사",
  phone: "01000009002",
  memo: null,
};
const LEE: InstructorResponse = {
  id: 3,
  name: "이강사",
  phone: "01000009003",
  memo: "화·목 오전 가능",
};

describe("toInstructorRequest", () => {
  test("비웠거나 공백뿐인 메모는 null로 보내고 내용이 있으면 그대로 보낸다", () => {
    expect(
      toInstructorRequest({
        name: "이강사",
        phone: "010-0000-9003",
        memo: "  ",
      }),
    ).toEqual({
      name: "이강사",
      phone: "010-0000-9003",
      memo: null,
    });
    expect(
      toInstructorRequest({
        name: "김강사",
        phone: "01000009001",
        memo: "수채화 전문",
      }),
    ).toEqual({
      name: "김강사",
      phone: "01000009001",
      memo: "수채화 전문",
    });
  });

  test("고칠 강사의 휴대전화를 하이픈 형식으로 채운다", () => {
    expect(instructorFormValuesFrom(KIM_1)).toEqual({
      name: "김강사",
      phone: "010-0000-9001",
      memo: "수채화 전문",
    });
    expect(instructorFormValuesFrom(KIM_2)).toEqual({
      name: "김강사",
      phone: "010-0000-9002",
      memo: "",
    });
  });
});

describe("동명이인 구분 표시 (BR-I1)", () => {
  test("이름이 같은 강사만 휴대전화 뒷자리 4개로 구분한다", () => {
    const duplicates = duplicateInstructorNames([KIM_1, KIM_2, LEE]);

    expect(instructorLabel(KIM_1, duplicates)).toBe("김강사(9001)");
    expect(instructorLabel(KIM_2, duplicates)).toBe("김강사(9002)");
    expect(instructorLabel(LEE, duplicates)).toBe("이강사");
  });

  test("강좌 응답은 강사 목록 맵에서 동명이인 표시 이름을 찾고, 없으면 이름 그대로 쓴다", () => {
    const labels = instructorLabelsById([KIM_1, KIM_2, LEE]);

    expect(
      courseInstructorLabel(
        { instructorId: 1, instructorName: "김강사" },
        labels,
      ),
    ).toBe("김강사(9001)");
    expect(
      courseInstructorLabel(
        { instructorId: 2, instructorName: "김강사" },
        labels,
      ),
    ).toBe("김강사(9002)");
    expect(
      courseInstructorLabel(
        { instructorId: 3, instructorName: "이강사" },
        labels,
      ),
    ).toBe("이강사");
    expect(
      courseInstructorLabel(
        { instructorId: null, instructorName: null },
        labels,
      ),
    ).toBe("");
    // 강사 목록이 아직 없을 때도 강좌 응답의 이름으로 표시한다
    expect(
      courseInstructorLabel({ instructorId: 1, instructorName: "김강사" }),
    ).toBe("김강사");
  });
});

describe("instructorFormErrorsFrom", () => {
  test("입력 오류(422)를 이름·휴대전화·메모 칸에 붙이고 사용 중(409)은 전체 문구로 둔다", () => {
    const invalid = new HostError(
      422,
      "입력값을 확인해 주세요",
      "INVALID_INPUT",
      null,
      [
        { field: "name", message: "이름을 입력해 주세요" },
        { field: "phone", message: "휴대전화 번호를 확인해 주세요" },
        { field: "memo", message: "메모는 200자 이하로 입력해 주세요" },
      ],
    );
    expect(instructorFormErrorsFrom(invalid)).toEqual({
      fields: {
        name: "이름을 입력해 주세요",
        phone: "휴대전화 번호를 확인해 주세요",
        memo: "메모는 200자 이하로 입력해 주세요",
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

describe("강사 토스트 문구", () => {
  test("등록(휴대전화 미포함)·수정(메모 값 미노출)·삭제 문구를 규칙대로 만든다", () => {
    expect(instructorCreatedToast({ name: "김강사" })).toEqual({
      title: "강사 등록",
      detail: "김강사",
    });
    expect(
      instructorUpdatedToast(
        { name: "김강사", phone: "010-1111-2222", memo: "이전 메모" },
        { name: "김강사", phone: "010 1111 2222", memo: "새 메모" },
      ),
    ).toEqual({
      title: "강사 수정",
      detail: "김강사 · 메모 변경",
    });
    expect(
      instructorUpdatedToast(
        { name: "김강사", phone: "010-1111-2222", memo: "" },
        { name: "김강사", phone: "010 9999 8888", memo: "" },
      ),
    ).toEqual({
      title: "강사 수정",
      detail: "김강사 · 휴대전화 010-1111-2222 → 010-9999-8888",
    });
    expect(instructorDeletedToast("김강사")).toEqual({
      title: "강사 삭제",
      detail: "김강사",
    });
  });
});
