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
  type AutoToastItem,
  type ToastLayout,
} from "./toastStore";
import { ToastStack } from "./ToastStack";
import { ToastContext, type ToastContextValue } from "./useToast";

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
 * 앱 전체의 완료 알약 토스트와 가운데 알림 모달 상태를 관리한다.
 *
 * 완료 알림(`ok`)은 한 번에 하나만 띄워 4초 뒤 자동으로 비우고,
 * 읽어야 넘어가는 알림(`modal`)은 확인 버튼·Enter·Esc로 닫을 때까지 남긴다.
 */
export function ToastProvider({ children }: ToastProviderProps) {
  const [autoToast, setAutoToast] = useState<AutoToastItem | null>(null);
  const [modalQueue, setModalQueue] = useState<
    readonly { item: NoticeModalItem; revision: number }[]
  >([]);
  const [layout, setLayout] = useState<ToastLayout>(DEFAULT_TOAST_LAYOUT);

  const autoRevisionRef = useRef(0);
  const modalRevisionRef = useRef(0);
  const autoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const enterHeldRef = useRef(false);
  const suppressEnterUntilReleaseRef = useRef(false);
  const audienceModeRef = useRef(false);
  const lockedRef = useRef(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Enter") {
        return;
      }
      enterHeldRef.current = true;
      if (suppressEnterUntilReleaseRef.current) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    const handleKeyPress = (event: KeyboardEvent) => {
      if (event.key === "Enter" && suppressEnterUntilReleaseRef.current) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key !== "Enter") {
        return;
      }
      enterHeldRef.current = false;
      suppressEnterUntilReleaseRef.current = false;
    };
    const handleBlur = () => {
      enterHeldRef.current = false;
      suppressEnterUntilReleaseRef.current = false;
    };
    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("keypress", handleKeyPress, true);
    window.addEventListener("keyup", handleKeyUp, true);
    window.addEventListener("blur", handleBlur);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("keypress", handleKeyPress, true);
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
      if (lockedRef.current) {
        return;
      }
      const allowInAudience = Boolean(content.allowInAudience);
      if (audienceModeRef.current && !allowInAudience) {
        return;
      }
      const { title, message } = unpackToastContent(content);
      clearAutoTimer();
      autoRevisionRef.current += 1;
      setAutoToast({
        title,
        message,
        allowInAudience,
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
    const entry = { item, revision: modalRevisionRef.current };
    setModalQueue((prev) => [...prev, entry]);
  }, []);

  const clearAll = useCallback(() => {
    clearAutoTimer();
    setAutoToast(null);
    setModalQueue((prev) => (prev.length === 0 ? prev : []));
  }, [clearAutoTimer]);

  const setAudienceMode = useCallback(
    (audienceMode: boolean) => {
      audienceModeRef.current = audienceMode;
      if (audienceMode) {
        setAutoToast((prev) => {
          if (prev && !prev.allowInAudience) {
            clearAutoTimer();
            return null;
          }
          return prev;
        });
      }
      setLayout((prev) =>
        prev.audienceMode === audienceMode ? prev : { ...prev, audienceMode },
      );
    },
    [clearAutoTimer],
  );

  const setLocked = useCallback(
    (locked: boolean) => {
      lockedRef.current = locked;
      if (locked) {
        clearAutoTimer();
        setAutoToast(null);
      }
      setLayout((prev) =>
        prev.locked === locked ? prev : { ...prev, locked },
      );
    },
    [clearAutoTimer],
  );

  useEffect(() => clearAutoTimer, [clearAutoTimer]);

  const contextValue = useMemo<ToastContextValue>(
    () => ({
      ok,
      modal,
      clearAll,
      setAudienceMode,
      setLocked,
    }),
    [ok, modal, clearAll, setAudienceMode, setLocked],
  );

  const currentModal = layout.locked
    ? null
    : layout.audienceMode
      ? (modalQueue.find((entry) => Boolean(entry.item.allowInAudience)) ??
        null)
      : (modalQueue[0] ?? null);

  const activeRevision = currentModal?.revision ?? null;
  const handleCloseModal = useCallback(() => {
    if (activeRevision === null) {
      return;
    }
    setModalQueue((prev) =>
      prev.filter((entry) => entry.revision !== activeRevision),
    );
  }, [activeRevision]);

  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      <ToastStack autoToast={autoToast} layout={layout} />
      <NoticeModal
        item={currentModal?.item ?? null}
        revision={currentModal?.revision ?? 0}
        enterHeldRef={enterHeldRef}
        suppressEnterUntilReleaseRef={suppressEnterUntilReleaseRef}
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
    }),
    [parent, canShow],
  );

  return (
    <ToastContext.Provider value={scoped}>{children}</ToastContext.Provider>
  );
}
