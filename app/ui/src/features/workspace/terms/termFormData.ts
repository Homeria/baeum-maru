import type { TermRequest } from "../../../api/generated/TermRequest";
import type { TermResponse } from "../../../api/generated/TermResponse";
import {
  firstErrorField as firstOf,
  formErrorsFrom,
  type FormErrors,
} from "../../../api/formErrors";
import {
  buildEditToast,
  joinToastParts,
  toggleDiff,
  valueDiff,
  type ToastMessage,
} from "../../../lib/toastMessage";

/** BR-A3: 최대 신청 개수 허용 범위. */
export const MAX_APPLICATIONS_MIN = 1;
export const MAX_APPLICATIONS_MAX = 50;

/** 입력 칸 이름. 호스트 오류의 `field`와 같다. */
export type TermField = keyof TermRequest;

/** 학기마다 고르는 운영·신청 규칙 설정. */
export interface TermSettings {
  confirmationRequired: boolean;
  timeOverlapRule: boolean;
  sameSubjectRule: boolean;
  /** 빈 문자열이면 제한 없음(`null`). */
  maxApplications: string;
}

export const DEFAULT_TERM_SETTINGS: TermSettings = {
  confirmationRequired: false,
  timeOverlapRule: true,
  sameSubjectRule: true,
  maxApplications: "",
};

/** 입력 칸에 들어 있는 값 그대로. 날짜는 `YYYY-MM-DD`, 비웠으면 `""`. */
export interface TermFormValues extends TermSettings {
  name: string;
  startsOn: string;
  endsOn: string;
}

export const EMPTY_TERM_FORM: TermFormValues = {
  name: "",
  startsOn: "",
  endsOn: "",
  ...DEFAULT_TERM_SETTINGS,
};

/** 새 학기 폼 초기값. 지난 학기의 설정을 이어받을 때 쓴다. */
export function emptyTermForm(
  settings: boolean | Partial<TermSettings> = {},
): TermFormValues {
  if (typeof settings === "boolean") {
    return { ...EMPTY_TERM_FORM, confirmationRequired: settings };
  }
  return { ...EMPTY_TERM_FORM, ...settings };
}

/** 새 학기에 미리 채울 확정 받기 설정. 시작일이 가장 늦은 학기(목록 맨 앞) 값을 복사한다. */
export function defaultConfirmationRequired(
  terms: readonly TermResponse[],
): boolean {
  return terms[0]?.confirmationRequired ?? false;
}

/** 새 학기에 미리 채울 학기 설정(확정 받기와 신청 규칙). 최근 학기(목록 맨 앞) 값을 복사한다. */
export function defaultTermSettings(
  terms: readonly TermResponse[],
): TermSettings {
  const recent = terms[0];
  if (!recent) {
    return { ...DEFAULT_TERM_SETTINGS };
  }
  return {
    confirmationRequired: recent.confirmationRequired,
    timeOverlapRule: recent.timeOverlapRule,
    sameSubjectRule: recent.sameSubjectRule,
    maxApplications:
      recent.maxApplications === null ? "" : String(recent.maxApplications),
  };
}

/** 화면에 보이는 칸 순서. 오류가 나면 이 순서로 첫 칸에 커서를 둔다. */
export const TERM_FIELDS: readonly TermField[] = [
  "name",
  "startsOn",
  "endsOn",
  "maxApplications",
];

/** 고칠 학기로 입력 칸을 채운다. */
export function termFormValuesFrom(term: TermResponse): TermFormValues {
  return {
    name: term.name,
    startsOn: term.startsOn,
    endsOn: term.endsOn,
    confirmationRequired: term.confirmationRequired,
    timeOverlapRule: term.timeOverlapRule,
    sameSubjectRule: term.sameSubjectRule,
    maxApplications:
      term.maxApplications === null ? "" : String(term.maxApplications),
  };
}

/** 최대 신청 개수 칸 선검증(BR-A3). 비우면 제한 없음이라 통과한다. */
export function validateMaxApplications(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return null;
  }
  if (!/^\d+$/.test(trimmed)) {
    return `최대 신청 개수는 ${MAX_APPLICATIONS_MIN}~${MAX_APPLICATIONS_MAX} 사이의 숫자로 입력해 주세요`;
  }
  const parsed = Number(trimmed);
  if (parsed < MAX_APPLICATIONS_MIN || parsed > MAX_APPLICATIONS_MAX) {
    return `최대 신청 개수는 ${MAX_APPLICATIONS_MIN}~${MAX_APPLICATIONS_MAX} 사이로 입력해 주세요`;
  }
  return null;
}

/** 입력 칸 값을 요청 본문으로. 비운 날짜·최대 신청 개수는 `null`. 확인은 호스트가 한다. */
export function toTermRequest(values: TermFormValues): TermRequest {
  const rawMax = values.maxApplications.trim();
  // 숫자가 아닌 글자를 NaN으로 넘기면 JSON에서 null(제한 없음)이 되므로 0으로 보내 서버 검증을 탄다
  const maxApplications =
    rawMax === "" ? null : /^\d+$/.test(rawMax) ? Number(rawMax) : 0;
  return {
    name: values.name,
    startsOn: values.startsOn === "" ? null : values.startsOn,
    endsOn: values.endsOn === "" ? null : values.endsOn,
    confirmationRequired: values.confirmationRequired,
    timeOverlapRule: values.timeOverlapRule,
    sameSubjectRule: values.sameSubjectRule,
    maxApplications,
  };
}

/** 확인 화면 등에 보여 줄 신청 규칙 요약 한 줄. */
export function termRuleSummary(
  values: Pick<
    TermSettings,
    "timeOverlapRule" | "sameSubjectRule" | "maxApplications"
  >,
): string {
  const rawMax = values.maxApplications.trim();
  return [
    values.timeOverlapRule ? "시간 겹침 금지" : "시간 겹침 허용",
    values.sameSubjectRule ? "같은 과목 중복 금지" : "같은 과목 중복 허용",
    rawMax === "" ? "최대 신청 개수 제한 없음" : `최대 ${rawMax}개`,
  ].join(" · ");
}

/**
 * 지금 보여 줄 학기.
 *
 * 고른 학기가 목록에 있으면 그 학기, 없으면(처음 열었거나 지웠을 때) 시작일이 가장 늦은 학기.
 * 목록은 호스트가 시작일이 늦은 순서로 준다.
 */
export function currentTerm(
  terms: readonly TermResponse[],
  selectedId: number | null,
): TermResponse | null {
  return terms.find((term) => term.id === selectedId) ?? terms[0] ?? null;
}

/** 학기 진행 상태(날짜 기준). */
export type TermStatus = "upcoming" | "active" | "ended";

/** 학기 목록 필터. */
export type TermFilter = "all" | "open" | "ended";

/** 상태별 화면 글자. */
export const TERM_STATUS_LABELS: Record<TermStatus, string> = {
  upcoming: "예정",
  active: "진행 중",
  ended: "종료",
};

/** 오늘 로컬 날짜를 `YYYY-MM-DD`로 돌려준다. */
export function todayIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** 시작일·종료일과 오늘 날짜를 비교해 학기 상태를 정한다. */
export function termStatus(
  term: Pick<TermResponse, "startsOn" | "endsOn">,
  today: string = todayIsoDate(),
): TermStatus {
  if (today < term.startsOn) {
    return "upcoming";
  }
  if (today > term.endsOn) {
    return "ended";
  }
  return "active";
}

/** 학기가 필터 조건에 맞는지 본다. */
export function matchesTermFilter(
  term: Pick<TermResponse, "startsOn" | "endsOn">,
  filter: TermFilter,
  today: string = todayIsoDate(),
): boolean {
  if (filter === "all") {
    return true;
  }
  const status = termStatus(term, today);
  return filter === "ended" ? status === "ended" : status !== "ended";
}

/** 학기 기간 글자. 예: `2027-03-02 ~ 2027-06-30` */
export function termPeriodLabel(term: TermResponse): string {
  return `${term.startsOn} ~ ${term.endsOn}`;
}

/** 학기 표의 운영 기간 글자. 같은 해면 뒤쪽 연도를 줄인다(예: `2026-06-01 ~ 08-31`). */
export function termShortPeriodLabel(
  term: Pick<TermResponse, "startsOn" | "endsOn">,
): string {
  if (
    term.startsOn.length >= 10 &&
    term.endsOn.length >= 10 &&
    term.startsOn.slice(0, 4) === term.endsOn.slice(0, 4)
  ) {
    return `${term.startsOn} ~ ${term.endsOn.slice(5)}`;
  }
  return `${term.startsOn} ~ ${term.endsOn}`;
}

/** 학기 표의 학기 설정 요약 한 줄. 켜진 규칙과 확정 받기만 모아 보여 준다. */
export function termSettingsSummary(
  term: Pick<
    TermResponse,
    | "maxApplications"
    | "timeOverlapRule"
    | "sameSubjectRule"
    | "confirmationRequired"
  >,
): string {
  const parts: string[] = [];
  if (term.maxApplications !== null) {
    parts.push(`최대 ${term.maxApplications}개`);
  }
  if (term.timeOverlapRule) {
    parts.push("시간 겹침 금지");
  }
  if (term.sameSubjectRule) {
    parts.push("같은 과목 금지");
  }
  if (term.confirmationRequired) {
    parts.push("확정 받기");
  }
  return parts.length > 0 ? parts.join(" · ") : "규칙 없음";
}

export type TermFormErrors = FormErrors<TermField>;

/** 저장·지우기 실패를 칸에 나눠 붙인다. 이름 겹침(BR-T1)은 이름 칸에. */
export function termFormErrorsFrom(error: unknown): TermFormErrors {
  return formErrorsFrom(error, TERM_FIELDS, { DUPLICATE_TERM_NAME: "name" });
}

/** 오류가 난 칸 중 화면에서 가장 위에 있는 칸. */
export function firstErrorField(
  fields: Partial<Record<TermField, string>>,
): TermField | null {
  return firstOf(fields, TERM_FIELDS);
}

function maxApplicationsToastText(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return "제한 없음";
  }
  return /^\d+$/.test(trimmed) ? `${Number(trimmed)}개` : trimmed;
}

/** 학기 등록 완료 토스트 문구. */
export function termCreatedToast(
  values: Pick<TermFormValues, "name" | "startsOn" | "endsOn">,
): ToastMessage {
  const startsOn = values.startsOn.trim();
  const endsOn = values.endsOn.trim();
  const period =
    startsOn !== "" && endsOn !== "" ? `${startsOn} ~ ${endsOn}` : "";
  return {
    title: "학기 등록",
    detail: joinToastParts([values.name, period]),
  };
}

/** 학기 수정 완료 토스트 문구. 폼 초깃값과 저장한 값을 비교한다. */
export function termUpdatedToast(
  before: TermFormValues,
  after: TermFormValues,
): ToastMessage {
  return buildEditToast({
    title: "학기 수정",
    beforeName: before.name,
    afterName: after.name,
    changes: [
      valueDiff("시작일", before.startsOn, after.startsOn),
      valueDiff("종료일", before.endsOn, after.endsOn),
      toggleDiff(
        "시간 겹침 금지",
        before.timeOverlapRule,
        after.timeOverlapRule,
      ),
      toggleDiff(
        "같은 과목 중복 금지",
        before.sameSubjectRule,
        after.sameSubjectRule,
      ),
      valueDiff(
        "최대 신청 개수",
        maxApplicationsToastText(before.maxApplications),
        maxApplicationsToastText(after.maxApplications),
      ),
      toggleDiff(
        "확정 받기",
        before.confirmationRequired,
        after.confirmationRequired,
      ),
    ],
  });
}

/** 학기 삭제 완료 토스트 문구. */
export function termDeletedToast(name: string): ToastMessage {
  return {
    title: "학기 삭제",
    detail: name.trim(),
  };
}
