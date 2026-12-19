import { createContext, useContext, useEffect } from "react";
import type { NoticeModalItem, ToastMessage } from "../../lib/toastMessage";

/** 화면에서 토스트와 알림 모달을 띄우고 닫는 동작 모음. */
export interface ToastActions {
  /** 4초 뒤 저절로 닫히는 완료 알약 토스트를 띄운다. */
  ok: (content: ToastMessage) => void;
  /** 직원이 읽고 확인을 눌러야 넘어가는 가운데 알림 모달을 띄운다. */
  modal: (item: NoticeModalItem) => void;
  /** 떠 있는 작업 토스트와 알림 모달을 모두 비운다(화면 잠금·로그아웃·세션 만료). */
  clearAll: () => void;
}

/** 컨텍스트 내부 구현(공개 참관 모드·화면 잠금 제어 포함). */
export interface ToastContextValue extends ToastActions {
  setAudienceMode: (active: boolean) => void;
  setLocked: (locked: boolean) => void;
}

const NOOP_TOAST: ToastContextValue = {
  ok: () => undefined,
  modal: () => undefined,
  clearAll: () => undefined,
  setAudienceMode: () => undefined,
  setLocked: () => undefined,
};

/** 토스트 컨텍스트. {@link ToastProvider}와 {@link ToastScope}가 공급한다. */
export const ToastContext = createContext<ToastContextValue>(NOOP_TOAST);

/** 현재 화면에서 토스트와 알림 모달을 띄우고 닫는 함수를 돌려준다. */
export function useToast(): ToastActions {
  return useContext(ToastContext);
}

/** 공개 참관 모드 여부를 토스트 층에 알린다. 언마운트되면 기본값(`false`)으로 되돌린다. */
export function useToastAudience(active: boolean): void {
  const { setAudienceMode } = useContext(ToastContext);

  useEffect(() => {
    setAudienceMode(active);
    return () => {
      setAudienceMode(false);
    };
  }, [setAudienceMode, active]);
}

/** 화면 잠금 여부를 토스트 층에 알린다. 언마운트되면 기본값(`false`)으로 되돌린다. */
export function useToastLocked(locked: boolean): void {
  const { setLocked } = useContext(ToastContext);

  useEffect(() => {
    setLocked(locked);
    return () => {
      setLocked(false);
    };
  }, [setLocked, locked]);
}
