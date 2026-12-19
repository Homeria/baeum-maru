import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { InstructorRequest } from "../../../api/generated/InstructorRequest";
import type { InstructorResponse } from "../../../api/generated/InstructorResponse";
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
  opaqueDiff,
  valueDiff,
  type ToastMessage,
} from "../../../lib/toastMessage";

/** BR-I1: 강사 메모 최대 글자 수. */
export const INSTRUCTOR_MEMO_MAX_LENGTH = 200;

/** 입력 칸 이름. 호스트 오류의 `field`와 같다. */
export type InstructorField = keyof InstructorRequest;

/** 입력 칸에 들어 있는 값 그대로. 비웠으면 `""`. */
export interface InstructorFormValues {
  name: string;
  phone: string;
  memo: string;
}

export const EMPTY_INSTRUCTOR_FORM: InstructorFormValues = {
  name: "",
  phone: "",
  memo: "",
};

/** 화면에 보이는 칸 순서. 오류가 나면 이 순서로 첫 칸에 커서를 둔다. */
export const INSTRUCTOR_FIELDS: readonly InstructorField[] = [
  "name",
  "phone",
  "memo",
];

/** 고칠 강사로 입력 칸을 채운다. 휴대전화는 보기 좋게 하이픈을 넣는다. */
export function instructorFormValuesFrom(
  instructor: InstructorResponse,
): InstructorFormValues {
  return {
    name: instructor.name,
    phone: formatPhoneNumber(instructor.phone),
    memo: instructor.memo ?? "",
  };
}

/** 입력 칸 값을 요청 본문으로. 공백뿐인 메모는 `null`로 보낸다. */
export function toInstructorRequest(
  values: InstructorFormValues,
): InstructorRequest {
  return {
    name: values.name,
    phone: values.phone,
    memo: values.memo.trim() === "" ? null : values.memo,
  };
}

export type InstructorFormErrors = FormErrors<InstructorField>;

/** 저장·지우기 실패를 칸에 나눠 붙인다. 사용 중(BR-I2)은 전체 문구로. */
export function instructorFormErrorsFrom(error: unknown): InstructorFormErrors {
  return formErrorsFrom(error, INSTRUCTOR_FIELDS);
}

/** 오류가 난 칸 중 화면에서 가장 위에 있는 칸. */
export function firstErrorField(
  fields: Partial<Record<InstructorField, string>>,
): InstructorField | null {
  return firstOf(fields, INSTRUCTOR_FIELDS);
}

/** 휴대전화 번호의 뒷자리 4자리. 동명이인 구분에 쓴다. */
export function phoneLast4(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.slice(-4);
}

/** 강사 목록에서 이름이 두 번 이상 나오는 동명이인 이름 집합. */
export function duplicateInstructorNames(
  instructors: readonly Pick<InstructorResponse, "name">[],
): ReadonlySet<string> {
  const counts = new Map<string, number>();
  for (const instructor of instructors) {
    const key = instructor.name.trim();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const duplicates = new Set<string>();
  for (const [name, count] of counts) {
    if (count >= 2) {
      duplicates.add(name);
    }
  }
  return duplicates;
}

/**
 * 강사 표시 이름. 동명이인이면 휴대전화 뒷자리 4개를 붙여 구분한다(BR-I1).
 *
 * 예: `김강사(9001)`, 동명이인이 아니면 `이강사`.
 */
export function instructorLabel(
  instructor: Pick<InstructorResponse, "name" | "phone">,
  duplicates: ReadonlySet<string>,
): string {
  if (!duplicates.has(instructor.name.trim())) {
    return instructor.name;
  }
  return `${instructor.name}(${phoneLast4(instructor.phone)})`;
}

/** 강사 id별 표시 이름 맵. 강좌 목록과 새 학기 준비에서 동명이인을 구분할 때 쓴다. */
export function instructorLabelsById(
  instructors: readonly InstructorResponse[],
): ReadonlyMap<number, string> {
  const duplicates = duplicateInstructorNames(instructors);
  return new Map(
    instructors.map((instructor) => [
      instructor.id,
      instructorLabel(instructor, duplicates),
    ]),
  );
}

/** 강좌 응답에서 강사 표시 이름을 만든다. 강사 목록 맵에 있으면 동명이인 구분 이름을 쓴다. */
export function courseInstructorLabel(
  course: Pick<CourseResponse, "instructorId" | "instructorName">,
  instructorLabels?: ReadonlyMap<number, string>,
): string {
  if (
    course.instructorId !== null &&
    instructorLabels?.has(course.instructorId)
  ) {
    return instructorLabels.get(course.instructorId) ?? "";
  }
  return course.instructorName ?? "";
}

/** 강사 등록 완료 토스트 문구. 휴대전화는 넣지 않는다. */
export function instructorCreatedToast(
  values: Pick<InstructorFormValues, "name">,
): ToastMessage {
  return {
    title: "강사 등록",
    detail: values.name.trim(),
  };
}

/** 강사 수정 완료 토스트 문구. 폼 초깃값과 저장한 값을 비교한다. */
export function instructorUpdatedToast(
  before: InstructorFormValues,
  after: InstructorFormValues,
): ToastMessage {
  return buildEditToast({
    title: "강사 수정",
    beforeName: before.name,
    afterName: after.name,
    changes: [
      valueDiff(
        "휴대전화",
        normalizePhoneForDisplay(before.phone),
        normalizePhoneForDisplay(after.phone),
      ),
      opaqueDiff("메모", before.memo.trim() !== after.memo.trim()),
    ],
  });
}

/** 강사 삭제 완료 토스트 문구. */
export function instructorDeletedToast(name: string): ToastMessage {
  return {
    title: "강사 삭제",
    detail: name.trim(),
  };
}
