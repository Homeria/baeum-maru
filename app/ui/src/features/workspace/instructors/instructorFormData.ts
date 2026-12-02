import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { InstructorRequest } from "../../../api/generated/InstructorRequest";
import type { InstructorResponse } from "../../../api/generated/InstructorResponse";
import {
  firstErrorField as firstOf,
  formErrorsFrom,
  type FormErrors,
} from "../../../components/form/formErrors";

/** BR-I1: 강사 생년 하한. */
export const INSTRUCTOR_BIRTH_YEAR_MIN = 1900;

/** 입력 칸 이름. 호스트 오류의 `field`와 같다. */
export type InstructorField = keyof InstructorRequest;

/** 입력 칸에 들어 있는 값 그대로. 비웠으면 `""`. */
export interface InstructorFormValues {
  name: string;
  birthYear: string;
}

export const EMPTY_INSTRUCTOR_FORM: InstructorFormValues = {
  name: "",
  birthYear: "",
};

/** 화면에 보이는 칸 순서. 오류가 나면 이 순서로 첫 칸에 커서를 둔다. */
export const INSTRUCTOR_FIELDS: readonly InstructorField[] = [
  "name",
  "birthYear",
];

/** 고칠 강사로 입력 칸을 채운다. */
export function instructorFormValuesFrom(
  instructor: InstructorResponse,
): InstructorFormValues {
  return {
    name: instructor.name,
    birthYear:
      instructor.birthYear === null ? "" : String(instructor.birthYear),
  };
}

/** 입력 칸 값을 요청 본문으로. 비운 생년은 `null`, 숫자가 아닌 글자는 0으로 보내 호스트가 거른다. */
export function toInstructorRequest(
  values: InstructorFormValues,
): InstructorRequest {
  const rawYear = values.birthYear.trim();
  const birthYear =
    rawYear === "" ? null : /^\d+$/.test(rawYear) ? Number(rawYear) : 0;
  return {
    name: values.name,
    birthYear,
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
 * 강좌 목록만으로 동명이인 강사 이름 집합을 찾는다.
 *
 * 전체 강사 목록이 아직 없을 때 보조로 쓰며, 같은 이름에 서로 다른 `instructorId`가
 * 둘 이상 붙어 있으면 동명이인으로 본다.
 */
export function duplicateCourseInstructorNames(
  courses: readonly Pick<CourseResponse, "instructorId" | "instructorName">[],
): ReadonlySet<string> {
  const idsByName = new Map<string, Set<number>>();
  for (const course of courses) {
    if (course.instructorId === null || course.instructorName === null) {
      continue;
    }
    const key = course.instructorName.trim();
    const ids = idsByName.get(key) ?? new Set<number>();
    ids.add(course.instructorId);
    idsByName.set(key, ids);
  }
  const duplicates = new Set<string>();
  for (const [name, ids] of idsByName) {
    if (ids.size >= 2) {
      duplicates.add(name);
    }
  }
  return duplicates;
}

/**
 * 강사 표시 이름. 동명이인이면 생년을 붙여 구분한다(BR-I1).
 *
 * 예: `김강사(1965)`, `김강사(생년 없음)`, 동명이인이 아니면 `이강사`.
 */
export function instructorLabel(
  instructor: Pick<InstructorResponse, "name" | "birthYear">,
  duplicates: ReadonlySet<string>,
): string {
  if (!duplicates.has(instructor.name.trim())) {
    return instructor.name;
  }
  return instructor.birthYear !== null
    ? `${instructor.name}(${instructor.birthYear})`
    : `${instructor.name}(생년 없음)`;
}

/** 강좌 응답에서 강사 표시 이름을 만든다. 강사가 없으면 빈 글자. */
export function courseInstructorLabel(
  course: Pick<
    CourseResponse,
    "instructorId" | "instructorName" | "instructorBirthYear"
  >,
  duplicates: ReadonlySet<string>,
): string {
  if (course.instructorName === null) {
    return "";
  }
  return instructorLabel(
    { name: course.instructorName, birthYear: course.instructorBirthYear },
    duplicates,
  );
}
