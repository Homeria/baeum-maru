import { HostError } from "../../../api/client";
import type { AdditionalOutcomeResponse } from "../../../api/generated/AdditionalOutcomeResponse";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { IntakeRequest } from "../../../api/generated/IntakeRequest";
import type { MemberListItem } from "../../../api/generated/MemberListItem";
import type { SubmittedResponse } from "../../../api/generated/SubmittedResponse";
import {
  joinToastParts,
  withParen,
  type NoticeWaitlistItem,
  type ToastMessage,
} from "../../../lib/toastMessage";
import {
  additionalLabel,
  priorityRequests,
  type ChosenPriorities,
  type SubmissionNotices,
} from "../applications";
import { courseName } from "../courses";
import {
  MEMBER_FIELDS,
  memberFormErrorsFrom,
  toMemberRequest,
  type MemberFormErrors,
  type MemberFormValues,
} from "../members";

/** 신규 접수 요청을 만들 때 필요한 화면 상태. */
export interface BuildIntakeRequestParams {
  member: MemberFormValues;
  courseIds: readonly number[];
  priorities: ChosenPriorities;
  overrideReason: string | null;
  canAssign: boolean;
  /** 마감한 강좌의 추가 신청 미리 보기. 추가 신청 강좌에는 우선 배정 사유를 붙이지 않는다(BR-S13). */
  additional: ReadonlyMap<number, AdditionalOutcomeResponse>;
}

/** 화면 입력 값을 `POST /api/terms/{termId}/intakes` 본문으로 바꾼다. */
export function toIntakeRequest({
  member,
  courseIds,
  priorities,
  overrideReason,
  canAssign,
  additional,
}: BuildIntakeRequestParams): IntakeRequest {
  const priorityCourseIds = courseIds.filter((id) => !additional.has(id));
  return {
    ...toMemberRequest(member),
    courseIds: [...courseIds],
    overrideReason,
    priorities: canAssign
      ? priorityRequests(priorityCourseIds, priorities)
      : [],
  };
}

/**
 * 신규 접수 저장 실패를 회원 칸별 오류와 전체 문구로 나눈다.
 *
 * 회원 입력 오류(422)와 회원번호 중복(409)은 해당 칸에 붙이고,
 * 회원 칸에 없는 입력 오류(`courseIds` 등)나 그 외 오류는 전체 문구로 남긴다.
 */
export function intakeFormErrorsFrom(error: unknown): MemberFormErrors {
  const memberErrors = memberFormErrorsFrom(error);
  if (!(error instanceof HostError) || error.code !== "INVALID_INPUT") {
    return memberErrors;
  }
  const memberFieldSet = new Set<string>(MEMBER_FIELDS);
  const nonMemberField = error.fields.find(
    (entry) => !memberFieldSet.has(entry.field),
  );
  if (nonMemberField) {
    return {
      fields: memberErrors.fields,
      form: nonMemberField.message,
    };
  }
  if (Object.keys(memberErrors.fields).length === 0) {
    return {
      fields: {},
      form: error.message,
    };
  }
  return memberErrors;
}

/** 회원 입력 칸이나 고른 강좌에 내용이 하나라도 있는지. */
export function hasIntakeInput(
  member: MemberFormValues,
  chosen: readonly number[],
): boolean {
  return (
    chosen.length > 0 ||
    member.memberNo !== "" ||
    member.name !== "" ||
    member.phoneNumber !== "" ||
    member.birthDate !== "" ||
    member.gender !== ""
  );
}

/**
 * 신규 접수 결과를 완료 알약(`auto`)과 가운데 알림 모달(`modal`)로 나눈다.
 *
 * 대기가 없는 접수는 알약으로 알리고, 예상된 대기나 동시 마감 대기 전환이 있으면
 * 모든 대기 강좌를 모달 하나에 모아 보여 준다. 일반·바로 당첨 강좌가 함께 있으면
 * 그 요약은 완료 알약으로 함께 알린다.
 */
export function splitIntakeSubmittedNotices(
  memberName: string,
  memberNo: string,
  items: readonly SubmittedResponse[],
  previews: ReadonlyMap<number, AdditionalOutcomeResponse>,
  courses: readonly CourseResponse[],
): SubmissionNotices {
  const nameOf = (id: number) => {
    const course = courses.find((candidate) => candidate.id === id);
    return course ? courseName(course) : "지워진 강좌";
  };
  const regular = items.filter((item) => item.additional === null).length;
  const additionalParts: string[] = [];
  const waitlistEntries: {
    course: string;
    value: string;
    suddenFull: boolean;
  }[] = [];

  for (const item of items) {
    const outcome = item.additional;
    if (outcome === null) {
      continue;
    }
    const name = nameOf(item.courseId);
    const preview = previews.get(item.courseId);
    if (outcome.kind === "waitlisted") {
      waitlistEntries.push({
        course: name,
        value: additionalLabel(outcome),
        suddenFull: preview?.kind === "selected",
      });
    } else {
      additionalParts.push(`${name} → ${additionalLabel(outcome)}`);
    }
  }

  const subject = withParen(memberName, memberNo);
  const hasAuto =
    regular > 0 || additionalParts.length > 0 || waitlistEntries.length === 0;
  const autoSummary: ToastMessage | null = hasAuto
    ? {
        title: "신규 접수",
        detail: joinToastParts([
          subject,
          regular > 0 ? `강좌 ${regular}개` : "",
          ...additionalParts,
        ]),
      }
    : null;

  if (waitlistEntries.length === 0) {
    return {
      auto: autoSummary,
      modal: null,
    };
  }

  const allSuddenFull = waitlistEntries.every((entry) => entry.suddenFull);
  const someSuddenFull = waitlistEntries.some((entry) => entry.suddenFull);
  const mixed = someSuddenFull && !allSuddenFull;
  const modalItems: NoticeWaitlistItem[] = waitlistEntries.map((entry) =>
    mixed && entry.suddenFull
      ? {
          course: entry.course,
          value: entry.value,
          note: "자리가 방금 찼습니다",
        }
      : { course: entry.course, value: entry.value },
  );

  return {
    auto: autoSummary,
    modal: {
      tone: "info",
      title: allSuddenFull ? "대기로 접수" : "신규 접수 · 대기 순번",
      subject,
      items: modalItems,
      note: allSuddenFull
        ? "자리가 방금 찼습니다. 회원에게 대기 순번을 알려 주세요."
        : "회원 등록과 접수를 마쳤습니다. 강좌별 대기 순번을 알려 주세요.",
    },
  };
}

/** 신규 접수 입력 중 기존 회원 중복 판별 결과. */
export interface DuplicateMemberMatch {
  kind: "memberNo" | "nameAndPhone";
  member: MemberListItem;
}

/** 문자열에서 숫자만 뽑는다. 하이픈 유무와 관계없이 연락처를 비교할 때 쓴다. */
export function phoneDigitsOnly(value: string): string {
  return value.replace(/\D/g, "");
}

/**
 * 검색된 기존 회원 목록에서 같은 회원번호 또는 같은 이름·연락처 회원을 찾는다.
 */
export function findDuplicateMember(
  items: readonly MemberListItem[],
  input: Pick<MemberFormValues, "memberNo" | "name" | "phoneNumber">,
): DuplicateMemberMatch | null {
  const memberNo = input.memberNo.trim().toLowerCase();
  const name = input.name.trim();
  const phone = phoneDigitsOnly(input.phoneNumber);

  if (memberNo !== "") {
    const byNo = items.find(
      (item) => item.memberNo.trim().toLowerCase() === memberNo,
    );
    if (byNo) {
      return { kind: "memberNo", member: byNo };
    }
  }

  if (name !== "" && phone.length >= 8) {
    const byNameAndPhone = items.find(
      (item) =>
        item.name.trim() === name &&
        phoneDigitsOnly(item.phoneNumber) === phone,
    );
    if (byNameAndPhone) {
      return { kind: "nameAndPhone", member: byNameAndPhone };
    }
  }

  return null;
}
