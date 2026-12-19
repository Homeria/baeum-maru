/** 1번(저절로 닫히는) 토스트가 유지되는 시간(ms). */
export const TOAST_AUTO_DISMISS_MS = 4000;

/** 동시에 띄울 수 있는 1번(저절로 닫히는) 토스트 최대 개수. */
export const TOAST_MAX_AUTO = 3;

/** 토스트 닫힘 방식. `auto`는 4초 뒤 닫히고, `manual`은 직접 닫으며, `persistent`는 상태가 풀릴 때까지 남는다. */
export type ToastKind = "auto" | "manual" | "persistent";

/** 토스트 색과 화면 읽기 프로그램 수준. `error`는 `alert`, 나머지는 `status`. */
export type ToastTone = "ok" | "info" | "error";

/** 토스트 범주. `background`는 공개 참관 모드 중 잠시 숨긴다. */
export type ToastCategory = "default" | "background";

/** 새 토스트를 띄울 때 넘기는 입력. */
export interface ToastInput {
  kind: ToastKind;
  tone: ToastTone;
  message: string;
  /** 메시지 앞에 붙일 짧은 분류 꼬리표(예: "연결 끊김", "기기 승인 요청"). */
  badge?: string;
  /** 같은 알림을 합칠 기준 키. 비우면 종류·성격·꼬리표·문구 조합으로 만든다. */
  dedupeKey?: string;
  category?: ToastCategory;
  /** 동작 버튼 문구(예: "확인하기"). */
  actionLabel?: string;
  /** 동작 버튼을 눌렀을 때 실행할 함수. */
  onAction?: () => void;
  /** 닫기 버튼 문구. 기본값은 `manual`이면 "닫기", `auto`는 아이콘 버튼("알림 닫기"). */
  dismissLabel?: string;
  /** 사용자가 닫기 버튼을 눌렀을 때 함께 실행할 함수. */
  onDismiss?: () => void;
}

/** 화면에 표시되는 토스트 항목 하나. */
export interface ToastItem {
  id: string;
  kind: ToastKind;
  tone: ToastTone;
  message: string;
  badge?: string;
  dedupeKey: string;
  category: ToastCategory;
  /** 같은 알림이 연달아 들어온 횟수. 2 이상이면 `×2` 형태로 표시한다. */
  repeatCount: number;
  /** 같은 알림이 갱신될 때마다 올라가는 번호. 진행 바 애니메이션과 타이머 초기화에 쓴다. */
  revision: number;
  actionLabel?: string;
  onAction?: () => void;
  dismissLabel?: string;
  onDismiss?: () => void;
}

/** 토스트 층의 표시 위치와 배경 알림 숨김 설정. */
export interface ToastLayout {
  /** 공개 참관 모드 하단 바 위로 토스트 위치를 올릴지 여부. */
  liftForAudience: boolean;
  /** 공개 참관 모드 중 `background` 범주 알림을 숨길지 여부. */
  hideBackground: boolean;
}

/** 기본 토스트 층 설정. */
export const DEFAULT_TOAST_LAYOUT: ToastLayout = {
  liftForAudience: false,
  hideBackground: false,
};

/** 중복 합치기 기본 키를 만든다. */
export function defaultDedupeKey(
  input: Pick<ToastInput, "kind" | "tone" | "badge" | "message">,
): string {
  return `${input.kind}:${input.tone}:${input.badge ?? ""}:${input.message}`;
}

/** 새 토스트 추가 결과. */
export interface EnqueueToastResult {
  items: ToastItem[];
  target: ToastItem;
  /** 1번 최대 개수 초과로 밀려난 토스트 id 목록. */
  evictedIds: string[];
}

/**
 * 토스트 목록에 새 알림을 넣거나, 같은 키의 기존 알림을 제자리에서 갱신한다.
 *
 * `auto` 항목이 {@link TOAST_MAX_AUTO}를 넘으면 가장 먼저 들어온 `auto`부터 제거한다.
 * `manual`과 `persistent` 항목은 개수 제한에 걸려 밀려나지 않는다.
 */
export function enqueueToast(
  items: readonly ToastItem[],
  input: ToastInput,
  createId: () => string,
): EnqueueToastResult {
  const dedupeKey = input.dedupeKey ?? defaultDedupeKey(input);
  const existingIndex = items.findIndex((item) => item.dedupeKey === dedupeKey);

  if (existingIndex !== -1) {
    const existing = items[existingIndex];
    const updated: ToastItem = {
      ...existing,
      kind: input.kind,
      tone: input.tone,
      message: input.message,
      badge: input.badge,
      category: input.category ?? existing.category,
      repeatCount: existing.repeatCount + 1,
      revision: existing.revision + 1,
      actionLabel: input.actionLabel,
      onAction: input.onAction,
      dismissLabel: input.dismissLabel,
      onDismiss: input.onDismiss,
    };
    const next = items.map((item, index) =>
      index === existingIndex ? updated : item,
    );
    return { items: next, target: updated, evictedIds: [] };
  }

  const created: ToastItem = {
    id: createId(),
    kind: input.kind,
    tone: input.tone,
    message: input.message,
    badge: input.badge,
    dedupeKey,
    category: input.category ?? "default",
    repeatCount: 1,
    revision: 1,
    actionLabel: input.actionLabel,
    onAction: input.onAction,
    dismissLabel: input.dismissLabel,
    onDismiss: input.onDismiss,
  };

  const combined = [...items, created];
  if (created.kind !== "auto") {
    return { items: combined, target: created, evictedIds: [] };
  }

  let autoCount = combined.filter((item) => item.kind === "auto").length;
  if (autoCount <= TOAST_MAX_AUTO) {
    return { items: combined, target: created, evictedIds: [] };
  }

  const evictedIds: string[] = [];
  const trimmed: ToastItem[] = [];
  for (const item of combined) {
    if (item.kind === "auto" && autoCount > TOAST_MAX_AUTO) {
      evictedIds.push(item.id);
      autoCount -= 1;
      continue;
    }
    trimmed.push(item);
  }
  return { items: trimmed, target: created, evictedIds };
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
): { items: ToastItem[]; removedIds: string[] } {
  const removedIds: string[] = [];
  const next: ToastItem[] = [];
  for (const item of items) {
    if (item.dedupeKey === dedupeKey) {
      removedIds.push(item.id);
    } else {
      next.push(item);
    }
  }
  return { items: next, removedIds };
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
): { items: ToastItem[]; removedIds: string[] } {
  const removedIds: string[] = [];
  const next: ToastItem[] = [];
  for (const item of items) {
    if (item.dedupeKey.startsWith(prefix) && item.dedupeKey !== exceptKey) {
      removedIds.push(item.id);
    } else {
      next.push(item);
    }
  }
  return { items: next, removedIds };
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

/** 현재 레이아웃 설정에 따라 화면에 보여 줄 토스트 목록을 고른다. */
export function visibleToasts(
  globalItems: readonly ToastItem[],
  localItems: readonly ToastItem[],
  layout: ToastLayout,
): ToastItem[] {
  const merged = [...globalItems, ...localItems];
  if (!layout.hideBackground) {
    return merged;
  }
  return merged.filter((item) => item.category !== "background");
}
