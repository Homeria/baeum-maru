/** 완료 알림(알약 토스트)이 유지되는 시간(ms). */
export const TOAST_AUTO_DISMISS_MS = 4000;

/** 카드 토스트 닫힘 방식. `manual`은 직접 닫는 카드, `persistent`는 상태가 풀릴 때까지 남는 카드. */
export type CardToastKind = "manual" | "persistent";

/** 카드 토스트 색과 화면 읽기 프로그램 수준. `error`는 `alert`, `info`는 `status`. */
export type CardToastTone = "info" | "error";

/** 토스트 범주. `background`는 공개 참관 모드 중 잠시 숨긴다. */
export type ToastCategory = "default" | "background";

/** 새 카드 토스트를 띄울 때 넘기는 입력. */
export interface CardToastInput {
  kind: CardToastKind;
  tone: CardToastTone;
  /** 굵게 표시할 '한 일'(예: "신청 실패", "대기로 접수"). */
  title?: string;
  message: string;
  /** 메시지 앞에 붙일 짧은 분류 꼬리표(예: "연결 끊김", "기기 승인 요청"). */
  badge?: string;
  /** 같은 알림을 제자리 교체할 기준 키. 비우면 종류·성격·꼬리표·제목·문구 조합으로 만든다. */
  dedupeKey?: string;
  category?: ToastCategory;
  /** 동작 버튼 문구(예: "확인하기"). */
  actionLabel?: string;
  /** 동작 버튼을 눌렀을 때 실행할 함수. */
  onAction?: () => void;
  /** 사용자가 닫기 버튼을 눌렀을 때 함께 실행할 함수. */
  onDismiss?: () => void;
}

/** 아래 가운데에 한 번에 하나만 뜨는 완료 알림(알약). */
export interface AutoToastItem {
  /** 굵게 표시할 '한 일'(예: "회원 추가"). */
  title?: string;
  message: string;
  /** 같은 문구가 다시 와도 타이머를 초기화하고 화면 읽기 프로그램이 다시 읽게 하는 번호. */
  revision: number;
}

/** 위쪽 가운데(공개 참관 중에는 오른쪽 아래)에 뜨는 닫는 알림·지속 상태 카드. */
export interface ToastItem {
  id: string;
  kind: CardToastKind;
  tone: CardToastTone;
  /** 굵게 표시할 '한 일'. */
  title?: string;
  message: string;
  badge?: string;
  dedupeKey: string;
  category: ToastCategory;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss?: () => void;
  /** 같은 키의 로컬 카드가 다시 뜰 때 새로 그려 재안내와 등장 효과를 일으키는 번호. */
  revision: number;
}

/** 토스트 층의 위치와 배경 알림 숨김 설정. */
export interface ToastLayout {
  /** 공개 참관 모드 활성화 여부. 참이면 닫는 알림은 오른쪽 아래 88px, 완료 알약은 아래 가운데 88px로 올리고 배경 관리 알림을 숨긴다. */
  audienceMode: boolean;
  /** 왼쪽 주 메뉴가 펼쳐져 있는지 여부. 일반 화면에서 닫는 알림을 본문 영역 가운데에 맞추는 데 쓴다. */
  sidebarOpen: boolean;
}

/** 기본 토스트 층 설정. */
export const DEFAULT_TOAST_LAYOUT: ToastLayout = {
  audienceMode: false,
  sidebarOpen: false,
};

/** 중복 제자리 교체 기본 키를 만든다. */
export function defaultDedupeKey(
  input: Pick<CardToastInput, "kind" | "tone" | "badge" | "title" | "message">,
): string {
  return `${input.kind}:${input.tone}:${input.badge ?? ""}:${input.title ?? ""}:${input.message}`;
}

/**
 * 닫는 알림·지속 상태 목록에 새 항목을 넣거나, 같은 키의 기존 항목을 제자리에서 바꾼다.
 */
export function upsertCardToast(
  items: readonly ToastItem[],
  input: CardToastInput,
  createId: () => string,
): { items: ToastItem[]; id: string } {
  const dedupeKey = input.dedupeKey ?? defaultDedupeKey(input);
  const existingIndex = items.findIndex((item) => item.dedupeKey === dedupeKey);

  if (existingIndex !== -1) {
    const existing = items[existingIndex];
    const updated: ToastItem = {
      ...existing,
      kind: input.kind,
      tone: input.tone,
      title: input.title,
      message: input.message,
      badge: input.badge,
      category: input.category ?? existing.category,
      actionLabel: input.actionLabel,
      onAction: input.onAction,
      onDismiss: input.onDismiss,
      revision: existing.revision + 1,
    };
    return {
      items: items.map((item, index) =>
        index === existingIndex ? updated : item,
      ),
      id: existing.id,
    };
  }

  const created: ToastItem = {
    id: createId(),
    kind: input.kind,
    tone: input.tone,
    title: input.title,
    message: input.message,
    badge: input.badge,
    dedupeKey,
    category: input.category ?? "default",
    actionLabel: input.actionLabel,
    onAction: input.onAction,
    onDismiss: input.onDismiss,
    revision: 1,
  };
  return { items: [...items, created], id: created.id };
}

/** 지정한 id의 토스트를 목록에서 뺀다. */
export function removeToastById(
  items: readonly ToastItem[],
  id: string,
): ToastItem[] {
  if (!items.some((item) => item.id === id)) {
    return [...items];
  }
  return items.filter((item) => item.id !== id);
}

/** 지정한 `dedupeKey`와 일치하는 토스트를 목록에서 뺀다. */
export function removeToastByKey(
  items: readonly ToastItem[],
  dedupeKey: string,
): ToastItem[] {
  if (!items.some((item) => item.dedupeKey === dedupeKey)) {
    return [...items];
  }
  return items.filter((item) => item.dedupeKey !== dedupeKey);
}

/**
 * 지정한 접두사로 시작하는 `dedupeKey` 토스트를 목록에서 뺀다.
 *
 * `exceptKey`를 넘기면 그 키와 일치하는 토스트는 남겨 둔다(예: 같은 강좌로 참관 화면을 여닫을 때).
 */
export function removeToastsByKeyPrefix(
  items: readonly ToastItem[],
  prefix: string,
  exceptKey?: string,
): ToastItem[] {
  const matches = (item: ToastItem) =>
    item.dedupeKey.startsWith(prefix) && item.dedupeKey !== exceptKey;
  if (!items.some(matches)) {
    return [...items];
  }
  return items.filter((item) => !matches(item));
}

/** 전역 상태 토스트 목록에 같은 id를 덮어쓰거나 끝에 더한다. */
export function upsertGlobalToastItem(
  items: readonly ToastItem[],
  item: ToastItem,
): ToastItem[] {
  const index = items.findIndex((existing) => existing.id === item.id);
  if (index === -1) {
    return [...items, item];
  }
  return items.map((existing, i) => (i === index ? item : existing));
}

/** 공개 참관 모드 여부에 따라 화면에 보여 줄 카드 토스트 목록을 고른다. */
export function visibleToasts(
  globalItems: readonly ToastItem[],
  localItems: readonly ToastItem[],
  layout: ToastLayout,
): ToastItem[] {
  const merged = [...globalItems, ...localItems];
  if (!layout.audienceMode) {
    return merged;
  }
  return merged.filter((item) => item.category !== "background");
}
