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
  enqueueToast,
  removeToastById,
  removeToastByKey,
  removeToastsByKeyPrefix,
  upsertGlobalToastItem,
  visibleToasts,
  type ToastInput,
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

interface TimerEntry {
  remainingMs: number;
  startedAt: number | null;
  timerId: ReturnType<typeof setTimeout> | null;
}

/** {@link ToastProvider}의 속성. */
export interface ToastProviderProps {
  children: ReactNode;
  /** 테스트에서 id 재사용 시 정리 동작을 검증할 때만 넘기는 id 생성기. */
  createId?: () => string;
}

/**
 * 앱 전체의 토스트 상태와 타이머를 관리하고 고정 층({@link ToastStack})을 함께 그린다.
 *
 * 마우스 올림(`hover`)과 키보드 포커스(`focus`) 일시정지 이유를 따로 기억해,
 * 한쪽이 풀려도 다른 쪽이 남아 있으면 4초 자동 닫힘을 계속 멈춘다.
 */
export function ToastProvider({ children, createId }: ToastProviderProps) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const [globalItems, setGlobalItems] = useState<ToastItem[]>([]);
  const [layout, setLayoutState] = useState<ToastLayout>(DEFAULT_TOAST_LAYOUT);
  const [pausedIds, setPausedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );

  const itemsRef = useRef<ToastItem[]>([]);
  const nextIdRef = useRef(1);
  const timersRef = useRef<Map<string, TimerEntry>>(new Map());
  const hoveredIdsRef = useRef<Set<string>>(new Set());
  const focusedIdsRef = useRef<Set<string>>(new Set());

  const syncPaused = useCallback((id: string) => {
    const paused =
      hoveredIdsRef.current.has(id) || focusedIdsRef.current.has(id);
    setPausedIds((prev) => {
      if (prev.has(id) === paused) {
        return prev;
      }
      const next = new Set(prev);
      if (paused) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }, []);

  const cleanupTracking = useCallback((id: string) => {
    const entry = timersRef.current.get(id);
    if (entry?.timerId !== null && entry?.timerId !== undefined) {
      clearTimeout(entry.timerId);
    }
    timersRef.current.delete(id);
    hoveredIdsRef.current.delete(id);
    focusedIdsRef.current.delete(id);
    setPausedIds((prev) => {
      if (!prev.has(id)) {
        return prev;
      }
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  const dismiss = useCallback(
    (id: string) => {
      cleanupTracking(id);
      const next = removeToastById(itemsRef.current, id);
      itemsRef.current = next;
      setItems(next);
    },
    [cleanupTracking],
  );

  const startTimer = useCallback(
    (id: string, durationMs: number) => {
      const existing = timersRef.current.get(id);
      if (existing?.timerId !== null && existing?.timerId !== undefined) {
        clearTimeout(existing.timerId);
      }
      if (hoveredIdsRef.current.has(id) || focusedIdsRef.current.has(id)) {
        timersRef.current.set(id, {
          remainingMs: durationMs,
          startedAt: null,
          timerId: null,
        });
        return;
      }
      const startedAt = Date.now();
      const timerId = setTimeout(() => {
        dismiss(id);
      }, durationMs);
      timersRef.current.set(id, {
        remainingMs: durationMs,
        startedAt,
        timerId,
      });
    },
    [dismiss],
  );

  const pauseToast = useCallback(
    (id: string, reason: "hover" | "focus") => {
      const bucket =
        reason === "hover" ? hoveredIdsRef.current : focusedIdsRef.current;
      if (bucket.has(id)) {
        return;
      }
      bucket.add(id);
      const entry = timersRef.current.get(id);
      if (entry && entry.timerId !== null) {
        clearTimeout(entry.timerId);
        const elapsed =
          entry.startedAt !== null ? Date.now() - entry.startedAt : 0;
        entry.remainingMs = Math.max(0, entry.remainingMs - elapsed);
        entry.startedAt = null;
        entry.timerId = null;
      }
      syncPaused(id);
    },
    [syncPaused],
  );

  const resumeToast = useCallback(
    (id: string, reason: "hover" | "focus") => {
      const bucket =
        reason === "hover" ? hoveredIdsRef.current : focusedIdsRef.current;
      if (!bucket.has(id)) {
        return;
      }
      bucket.delete(id);
      syncPaused(id);
      if (hoveredIdsRef.current.has(id) || focusedIdsRef.current.has(id)) {
        return;
      }
      const entry = timersRef.current.get(id);
      if (entry && entry.timerId === null) {
        startTimer(id, entry.remainingMs);
      }
    },
    [startTimer, syncPaused],
  );

  const show = useCallback(
    (input: ToastInput): string => {
      const result = enqueueToast(
        itemsRef.current,
        input,
        createId ?? (() => `toast-${nextIdRef.current++}`),
      );
      itemsRef.current = result.items;
      setItems(result.items);

      for (const evictedId of result.evictedIds) {
        cleanupTracking(evictedId);
      }
      if (result.target.kind === "auto") {
        startTimer(result.target.id, TOAST_AUTO_DISMISS_MS);
      }
      return result.target.id;
    },
    [cleanupTracking, createId, startTimer],
  );

  const ok = useCallback(
    (message: string, options?: ToastOptions) =>
      show({ ...options, kind: "auto", tone: "ok", message }),
    [show],
  );

  const info = useCallback(
    (message: string, options?: ToastOptions) =>
      show({ ...options, kind: "auto", tone: "info", message }),
    [show],
  );

  const manual = useCallback(
    (message: string, options?: ManualToastOptions) =>
      show({
        ...options,
        kind: "manual",
        tone: options?.tone ?? "info",
        message,
      }),
    [show],
  );

  const error = useCallback(
    (message: string, options?: ToastOptions) =>
      show({ ...options, kind: "manual", tone: "error", message }),
    [show],
  );

  const dismissByKey = useCallback(
    (dedupeKey: string) => {
      const result = removeToastByKey(itemsRef.current, dedupeKey);
      if (result.removedIds.length === 0) {
        return;
      }
      for (const removedId of result.removedIds) {
        cleanupTracking(removedId);
      }
      itemsRef.current = result.items;
      setItems(result.items);
    },
    [cleanupTracking],
  );

  const dismissByKeyPrefix = useCallback(
    (prefix: string, exceptKey?: string) => {
      const result = removeToastsByKeyPrefix(
        itemsRef.current,
        prefix,
        exceptKey,
      );
      if (result.removedIds.length === 0) {
        return;
      }
      for (const removedId of result.removedIds) {
        cleanupTracking(removedId);
      }
      itemsRef.current = result.items;
      setItems(result.items);
    },
    [cleanupTracking],
  );

  const clearAll = useCallback(() => {
    for (const entry of timersRef.current.values()) {
      if (entry.timerId !== null) {
        clearTimeout(entry.timerId);
      }
    }
    timersRef.current.clear();
    hoveredIdsRef.current.clear();
    focusedIdsRef.current.clear();
    setPausedIds((prev) => (prev.size === 0 ? prev : new Set()));
    if (itemsRef.current.length > 0) {
      itemsRef.current = [];
      setItems([]);
    }
  }, []);

  const upsertGlobal = useCallback((item: ToastItem) => {
    setGlobalItems((prev) => upsertGlobalToastItem(prev, item));
  }, []);

  const removeGlobal = useCallback((id: string) => {
    setGlobalItems((prev) =>
      prev.some((item) => item.id === id)
        ? prev.filter((item) => item.id !== id)
        : prev,
    );
  }, []);

  const setLayout = useCallback((next: ToastLayout) => {
    setLayoutState((prev) =>
      prev.liftForAudience === next.liftForAudience &&
      prev.hideBackground === next.hideBackground
        ? prev
        : next,
    );
  }, []);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const entry of timers.values()) {
        if (entry.timerId !== null) {
          clearTimeout(entry.timerId);
        }
      }
      timers.clear();
    };
  }, []);

  const contextValue = useMemo<ToastContextValue>(
    () => ({
      show,
      ok,
      info,
      manual,
      error,
      dismiss,
      dismissByKey,
      dismissByKeyPrefix,
      clearAll,
      upsertGlobal,
      removeGlobal,
      setLayout,
    }),
    [
      show,
      ok,
      info,
      manual,
      error,
      dismiss,
      dismissByKey,
      dismissByKeyPrefix,
      clearAll,
      upsertGlobal,
      removeGlobal,
      setLayout,
    ],
  );

  const shown = useMemo(
    () => visibleToasts(globalItems, items, layout),
    [globalItems, items, layout],
  );

  const handleDismissItem = useCallback(
    (item: ToastItem) => {
      item.onDismiss?.();
      if (!item.dedupeKey.startsWith("global:")) {
        dismiss(item.id);
      }
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      <ToastStack
        items={shown}
        layout={layout}
        pausedIds={pausedIds}
        onDismiss={handleDismissItem}
        onPause={pauseToast}
        onResume={resumeToast}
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

  const scoped = useMemo<ToastContextValue>(() => {
    const guardedShow = (input: ToastInput) =>
      canShow() ? parent.show(input) : "";
    return {
      ...parent,
      show: guardedShow,
      ok: (message, options) =>
        guardedShow({ ...options, kind: "auto", tone: "ok", message }),
      info: (message, options) =>
        guardedShow({ ...options, kind: "auto", tone: "info", message }),
      manual: (message, options) =>
        guardedShow({
          ...options,
          kind: "manual",
          tone: options?.tone ?? "info",
          message,
        }),
      error: (message, options) =>
        guardedShow({ ...options, kind: "manual", tone: "error", message }),
    };
  }, [parent, canShow]);

  return (
    <ToastContext.Provider value={scoped}>{children}</ToastContext.Provider>
  );
}
