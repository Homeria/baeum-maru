import { createContext, useContext, useEffect } from "react";
import type { NoticeModalItem, ToastMessage } from "../../lib/toastMessage";
import type { CardToastInput, CardToastTone } from "./toastStore";

/** 오류 토스트 단축 함수에 넘길 선택 옵션. */
export type ToastOptions = Omit<
  CardToastInput,
  "kind" | "tone" | "title" | "message"
>;

/** 직접 닫는 토스트 단축 함수에 넘길 선택 옵션. */
export interface ManualToastOptions extends ToastOptions {
  tone?: CardToastTone;
}

/** 화면에서 토스트와 알림 모달을 띄우고 닫는 동작 모음. */
export interface ToastActions {
  /** 4초 뒤 저절로 닫히는 완료 알약 토스트를 띄운다. */
  ok: (content: ToastMessage) => void;
  /** 직원이 읽고 확인을 눌러야 넘어가는 가운데 알림 모달을 띄운다. */
  modal: (item: NoticeModalItem) => void;
  /** 닫기 버튼을 누를 때까지 남는 카드 토스트를 띄운다. 기본 성격은 `info`. */
  manual: (content: ToastMessage, options?: ManualToastOptions) => void;
  /** 닫기 버튼을 누를 때까지 남는 오류 카드 토스트를 띄운다. */
  error: (content: ToastMessage, options?: ToastOptions) => void;
  /** `dedupeKey`로 일치하는 닫는 토스트를 닫는다. */
  dismissByKey: (dedupeKey: string) => void;
  /** `prefix`로 시작하는 `dedupeKey` 토스트를 닫는다. `exceptKey`와 일치하면 남긴다. */
  dismissByKeyPrefix: (prefix: string, exceptKey?: string) => void;
  /** 떠 있는 작업 토스트와 알림 모달을 모두 비운다(화면 잠금·로그아웃·세션 만료). */
  clearAll: () => void;
}

/** 컨텍스트 내부 구현(공개 참관 모드 배치 제어 포함). */
export interface ToastContextValue extends ToastActions {
  setAudienceMode: (active: boolean) => void;
}

const NOOP_TOAST: ToastContextValue = {
  ok: () => undefined,
  modal: () => undefined,
  manual: () => undefined,
  error: () => undefined,
  dismissByKey: () => undefined,
  dismissByKeyPrefix: () => undefined,
  clearAll: () => undefined,
  setAudienceMode: () => undefined,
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
