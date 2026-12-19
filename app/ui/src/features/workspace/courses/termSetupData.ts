import { HostError } from "../../../api/client";
import type { TermResponse } from "../../../api/generated/TermResponse";
import type { TermSetupRequest } from "../../../api/generated/TermSetupRequest";
import { NO_FORM_ERRORS } from "../../../api/formErrors";
import {
  firstErrorField,
  termCreatedToast,
  termFormErrorsFrom,
  toTermRequest,
  validateMaxApplications,
  type TermField,
  type TermFormErrors,
  type TermFormValues,
} from "../terms";
import { joinToastParts, type ToastMessage } from "../../../lib/toastMessage";

/** 새 학기 준비 단계. */
export type TermSetupStep = "info" | "courses" | "confirm";

/** 단계 표시줄 한 칸의 정보. */
export interface TermSetupStepMeta {
  key: TermSetupStep;
  label: string;
}

/** 서버 저장 실패를 단계별 복귀 위치와 오류 문구로 나눈 결과. */
export interface TermSetupErrorResult {
  step: TermSetupStep;
  termErrors: TermFormErrors;
  courseError: string | null;
  formError: string | null;
}

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function isValidIsoDate(value: string): boolean {
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() + 1 === month &&
    date.getUTCDate() === day
  );
}

/** 지난 학기 유무에 따른 새 학기 준비 단계 목록. 지난 학기가 없으면 강좌 가져오기를 건너뛴다. */
export function termSetupSteps(
  hasPastTerms: boolean,
): readonly TermSetupStepMeta[] {
  if (!hasPastTerms) {
    return [
      { key: "info", label: "학기 정보" },
      { key: "confirm", label: "확인 및 만들기" },
    ];
  }
  return [
    { key: "info", label: "학기 정보" },
    { key: "courses", label: "지난 학기 강좌 가져오기" },
    { key: "confirm", label: "확인 및 만들기" },
  ];
}

/**
 * 1단계(학기 정보·설정)에서 다음으로 넘어가기 전에 먼저 확인한다.
 *
 * 최종 검증은 서버가 맡지만, 빈 칸·기간 순서(BR-T2)·이미 있는 이름 겹침(BR-T1)을
 * 1단계에서 바로 알려 줘 마지막 단계에서 되돌아오는 헛수고를 줄인다.
 */
export function validateTermInfoStep(
  values: TermFormValues,
  existingTerms: readonly TermResponse[],
): TermFormErrors {
  const fields: Partial<Record<TermField, string>> = {};
  const trimmedName = values.name.trim();

  if (trimmedName === "") {
    fields.name = "학기 이름을 입력해 주세요";
  } else if (existingTerms.some((term) => term.name.trim() === trimmedName)) {
    fields.name = "같은 이름의 학기가 있습니다";
  }

  const startsOn = values.startsOn.trim();
  const endsOn = values.endsOn.trim();

  if (startsOn === "") {
    fields.startsOn = "시작일을 입력해 주세요";
  } else if (!isValidIsoDate(startsOn)) {
    fields.startsOn = "시작일을 YYYY-MM-DD 형식으로 입력해 주세요";
  }

  if (endsOn === "") {
    fields.endsOn = "종료일을 입력해 주세요";
  } else if (!isValidIsoDate(endsOn)) {
    fields.endsOn = "종료일을 YYYY-MM-DD 형식으로 입력해 주세요";
  } else if (!fields.startsOn && endsOn < startsOn) {
    fields.endsOn = "종료일은 시작일보다 앞설 수 없습니다";
  }

  const maxApplicationsError = validateMaxApplications(values.maxApplications);
  if (maxApplicationsError) {
    fields.maxApplications = maxApplicationsError;
  }

  return { fields, form: null };
}

/** 1단계에 표시할 오류가 있는지. */
export function hasTermInfoErrors(errors: TermFormErrors): boolean {
  return firstErrorField(errors.fields) !== null || errors.form !== null;
}

/** 마법사 입력값을 `POST /api/term-setups` 요청 본문으로 바꾼다. */
export function toTermSetupRequest(
  values: TermFormValues,
  fromTermId: number | null,
  courseIds: readonly number[],
): TermSetupRequest {
  const term = toTermRequest(values);
  if (fromTermId === null || courseIds.length === 0) {
    return {
      ...term,
      fromTermId: null,
      courseIds: [],
    };
  }
  return {
    ...term,
    fromTermId,
    courseIds: [...courseIds],
  };
}

/**
 * `POST /api/term-setups` 실패를 복귀할 단계와 오류 문구로 나눈다.
 *
 * 학기 칸 오류(422)와 이름 겹침(409)은 1단계로, 원본 학기 없음(`TERM_NOT_FOUND`)과
 * 강좌 선택 오류(`courseIds`)는 2단계로 보낸다. 학기 칸과 `courseIds` 오류가 함께
 * 담겨 오면 1단계부터 고치도록 1단계로 보낸다.
 */
export function termSetupErrorsFrom(error: unknown): TermSetupErrorResult {
  if (!(error instanceof HostError)) {
    return {
      step: "confirm",
      termErrors: NO_FORM_ERRORS,
      courseError: null,
      formError: "저장하지 못했습니다. 다시 해 주세요",
    };
  }

  if (error.code === "DUPLICATE_TERM_NAME") {
    return {
      step: "info",
      termErrors: { fields: { name: error.message }, form: null },
      courseError: null,
      formError: null,
    };
  }

  if (error.code === "TERM_NOT_FOUND") {
    return {
      step: "courses",
      termErrors: NO_FORM_ERRORS,
      courseError: error.message,
      formError: null,
    };
  }

  if (error.code === "INVALID_INPUT") {
    const termErrors = termFormErrorsFrom(error);
    const courseError =
      error.fields.find((item) => item.field === "courseIds")?.message ?? null;

    if (firstErrorField(termErrors.fields) !== null) {
      return {
        step: "info",
        termErrors,
        courseError,
        formError: null,
      };
    }

    if (courseError !== null) {
      return {
        step: "courses",
        termErrors: NO_FORM_ERRORS,
        courseError,
        formError: null,
      };
    }

    return {
      step: "confirm",
      termErrors: NO_FORM_ERRORS,
      courseError: null,
      formError: error.message,
    };
  }

  return {
    step: "confirm",
    termErrors: NO_FORM_ERRORS,
    courseError: null,
    formError: error.message,
  };
}

/** 저장 뒤 강좌 탭 상단에 띄울 완료 알림 문구. */
export function termSetupNotice(
  values: Pick<TermFormValues, "name" | "startsOn" | "endsOn">,
  courseCount: number,
): ToastMessage {
  if (courseCount > 0) {
    return {
      title: "새 학기 준비",
      detail: joinToastParts([values.name, `강좌 ${courseCount}개 가져옴`]),
    };
  }
  return termCreatedToast(values);
}
