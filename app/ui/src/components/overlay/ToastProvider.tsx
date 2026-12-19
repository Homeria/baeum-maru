import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { NoticeModalItem, ToastMessage } from "../../lib/toastMessage";
import { NoticeModal } from "./NoticeModal";
import {
  DEFAULT_TOAST_LAYOUT,
  TOAST_AUTO_DISMISS_MS,
  removeToastById,
  removeToastByKey,
  removeToastsByKeyPrefix,
  upsertCardToast,
  type AutoToastItem,
  type CardToastInput,
  type ToastItem,
  type ToastLayout,
} from "./toastStore";
import { ToastStack } from "./ToastStack";
import {
  ToastContext,
  type ManualToastOptions,
  type ToastContextValue,
  type ToastOptions,
} from "./useToast";

function unpackToastContent(content: ToastMessage): {
  title?: string;
  message: string;
} {
  const title = content.title?.trim() || undefined;
  const message = content.detail?.trim() ?? "";
  return { title, message };
}

/** {@link ToastProvider}의 속성. */
export interface ToastProviderProps {
  children: ReactNode;
}

/**
 * 앱 전체의 토스트 상태를 관리하고 고정 층({@link ToastStack})을 함께 그린다.
 *
 * 완료 알림(`ok`)은 한 번에 하나만 띄워 4초 뒤 자동으로 비우고,
 * 닫는 알림(`manual`)과 지속 상태(`persistent`)는 같은 키를 제자리 교체하며 직접 닫을 때까지 남긴다.
 */
export function ToastProvider({ children }: ToastProviderProps) {
  const [autoToast, setAutoToast] = useState<AutoToastItem | null>(null);
  const [modalState, setModalState] = useState<{
    item: NoticeModalItem;
    revision: number;
  } | null>(null);
  const [cards, setCards] = useState<ToastItem[]>([]);
  const [layout, setLayout] = useState<ToastLayout>(DEFAULT_TOAST_LAYOUT);

  const nextIdRef = useRef(1);
  const autoRevisionRef = useRef(0);
  const modalRevisionRef = useRef(0);
  const autoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const enterHeldRef = useRef(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Enter") {
        enterHeldRef.current = true;
      }
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key === "Enter") {
        enterHeldRef.current = false;
      }
    };
    const handleBlur = () => {
      enterHeldRef.current = false;
    };
    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("keyup", handleKeyUp, true);
    window.addEventListener("blur", handleBlur);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("keyup", handleKeyUp, true);
      window.removeEventListener("blur", handleBlur);
    };
  }, []);

  const clearAutoTimer = useCallback(() => {
    if (autoTimerRef.current !== null) {
      clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
  }, []);

  const ok = useCallback(
    (content: ToastMessage) => {
      const { title, message } = unpackToastContent(content);
      clearAutoTimer();
      autoRevisionRef.current += 1;
      setAutoToast({
        title,
        message,
        revision: autoRevisionRef.current,
      });
      autoTimerRef.current = setTimeout(() => {
        autoTimerRef.current = null;
        setAutoToast(null);
      }, TOAST_AUTO_DISMISS_MS);
    },
    [clearAutoTimer],
  );

  const modal = useCallback((item: NoticeModalItem) => {
    modalRevisionRef.current += 1;
    setModalState({ item, revision: modalRevisionRef.current });
  }, []);

  const showCard = useCallback((input: CardToastInput) => {
    setCards(
      (prev) =>
        upsertCardToast(prev, input, () => `toast-${nextIdRef.current++}`)
          .items,
    );
  }, []);

  const manual = useCallback(
    (content: ToastMessage, options?: ManualToastOptions) => {
      const { title, message } = unpackToastContent(content);
      showCard({
        ...options,
        kind: "manual",
        tone: options?.tone ?? "info",
        title,
        message,
      });
    },
    [showCard],
  );

  const error = useCallback(
    (content: ToastMessage, options?: ToastOptions) => {
      const { title, message } = unpackToastContent(content);
      showCard({ ...options, kind: "manual", tone: "error", title, message });
    },
    [showCard],
  );

  const dismissByKey = useCallback((dedupeKey: string) => {
    setCards((prev) => removeToastByKey(prev, dedupeKey));
  }, []);

  const dismissByKeyPrefix = useCallback(
    (prefix: string, exceptKey?: string) => {
      setCards((prev) => removeToastsByKeyPrefix(prev, prefix, exceptKey));
    },
    [],
  );

  const clearAll = useCallback(() => {
    clearAutoTimer();
    setAutoToast(null);
    setModalState(null);
    setCards((prev) => (prev.length === 0 ? prev : []));
  }, [clearAutoTimer]);

  const setAudienceMode = useCallback((audienceMode: boolean) => {
    setLayout((prev) =>
      prev.audienceMode === audienceMode ? prev : { ...prev, audienceMode },
    );
  }, []);

  useEffect(() => clearAutoTimer, [clearAutoTimer]);

  const contextValue = useMemo<ToastContextValue>(
    () => ({
      ok,
      modal,
      manual,
      error,
      dismissByKey,
      dismissByKeyPrefix,
      clearAll,
      setAudienceMode,
    }),
    [
      ok,
      modal,
      manual,
      error,
      dismissByKey,
      dismissByKeyPrefix,
      clearAll,
      setAudienceMode,
    ],
  );

  const handleDismissCard = useCallback((item: ToastItem) => {
    item.onDismiss?.();
    setCards((prev) => removeToastById(prev, item.id));
  }, []);

  const handleCloseModal = useCallback(() => {
    setModalState(null);
  }, []);

  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      <ToastStack
        autoToast={autoToast}
        items={cards}
        layout={layout}
        onDismiss={handleDismissCard}
      />
      <NoticeModal
        item={modalState?.item ?? null}
        revision={modalState?.revision ?? 0}
        enterHeldRef={enterHeldRef}
        onClose={handleCloseModal}
      />
    </ToastContext.Provider>
  );
}

/** {@link ToastScope}의 속성. */
export interface ToastScopeProps {
  /** 이 범위 안에서 새 토스트와 알림 모달을 띄워도 되는지 즉시 검사한다. `false`면 무시한다. */
  canShow: () => boolean;
  children: ReactNode;
}

/**
 * 하위 화면에서 새 토스트와 알림 모달을 띄울 조건을 거는 범위 래퍼.
 *
 * 화면 잠금·로그아웃·세션 만료 뒤 늦게 도착한 작업 화면의 성공·실패 응답이
 * 잠금 화면이나 로그인 화면 위에 뜨지 못하게 막을 때 쓴다.
 */
export function ToastScope({ canShow, children }: ToastScopeProps) {
  const parent = useContext(ToastContext);

  const scoped = useMemo<ToastContextValue>(
    () => ({
      ...parent,
      ok: (message) => {
        if (canShow()) {
          parent.ok(message);
        }
      },
      modal: (item) => {
        if (canShow()) {
          parent.modal(item);
        }
      },
      manual: (message, options) => {
        if (canShow()) {
          parent.manual(message, options);
        }
      },
      error: (message, options) => {
        if (canShow()) {
          parent.error(message, options);
        }
      },
    }),
    [parent, canShow],
  );

  return (
    <ToastContext.Provider value={scoped}>{children}</ToastContext.Provider>
  );
}
