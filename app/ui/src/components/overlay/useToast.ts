import { createContext, useContext, useEffect, useRef } from "react";
import {
  DEFAULT_TOAST_LAYOUT,
  type ToastCategory,
  type ToastInput,
  type ToastItem,
  type ToastLayout,
  type ToastTone,
} from "./toastStore";

/** 단축 알림 함수에 넘길 선택 옵션. */
export type ToastOptions = Omit<ToastInput, "kind" | "tone" | "message">;

/** 직접 닫는 토스트 단축 함수에 넘길 선택 옵션. */
export interface ManualToastOptions extends Omit<
  ToastInput,
  "kind" | "tone" | "message"
> {
  tone?: "info" | "error";
}

/** 화면에서 토스트를 띄우고 닫는 동작 모음. */
export interface ToastActions {
  /** 새 토스트를 띄운다. 무시된 경우 빈 문자열을 돌려준다. */
  show: (input: ToastInput) => string;
  /** 4초 뒤 저절로 닫히는 성공 토스트를 띄운다. */
  ok: (message: string, options?: ToastOptions) => string;
  /** 4초 뒤 저절로 닫히는 안내 토스트를 띄운다. */
  info: (message: string, options?: ToastOptions) => string;
  /** 닫기 버튼을 누를 때까지 남는 토스트를 띄운다. 기본 성격은 `info`. */
  manual: (message: string, options?: ManualToastOptions) => string;
  /** 닫기 버튼을 누를 때까지 남는 오류 토스트를 띄운다. */
  error: (message: string, options?: ToastOptions) => string;
  /** id로 토스트 하나를 닫는다. */
  dismiss: (id: string) => void;
  /** `dedupeKey`로 일치하는 토스트를 닫는다. */
  dismissByKey: (dedupeKey: string) => void;
  /** `prefix`로 시작하는 `dedupeKey` 토스트를 닫는다. `exceptKey`와 일치하면 남긴다. */
  dismissByKeyPrefix: (prefix: string, exceptKey?: string) => void;
  /** 떠 있는 작업 토스트를 모두 비운다(로그아웃·세션 만료 등). */
  clearAll: () => void;
}

/** 컨텍스트 내부 구현(전역 알림·레이아웃 제어 포함). */
export interface ToastContextValue extends ToastActions {
  upsertGlobal: (item: ToastItem) => void;
  removeGlobal: (id: string) => void;
  setLayout: (layout: ToastLayout) => void;
}

const NOOP_TOAST: ToastContextValue = {
  show: () => "",
  ok: () => "",
  info: () => "",
  manual: () => "",
  error: () => "",
  dismiss: () => undefined,
  dismissByKey: () => undefined,
  dismissByKeyPrefix: () => undefined,
  clearAll: () => undefined,
  upsertGlobal: () => undefined,
  removeGlobal: () => undefined,
  setLayout: () => undefined,
};

/** 토스트 컨텍스트. {@link ToastProvider}와 {@link ToastScope}가 공급한다. */
export const ToastContext = createContext<ToastContextValue>(NOOP_TOAST);

/** 현재 화면에서 토스트를 띄우고 닫는 함수를 돌려준다. */
export function useToast(): ToastActions {
  return useContext(ToastContext);
}

/** 선언형 전역 상태 알림 입력. */
export interface GlobalToastInput {
  id: string;
  kind: "manual" | "persistent";
  tone: ToastTone;
  message: string;
  badge?: string;
  category?: ToastCategory;
  actionLabel?: string;
  onAction?: () => void;
  dismissLabel?: string;
  onDismiss?: () => void;
}

/**
 * 파생 상태(연결 끊김, 기기 승인 요청, 백업 오류 등)를 전역 토스트 슬롯에 선언적으로 연결한다.
 *
 * 콜백은 ref로 최신 값을 유지하고 원시 값만 의존성으로 삼아, 렌더마다 새 객체·함수가 만들어져도
 * 무한 렌더가 일어나지 않는다. `item`이 `null`이 되거나 부품이 사라지면 자동으로 제거한다.
 */
export function useGlobalToast(item: GlobalToastInput | null): void {
  const { upsertGlobal, removeGlobal } = useContext(ToastContext);
  const callbacksRef = useRef<{
    onAction?: () => void;
    onDismiss?: () => void;
  }>({});

  useEffect(() => {
    callbacksRef.current = {
      onAction: item?.onAction,
      onDismiss: item?.onDismiss,
    };
  });

  const id = item?.id ?? null;
  const kind = item?.kind ?? null;
  const tone = item?.tone ?? null;
  const message = item?.message ?? null;
  const badge = item?.badge;
  const category = item?.category ?? "default";
  const actionLabel = item?.actionLabel;
  const dismissLabel = item?.dismissLabel;
  const hasAction = Boolean(item?.onAction);
  const hasDismiss = Boolean(item?.onDismiss);

  useEffect(() => {
    if (id === null || kind === null || tone === null || message === null) {
      return;
    }
    upsertGlobal({
      id,
      kind,
      tone,
      message,
      badge,
      dedupeKey: `global:${id}`,
      category,
      repeatCount: 1,
      revision: 1,
      actionLabel,
      onAction: hasAction ? () => callbacksRef.current.onAction?.() : undefined,
      dismissLabel,
      onDismiss: hasDismiss
        ? () => callbacksRef.current.onDismiss?.()
        : undefined,
    });
    return () => {
      removeGlobal(id);
    };
  }, [
    upsertGlobal,
    removeGlobal,
    id,
    kind,
    tone,
    message,
    badge,
    category,
    actionLabel,
    dismissLabel,
    hasAction,
    hasDismiss,
  ]);
}

/**
 * 토스트 층의 위치·배경 알림 숨김 설정을 선언적으로 연결한다.
 *
 * 부품이 언마운트되면 기본 설정으로 되돌린다.
 */
export function useToastLayout(layout: ToastLayout): void {
  const { setLayout } = useContext(ToastContext);
  const { liftForAudience, hideBackground } = layout;

  useEffect(() => {
    setLayout({ liftForAudience, hideBackground });
    return () => {
      setLayout(DEFAULT_TOAST_LAYOUT);
    };
  }, [setLayout, liftForAudience, hideBackground]);
}
