import { HostError } from "../../../api/client";
import type { AdditionalOutcomeResponse } from "../../../api/generated/AdditionalOutcomeResponse";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { IntakeRequest } from "../../../api/generated/IntakeRequest";
import type { SubmittedResponse } from "../../../api/generated/SubmittedResponse";
import {
  priorityRequests,
  submittedNotice,
  type ChosenPriorities,
} from "../applications/applicationsData";
import {
  MEMBER_FIELDS,
  memberFormErrorsFrom,
  toMemberRequest,
  type MemberFormErrors,
  type MemberFormValues,
} from "../members/memberFormData";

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
 * 신규 접수를 저장한 뒤 보여 줄 완료 요약 줄들.
 *
 * `이름 (회원번호)` 형식으로 새 회원을 알리고, 마감 강좌 추가 신청 결과가 있으면
 * 기존 신청 탭과 같은 문구로 덧붙인다.
 */
export function intakeSubmittedNotice(
  memberName: string,
  memberNo: string,
  items: readonly SubmittedResponse[],
  previews: ReadonlyMap<number, AdditionalOutcomeResponse>,
  courses: readonly CourseResponse[],
): string[] {
  const label = `${memberName.trim()} (${memberNo.trim()})`;
  const regular = items.filter((item) => item.additional === null).length;
  const summaryLines = submittedNotice(items, previews, courses);
  if (regular > 0) {
    return [
      `${label}님을 등록하고 ${summaryLines[0]}`,
      ...summaryLines.slice(1),
    ];
  }
  return [`${label}님을 등록했습니다`, ...summaryLines];
}
