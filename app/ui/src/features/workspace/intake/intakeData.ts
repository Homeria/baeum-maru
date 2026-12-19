import { HostError } from "../../../api/client";
import type { AdditionalOutcomeResponse } from "../../../api/generated/AdditionalOutcomeResponse";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { IntakeRequest } from "../../../api/generated/IntakeRequest";
import type { MemberListItem } from "../../../api/generated/MemberListItem";
import type { SubmittedResponse } from "../../../api/generated/SubmittedResponse";
import {
  priorityRequests,
  splitSubmittedNotices,
  submittedNotice,
  type ChosenPriorities,
  type SplitSubmissionNotices,
} from "../applications";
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
 * 신규 접수 결과를 1번(자동 닫힘)과 2번(직접 닫음) 토스트 문구로 나눈다.
 *
 * 회원 등록·보통 신청·정상 추가 신청은 1번 토스트 한 줄로 묶고,
 * 동시 마감으로 대기로 받은 강좌 안내는 놓치지 않게 2번 토스트로 분리한다.
 */
export function splitIntakeSubmittedNotices(
  memberName: string,
  memberNo: string,
  items: readonly SubmittedResponse[],
  previews: ReadonlyMap<number, AdditionalOutcomeResponse>,
  courses: readonly CourseResponse[],
): SplitSubmissionNotices {
  const label = `${memberName.trim()} (${memberNo.trim()})`;
  const regular = items.filter((item) => item.additional === null).length;
  const split = splitSubmittedNotices(items, previews, courses);
  const extraAuto = split.auto === null ? [] : split.auto.split(" / ");
  if (regular > 0) {
    return {
      auto: [
        `${label}님을 등록하고 ${extraAuto[0]}`,
        ...extraAuto.slice(1),
      ].join(" / "),
      manual: split.manual,
    };
  }
  return {
    auto: [`${label}님을 등록했습니다`, ...extraAuto].join(" / "),
    manual: split.manual,
  };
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

/** 강좌 없이 새 회원만 등록했을 때의 완료 안내 문구. */
export function memberOnlyNotice(memberName: string, memberNo: string): string {
  return `${memberName.trim()} (${memberNo.trim()})님을 새 회원으로 등록했습니다`;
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
