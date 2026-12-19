import { describe, expect, test } from "vitest";
import { HostError } from "../../../api/client";
import {
  EMPTY_MEMBER_FORM,
  firstErrorField,
  memberAddedToast,
  memberDeletedToast,
  memberFormErrorsFrom,
  memberFormValuesFrom,
  memberUpdatedToast,
  toMemberRequest,
} from "./memberFormData";

describe("toMemberRequest", () => {
  test("비운 선택 칸은 null로 보낸다", () => {
    const request = toMemberRequest({
      ...EMPTY_MEMBER_FORM,
      memberNo: "00001",
      name: "회원1",
      phoneNumber: "010-0000-0001",
    });

    expect(request).toEqual({
      memberNo: "00001",
      name: "회원1",
      phoneNumber: "010-0000-0001",
      birthDate: null,
      gender: null,
    });
  });

  test("채운 선택 칸은 그대로 보낸다", () => {
    const request = toMemberRequest({
      ...EMPTY_MEMBER_FORM,
      birthDate: "1950-03-01",
      gender: "female",
    });

    expect(request.birthDate).toBe("1950-03-01");
    expect(request.gender).toBe("female");
  });
});

describe("memberFormErrorsFrom", () => {
  test("입력 오류는 칸마다 나눈다", () => {
    const error = new HostError(
      422,
      "입력을 확인해 주세요",
      "INVALID_INPUT",
      null,
      [
        { field: "name", message: "이름을 입력해 주세요" },
        {
          field: "phoneNumber",
          message: "연락처는 0으로 시작하는 숫자 9~11자리입니다",
        },
      ],
    );

    const errors = memberFormErrorsFrom(error);

    expect(errors.fields).toEqual({
      name: "이름을 입력해 주세요",
      phoneNumber: "연락처는 0으로 시작하는 숫자 9~11자리입니다",
    });
    expect(errors.form).toBeNull();
  });

  test("회원번호가 겹치면 회원번호 칸에 붙인다", () => {
    const error = new HostError(
      409,
      "이미 있는 회원번호입니다",
      "DUPLICATE_MEMBER_NO",
      "BR-M2",
    );

    expect(memberFormErrorsFrom(error).fields).toEqual({
      memberNo: "이미 있는 회원번호입니다",
    });
  });
});

describe("firstErrorField", () => {
  test("화면에서 가장 위 칸을 고른다", () => {
    expect(firstErrorField({ phoneNumber: "a", name: "b" })).toBe("name");
  });
});

describe("memberFormValuesFrom", () => {
  const member = {
    id: 1,
    memberNo: "00001",
    name: "회원1",
    phoneNumber: "01000000001",
    birthDate: null,
    gender: null,
    createdAt: "2026-11-15T00:00:00.000Z",
    updatedAt: "2026-11-15T00:00:00.000Z",
  };

  test("연락처에 하이픈을 넣고 빈 선택 칸은 빈 글자로", () => {
    expect(memberFormValuesFrom(member)).toEqual({
      memberNo: "00001",
      name: "회원1",
      phoneNumber: "010-0000-0001",
      birthDate: "",
      gender: "",
    });
  });

  test("채운 선택 칸은 그대로", () => {
    const values = memberFormValuesFrom({
      ...member,
      birthDate: "1950-03-01",
      gender: "male",
    });

    expect(values.birthDate).toBe("1950-03-01");
    expect(values.gender).toBe("male");
  });
});

describe("회원 토스트 문구", () => {
  test("추가·수정·삭제 문구를 규칙대로 만들고 하이픈·공백만 다른 값은 바뀐 것으로 보지 않는다", () => {
    const base = {
      memberNo: "14-12345",
      name: "홍길동",
      phoneNumber: "010-1234-5678",
      birthDate: "1945-11-23",
      gender: "male" as const,
    };

    expect(memberAddedToast(base)).toEqual({
      title: "회원 추가",
      detail: "홍길동(남) · 1945-11-23 · 14-12345",
    });
    expect(memberAddedToast({ ...base, birthDate: "", gender: "" })).toEqual({
      title: "회원 추가",
      detail: "홍길동 · 14-12345",
    });

    // 연락처 하이픈·공백 유무와 앞뒤 공백만 다르면 바뀐 내용 없음
    expect(
      memberUpdatedToast(base, {
        ...base,
        name: " 홍길동 ",
        phoneNumber: "010 1234 5678",
      }),
    ).toEqual({
      title: "회원 수정",
      detail: "홍길동 · 바뀐 내용 없음",
    });

    // 연락처를 공백으로 입력해 바꿨을 때도 저장 모양(하이픈)으로 보여 준다
    expect(
      memberUpdatedToast(base, {
        ...base,
        phoneNumber: "010 9999 8888",
      }),
    ).toEqual({
      title: "회원 수정",
      detail: "홍길동 · 연락처 010-1234-5678 → 010-9999-8888",
    });

    // 두 칸 수정
    expect(
      memberUpdatedToast(base, {
        ...base,
        memberNo: "17-12345",
        gender: "female",
      }),
    ).toEqual({
      title: "회원 수정",
      detail: "홍길동 · 회원번호 14-12345 → 17-12345 · 성별 남 → 여",
    });

    // 세 칸 이상 수정
    expect(
      memberUpdatedToast(base, {
        ...base,
        memberNo: "17-12345",
        phoneNumber: "010-9999-8888",
        birthDate: "",
      }),
    ).toEqual({
      title: "회원 수정",
      detail: "홍길동 · 회원번호, 연락처, 생년월일",
    });

    expect(
      memberDeletedToast({ name: "홍길동", memberNo: "14-12345" }),
    ).toEqual({
      title: "회원 삭제",
      detail: "홍길동 · 14-12345",
    });
  });
});
