/** 굵은 제목('한 일')과 나머지 설명을 분리해 담는 토스트 문구. */
export interface ToastMessage {
  /** 굵게 표시할 '한 일'(예: "회원 추가", "신청 실패"). */
  title?: string;
  /** 대상과 구별할 정보, 또는 실패 이유. */
  detail?: string;
  /** 공개 추첨(참관) 화면에서도 보여도 되는지. 기본값은 `false`. */
  allowInAudience?: boolean;
}

/** 가운데 알림 모달의 대기 순번 한 줄. */
export interface NoticeWaitlistItem {
  /** 강좌 이름. */
  course: string;
  /** 강조할 순번 문구(예: "대기 3번째"). */
  value: string;
  /** 항목별 보조 안내(예: "자리가 방금 찼습니다"). */
  note?: string;
}

/** 읽어야 넘어가는 가운데 알림 모달의 성격. */
export type NoticeModalTone = "info" | "warn" | "error";

/** 읽어야 넘어가는 가운데 알림 모달의 입력. */
export interface NoticeModalItem {
  tone: NoticeModalTone;
  /** 굵은 제목(예: "대기로 접수", "추첨 취소", "신청 실패"). */
  title: string;
  /** 누구의 무엇인지 나타내는 대상(예: "더미회원1", "서예 초급 1반"). */
  subject?: string;
  /** 대기 순번 목록. 1개면 크게, 2개면 2열, 3개 이상이면 줄로 쌓는다. */
  items?: readonly NoticeWaitlistItem[];
  /** 강조 상자 문구(추첨 취소 안내, 서버 실패 이유, 저장 취소 안내 등). */
  callout?: string;
  /** 하단 보조 설명 문장. */
  note?: string;
  /** 공개 추첨(참관) 화면에서도 보여도 되는지. 기본값은 `false`. */
  allowInAudience?: boolean;
}

/** 실패 알림 모달 입력을 만든다. 이유는 서버 문장을 그대로 넘긴다. */
export function failureModal(
  title: string,
  reason: string,
  options?: { subject?: string; note?: string; allowInAudience?: boolean },
): NoticeModalItem {
  const subject = options?.subject?.trim() || undefined;
  const note = options?.note?.trim() || undefined;
  return {
    tone: "error",
    title,
    subject,
    callout: reason,
    note,
    ...(options?.allowInAudience ? { allowInAudience: true } : {}),
  };
}

/** 수정 비교 결과 한 칸. */
export type EditFieldChange =
  | {
      kind: "value";
      label: string;
      before: string;
      after: string;
    }
  | {
      kind: "toggle";
      label: string;
      after: boolean;
    }
  | {
      kind: "opaque";
      label: string;
      /** 비우면 `${label} 변경`으로 표시한다. */
      summary?: string;
    };

/** 비어 있지 않은 토스트 조각만 ` · `로 잇는다. */
export function joinToastParts(
  parts: readonly (string | null | undefined)[],
): string {
  return parts
    .map((part) => (part ?? "").trim())
    .filter((part) => part !== "")
    .join(" · ");
}

/** 대상 바로 뒤에 붙는 괄호 정보를 묶는다. 보조 정보가 비었으면 대상만 돌려준다. */
export function withParen(base: string, extra?: string | null): string {
  const trimmedBase = base.trim();
  const trimmedExtra = (extra ?? "").trim();
  if (trimmedExtra === "") {
    return trimmedBase;
  }
  return `${trimmedBase}(${trimmedExtra})`;
}

/**
 * 글자 칸의 수정 전후를 비교한다.
 *
 * 앞뒤 공백만 다른 값은 바뀐 것으로 보지 않으며, 빈 값은 "없음"으로 바꾼다.
 */
export function valueDiff(
  label: string,
  before: string | null | undefined,
  after: string | null | undefined,
): EditFieldChange | null {
  const prev = (before ?? "").trim();
  const next = (after ?? "").trim();
  if (prev === next) {
    return null;
  }
  return {
    kind: "value",
    label,
    before: prev === "" ? "없음" : prev,
    after: next === "" ? "없음" : next,
  };
}

/** 켜고 끄는 칸의 수정 전후를 비교한다. */
export function toggleDiff(
  label: string,
  before: boolean,
  after: boolean,
): EditFieldChange | null {
  if (before === after) {
    return null;
  }
  return { kind: "toggle", label, after };
}

/** 값을 직접 적지 않는 칸(수업 시간, 메모, PIN 등)의 변경 여부를 만든다. */
export function opaqueDiff(
  label: string,
  changed: boolean,
  summary?: string,
): EditFieldChange | null {
  if (!changed) {
    return null;
  }
  return { kind: "opaque", label, summary };
}

function formatEditChange(change: EditFieldChange): string {
  switch (change.kind) {
    case "value":
      return `${change.label} ${change.before} → ${change.after}`;
    case "toggle":
      return `${change.label} ${change.after ? "켬" : "끔"}`;
    case "opaque":
      return change.summary ?? `${change.label} 변경`;
  }
}

/** {@link buildEditToast}의 입력. */
export interface BuildEditToastParams {
  /** 굵은 제목. 예: `"회원 수정"`, `"강좌 수정"`. */
  title: string;
  /** 수정 전 대상 이름. */
  beforeName: string;
  /** 수정 후 대상 이름. */
  afterName: string;
  /** 이름 외 칸별 비교 결과. `null`은 걸러 낸다. */
  changes: readonly (EditFieldChange | null | undefined)[];
}

/**
 * 수정 완료 토스트 문구를 규칙에 맞게 만든다.
 *
 * - 대상 이름은 늘 남기고, 이름이 바뀌었으면 `이전 → 이후`로 적는다.
 * - 이름 외 바뀐 칸이 1~2개면 칸마다 전후를 잇고, 3개 이상이면 칸 이름만 쉼표로 묶는다.
 * - 이름과 모든 칸이 그대로면 "바뀐 내용 없음"을 붙인다.
 */
export function buildEditToast({
  title,
  beforeName,
  afterName,
  changes,
}: BuildEditToastParams): ToastMessage {
  const prevName = beforeName.trim();
  const nextName = afterName.trim();
  const nameChanged = prevName !== nextName;
  const target = nameChanged ? `${prevName} → ${nextName}` : nextName;
  const activeChanges = changes.filter(
    (change): change is EditFieldChange => change != null,
  );

  if (!nameChanged && activeChanges.length === 0) {
    return {
      title,
      detail: joinToastParts([target, "바뀐 내용 없음"]),
    };
  }
  if (activeChanges.length === 0) {
    return { title, detail: target };
  }
  if (activeChanges.length <= 2) {
    return {
      title,
      detail: joinToastParts([target, ...activeChanges.map(formatEditChange)]),
    };
  }
  return {
    title,
    detail: joinToastParts([
      target,
      activeChanges.map((change) => change.label).join(", "),
    ]),
  };
}
