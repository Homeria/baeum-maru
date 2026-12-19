import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_TOAST_LAYOUT,
  TOAST_AUTO_DISMISS_MS,
  removeToastById,
  removeToastByKey,
  removeToastsByKeyPrefix,
  upsertCardToast,
  upsertGlobalToastItem,
  visibleToasts,
  type AutoToastItem,
  type CardToastInput,
  type ToastItem,
  type ToastLayout,
} from "./toastStore";
import { ToastStack } from "./ToastStack";
import {
  ToastContext,
  type ManualToastOptions,
  type ToastContent,
  type ToastContextValue,
  type ToastOptions,
} from "./useToast";

function unpackToastContent(content: ToastContent): {
  title?: string;
  message: string;
} {
  if (typeof content === "string") {
    return { message: content };
  }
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
  const [cards, setCards] = useState<ToastItem[]>([]);
  const [globalCards, setGlobalCards] = useState<ToastItem[]>([]);
  const [layout, setLayout] = useState<ToastLayout>(DEFAULT_TOAST_LAYOUT);

  const nextIdRef = useRef(1);
  const autoRevisionRef = useRef(0);
  const autoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearAutoTimer = useCallback(() => {
    if (autoTimerRef.current !== null) {
      clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
  }, []);

  const ok = useCallback(
    (content: ToastContent) => {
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

  const showCard = useCallback((input: CardToastInput) => {
    setCards(
      (prev) =>
        upsertCardToast(prev, input, () => `toast-${nextIdRef.current++}`)
          .items,
    );
  }, []);

  const manual = useCallback(
    (content: ToastContent, options?: ManualToastOptions) => {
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
    (content: ToastContent, options?: ToastOptions) => {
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
    setCards((prev) => (prev.length === 0 ? prev : []));
  }, [clearAutoTimer]);

  const upsertGlobal = useCallback((item: ToastItem) => {
    setGlobalCards((prev) => upsertGlobalToastItem(prev, item));
  }, []);

  const removeGlobal = useCallback((id: string) => {
    setGlobalCards((prev) =>
      prev.some((item) => item.id === id)
        ? prev.filter((item) => item.id !== id)
        : prev,
    );
  }, []);

  const setAudienceMode = useCallback((audienceMode: boolean) => {
    setLayout((prev) =>
      prev.audienceMode === audienceMode ? prev : { ...prev, audienceMode },
    );
  }, []);

  const setSidebarOpen = useCallback((sidebarOpen: boolean) => {
    setLayout((prev) =>
      prev.sidebarOpen === sidebarOpen ? prev : { ...prev, sidebarOpen },
    );
  }, []);

  useEffect(() => clearAutoTimer, [clearAutoTimer]);

  const contextValue = useMemo<ToastContextValue>(
    () => ({
      ok,
      manual,
      error,
      dismissByKey,
      dismissByKeyPrefix,
      clearAll,
      upsertGlobal,
      removeGlobal,
      setAudienceMode,
      setSidebarOpen,
    }),
    [
      ok,
      manual,
      error,
      dismissByKey,
      dismissByKeyPrefix,
      clearAll,
      upsertGlobal,
      removeGlobal,
      setAudienceMode,
      setSidebarOpen,
    ],
  );

  const shownCards = useMemo(
    () => visibleToasts(globalCards, cards, layout),
    [globalCards, cards, layout],
  );

  const handleDismissCard = useCallback((item: ToastItem) => {
    item.onDismiss?.();
    if (!item.dedupeKey.startsWith("global:")) {
      setCards((prev) => removeToastById(prev, item.id));
    }
  }, []);

  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      <ToastStack
        autoToast={autoToast}
        items={shownCards}
        layout={layout}
        onDismiss={handleDismissCard}
      />
    </ToastContext.Provider>
  );
}

/** {@link ToastScope}의 속성. */
export interface ToastScopeProps {
  /** 이 범위 안에서 새 토스트를 띄워도 되는지 즉시 검사한다. `false`면 새 토스트를 무시한다. */
  canShow: () => boolean;
  children: ReactNode;
}

/**
 * 하위 화면에서 새 토스트를 띄울 조건을 거는 범위 래퍼.
 *
 * 로그아웃·세션 만료 뒤 늦게 도착한 작업 화면의 성공·실패 응답이 로그인 화면에 토스트를
 * 띄우지 못하게 막을 때 쓴다.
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
