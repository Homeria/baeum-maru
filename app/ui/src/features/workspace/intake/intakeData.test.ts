import { expect, test } from "vitest";
import { HostError } from "../../../api/client";
import type { AdditionalOutcomeResponse } from "../../../api/generated/AdditionalOutcomeResponse";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import { EMPTY_MEMBER_FORM } from "../members";
import {
  findDuplicateMember,
  hasIntakeInput,
  intakeFormErrorsFrom,
  splitIntakeSubmittedNotices,
  toIntakeRequest,
} from "./intakeData";

const SAMPLE_COURSES: CourseResponse[] = [
  {
    id: 100,
    termId: 1,
    number: null,
    subjectId: 1,
    subjectName: "서예",
    level: "초급",
    section: "1반",
    takesApplications: true,
    capacity: 20,
    instructorId: null,
    instructorName: null,
    schedules: [],
  },
  {
    id: 101,
    termId: 1,
    number: null,
    subjectId: 2,
    subjectName: "요가",
    level: null,
    section: null,
    takesApplications: true,
    capacity: 15,
    instructorId: null,
    instructorName: null,
    schedules: [],
  },
];

test("신규 접수 요청을 만들 때 빈 선택 칸은 null로 두고 마감 강좌의 우선 배정 사유는 뺀다", () => {
  const additional = new Map<number, AdditionalOutcomeResponse>([
    [101, { kind: "selected" }],
  ]);
  const priorities = new Map<number, readonly number[]>([
    [100, [7]],
    [101, [7]],
  ]);

  expect(
    toIntakeRequest({
      member: {
        memberNo: "M010",
        name: "김철수",
        phoneNumber: "010-1111-2222",
        birthDate: "",
        gender: "",
      },
      courseIds: [100, 101],
      priorities,
      overrideReason: null,
      canAssign: true,
      additional,
    }),
  ).toEqual({
    memberNo: "M010",
    name: "김철수",
    phoneNumber: "010-1111-2222",
    birthDate: null,
    gender: null,
    courseIds: [100, 101],
    overrideReason: null,
    priorities: [{ courseId: 100, reasonIds: [7] }],
  });
});

test("우선 배정 권한이 없으면 사유가 남아 있어도 요청에는 비워 보낸다", () => {
  const priorities = new Map<number, readonly number[]>([[100, [7]]]);

  expect(
    toIntakeRequest({
      member: {
        ...EMPTY_MEMBER_FORM,
        memberNo: "M011",
        name: "이영희",
        phoneNumber: "010-3333-4444",
      },
      courseIds: [100],
      priorities,
      overrideReason: "강사 허락",
      canAssign: false,
      additional: new Map(),
    }).priorities,
  ).toEqual([]);
});

test("신규 접수 오류는 회원 칸 오류와 회원번호 중복을 칸에 붙이고 비회원 입력 오류는 전체 문구로 둔다", () => {
  expect(
    intakeFormErrorsFrom(
      new HostError(422, "입력 값을 확인해 주세요", "INVALID_INPUT", "BR-M4", [
        { field: "memberNo", message: "회원번호를 적어 주세요" },
        { field: "courseIds", message: "신청할 강좌를 하나 이상 골라 주세요" },
      ]),
    ),
  ).toEqual({
    fields: { memberNo: "회원번호를 적어 주세요" },
    form: "신청할 강좌를 하나 이상 골라 주세요",
  });

  expect(
    intakeFormErrorsFrom(
      new HostError(
        409,
        "이미 있는 회원번호입니다",
        "DUPLICATE_MEMBER_NO",
        "BR-M2",
      ),
    ),
  ).toEqual({
    fields: { memberNo: "이미 있는 회원번호입니다" },
    form: null,
  });

  expect(
    intakeFormErrorsFrom(
      new HostError(422, "입력 값을 확인해 주세요", "INVALID_INPUT", null, [
        { field: "courseIds", message: "신청할 강좌를 하나 이상 골라 주세요" },
      ]),
    ),
  ).toEqual({
    fields: {},
    form: "신청할 강좌를 하나 이상 골라 주세요",
  });
});

test("입력 여부는 회원 칸이나 고른 강좌가 하나라도 있으면 참이다", () => {
  expect(hasIntakeInput(EMPTY_MEMBER_FORM, [])).toBe(false);
  expect(hasIntakeInput({ ...EMPTY_MEMBER_FORM, name: "김" }, [])).toBe(true);
  expect(hasIntakeInput(EMPTY_MEMBER_FORM, [100])).toBe(true);
});

test("완료 요약은 새 회원 이름·번호와 일반·추가 신청 결과를 알약과 모달로 나눈다", () => {
  const previews = new Map<number, AdditionalOutcomeResponse>([
    [101, { kind: "selected" }],
  ]);

  expect(
    splitIntakeSubmittedNotices(
      "홍길동",
      "M015",
      [
        { id: 1, courseId: 100, additional: null },
        {
          id: 2,
          courseId: 101,
          additional: { kind: "waitlisted", waitlistNumber: 2 },
        },
      ],
      previews,
      SAMPLE_COURSES,
    ),
  ).toEqual({
    auto: null,
    modal: {
      tone: "info",
      title: "대기로 접수",
      subject: "홍길동(M015)",
      items: [{ course: "요가", value: "대기 2번째" }],
      note: "자리가 방금 찼습니다. 회원에게 대기 순번을 알려 주세요. 그 밖에 강좌 1개 신청.",
      containsMemberName: true,
    },
  });

  expect(
    splitIntakeSubmittedNotices(
      "김영희",
      "M016",
      [{ id: 3, courseId: 101, additional: { kind: "selected" } }],
      previews,
      SAMPLE_COURSES,
    ),
  ).toEqual({
    auto: {
      title: "신규 접수",
      detail: "김영희(M016) · 요가 → 바로 당첨",
    },
    modal: null,
  });

  // 회원번호가 비어 있으면 이름만 subject로 쓴다
  expect(
    splitIntakeSubmittedNotices(
      "김영희",
      "",
      [
        {
          id: 4,
          courseId: 101,
          additional: { kind: "waitlisted", waitlistNumber: 2 },
        },
      ],
      previews,
      SAMPLE_COURSES,
    ).modal?.subject,
  ).toBe("김영희");
});

test("기존 회원 중복 판별은 회원번호 일치와 이름·연락처(하이픈 무시) 일치를 모두 찾는다", () => {
  const existing = [
    {
      id: 1,
      memberNo: "26-00141",
      name: "김가나",
      phoneNumber: "01012345678",
      birthDate: null,
      gender: null,
    },
  ];

  expect(
    findDuplicateMember(existing, {
      memberNo: "26-00141",
      name: "다른이름",
      phoneNumber: "010-9999-8888",
    })?.kind,
  ).toBe("memberNo");

  expect(
    findDuplicateMember(existing, {
      memberNo: "26-00999",
      name: "김가나",
      phoneNumber: "010-1234-5678",
    })?.kind,
  ).toBe("nameAndPhone");

  expect(
    findDuplicateMember(existing, {
      memberNo: "26-00999",
      name: "한소라",
      phoneNumber: "010-8234-5678",
    }),
  ).toBeNull();
});

test("신규 접수에 동시 마감 대기 전환이 섞이면 알약 없이 모달 하나에 모두 담는다", () => {
  const previews = new Map<number, AdditionalOutcomeResponse>([
    [101, { kind: "selected" }],
  ]);

  expect(
    splitIntakeSubmittedNotices(
      "홍길동",
      "M015",
      [
        { id: 1, courseId: 100, additional: null },
        {
          id: 2,
          courseId: 101,
          additional: { kind: "waitlisted", waitlistNumber: 1 },
        },
      ],
      previews,
      SAMPLE_COURSES,
    ),
  ).toEqual({
    auto: null,
    modal: {
      tone: "info",
      title: "대기로 접수",
      subject: "홍길동(M015)",
      items: [{ course: "요가", value: "대기 1번째" }],
      note: "자리가 방금 찼습니다. 회원에게 대기 순번을 알려 주세요. 그 밖에 강좌 1개 신청.",
      containsMemberName: true,
    },
  });
});

test("신규 접수에 예상 대기나 동시 마감 대기가 여러 개여도 알약 없이 모달 하나에 모은다", () => {
  const waitlistedPreview = new Map<number, AdditionalOutcomeResponse>([
    [101, { kind: "waitlisted", waitlistNumber: 3 }],
  ]);

  expect(
    splitIntakeSubmittedNotices(
      "홍길동",
      "M015",
      [
        { id: 1, courseId: 100, additional: null },
        {
          id: 2,
          courseId: 101,
          additional: { kind: "waitlisted", waitlistNumber: 3 },
        },
      ],
      waitlistedPreview,
      SAMPLE_COURSES,
    ),
  ).toEqual({
    auto: null,
    modal: {
      tone: "info",
      title: "신규 접수 · 대기 순번",
      subject: "홍길동(M015)",
      items: [{ course: "요가", value: "대기 3번째" }],
      note: "회원 등록과 접수를 마쳤습니다. 강좌별 대기 순번을 알려 주세요. 그 밖에 강좌 1개 신청.",
      containsMemberName: true,
    },
  });

  expect(
    splitIntakeSubmittedNotices(
      "김영희",
      "M016",
      [
        {
          id: 3,
          courseId: 101,
          additional: { kind: "waitlisted", waitlistNumber: 5 },
        },
      ],
      waitlistedPreview,
      SAMPLE_COURSES,
    ),
  ).toEqual({
    auto: null,
    modal: {
      tone: "info",
      title: "신규 접수 · 대기 순번",
      subject: "김영희(M016)",
      items: [{ course: "요가", value: "대기 5번째" }],
      note: "회원 등록과 접수를 마쳤습니다. 강좌별 대기 순번을 알려 주세요.",
      containsMemberName: true,
    },
  });

  // 예상 대기와 동시 마감 대기가 함께 있으면 모달 하나에 모으고 동시 마감 항목에만 설명을 붙인다
  const mixedPreviews = new Map<number, AdditionalOutcomeResponse>([
    [100, { kind: "selected" }],
    [101, { kind: "waitlisted", waitlistNumber: 4 }],
  ]);
  expect(
    splitIntakeSubmittedNotices(
      "이민수",
      "M017",
      [
        {
          id: 4,
          courseId: 100,
          additional: { kind: "waitlisted", waitlistNumber: 1 },
        },
        {
          id: 5,
          courseId: 101,
          additional: { kind: "waitlisted", waitlistNumber: 4 },
        },
      ],
      mixedPreviews,
      SAMPLE_COURSES,
    ),
  ).toEqual({
    auto: null,
    modal: {
      tone: "info",
      title: "신규 접수 · 대기 순번",
      subject: "이민수(M017)",
      items: [
        {
          course: "서예 초급 1반",
          value: "대기 1번째",
          note: "자리가 방금 찼습니다",
        },
        { course: "요가", value: "대기 4번째" },
      ],
      note: "회원 등록과 접수를 마쳤습니다. 강좌별 대기 순번을 알려 주세요.",
      containsMemberName: true,
    },
  });
});
