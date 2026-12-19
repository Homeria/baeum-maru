import type { Gender } from "../../../api/generated/Gender";
import type { MemberListItem } from "../../../api/generated/MemberListItem";
import type { MemberRequest } from "../../../api/generated/MemberRequest";
import {
  firstErrorField as firstOf,
  formErrorsFrom,
  type FormErrors,
} from "../../../api/formErrors";
import {
  formatPhoneNumber,
  normalizePhoneForDisplay,
} from "../../../lib/phone";
import {
  buildEditToast,
  joinToastParts,
  valueDiff,
  withParen,
  type ToastMessage,
} from "../../../lib/toastMessage";

/** 입력 칸 이름. 호스트 오류의 `field`와 같다. */
export type MemberField = keyof MemberRequest;

/** 입력 칸에 들어 있는 글자 그대로. 빈 선택 칸은 `""`. */
export interface MemberFormValues {
  memberNo: string;
  name: string;
  phoneNumber: string;
  birthDate: string;
  gender: Gender | "";
}

export const EMPTY_MEMBER_FORM: MemberFormValues = {
  memberNo: "",
  name: "",
  phoneNumber: "",
  birthDate: "",
  gender: "",
};

/** 화면에 보이는 칸 순서. 오류가 나면 이 순서로 첫 칸에 커서를 둔다. */
export const MEMBER_FIELDS: readonly MemberField[] = [
  "memberNo",
  "name",
  "phoneNumber",
  "birthDate",
  "gender",
];

/** 고칠 회원으로 입력 칸을 채운다. 연락처는 읽기 쉽게 하이픈을 넣는다. */
export function memberFormValuesFrom(
  member: Pick<
    MemberListItem,
    "memberNo" | "name" | "phoneNumber" | "birthDate" | "gender"
  >,
): MemberFormValues {
  return {
    memberNo: member.memberNo,
    name: member.name,
    phoneNumber: formatPhoneNumber(member.phoneNumber),
    birthDate: member.birthDate ?? "",
    gender: member.gender ?? "",
  };
}

/** 입력 칸 값을 호스트 요청으로 바꾼다. 비운 선택 칸은 `null`. 확인은 호스트가 한다. */
export function toMemberRequest(values: MemberFormValues): MemberRequest {
  return {
    memberNo: values.memberNo,
    name: values.name,
    phoneNumber: values.phoneNumber,
    birthDate: values.birthDate === "" ? null : values.birthDate,
    gender: values.gender === "" ? null : values.gender,
  };
}

/** 저장 실패를 칸별 문구와 칸에 붙일 수 없는 문구로 나눈다. */
export type MemberFormErrors = FormErrors<MemberField>;

/** 회원번호가 겹치면(BR-M2) 회원번호 칸에 붙인다. */
export function memberFormErrorsFrom(error: unknown): MemberFormErrors {
  return formErrorsFrom(error, MEMBER_FIELDS, {
    DUPLICATE_MEMBER_NO: "memberNo",
  });
}

/** 오류가 난 칸 중 화면에서 가장 위에 있는 칸. */
export function firstErrorField(
  fields: Partial<Record<MemberField, string>>,
): MemberField | null {
  return firstOf(fields, MEMBER_FIELDS);
}

function genderToastLabel(gender: Gender | ""): string {
  if (gender === "male") {
    return "남";
  }
  if (gender === "female") {
    return "여";
  }
  return "";
}

/** 회원 추가(신규 접수에서 회원만 등록 포함) 완료 토스트 문구. */
export function memberAddedToast(values: MemberFormValues): ToastMessage {
  return {
    title: "회원 추가",
    detail: joinToastParts([
      withParen(values.name, genderToastLabel(values.gender)),
      values.birthDate,
      values.memberNo,
    ]),
  };
}

/** 회원 수정 완료 토스트 문구. 폼 초깃값과 저장한 값을 비교한다. */
export function memberUpdatedToast(
  before: MemberFormValues,
  after: MemberFormValues,
): ToastMessage {
  return buildEditToast({
    title: "회원 수정",
    beforeName: before.name,
    afterName: after.name,
    changes: [
      valueDiff("회원번호", before.memberNo, after.memberNo),
      valueDiff(
        "연락처",
        normalizePhoneForDisplay(before.phoneNumber),
        normalizePhoneForDisplay(after.phoneNumber),
      ),
      valueDiff("생년월일", before.birthDate, after.birthDate),
      valueDiff(
        "성별",
        genderToastLabel(before.gender),
        genderToastLabel(after.gender),
      ),
    ],
  });
}

/** 회원 삭제 완료 토스트 문구. */
export function memberDeletedToast(
  member: Pick<MemberListItem, "name" | "memberNo">,
): ToastMessage {
  return {
    title: "회원 삭제",
    detail: joinToastParts([member.name, member.memberNo]),
  };
}
