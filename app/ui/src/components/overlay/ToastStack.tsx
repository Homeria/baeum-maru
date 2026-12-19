import { useRef, type MouseEvent } from "react";
import { Button } from "../ui/Button";
import type { ToastItem, ToastLayout, ToastTone } from "./toastStore";
import styles from "./ToastStack.module.css";

/** {@link ToastStack}의 속성. */
export interface ToastStackProps {
  items: readonly ToastItem[];
  layout: ToastLayout;
  pausedIds: ReadonlySet<string>;
  onDismiss: (item: ToastItem) => void;
  onPause: (id: string, reason: "hover" | "focus") => void;
  onResume: (id: string, reason: "hover" | "focus") => void;
}

function ToneIcon({ tone }: { tone: ToastTone }) {
  if (tone === "ok") {
    return (
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M3.5 8.5L6.5 11.5L12.5 4.5"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (tone === "error") {
    return (
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M8 4.5V8.75"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx="8" cy="11.5" r="1.1" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="8" cy="4.5" r="1.1" fill="currentColor" />
      <path
        d="M8 7.25V11.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * 화면 배치를 밀지 않고 오른쪽 아래 고정 층(`z-index: 50`)에 쌓이는 토스트 묶음.
 *
 * 화면 읽기 프로그램이 새 알림을 놓치지 않도록 빈 상태에서도 `alert`와 `status` 라이브 영역을 유지한다.
 */
export function ToastStack({
  items,
  layout,
  pausedIds,
  onDismiss,
  onPause,
  onResume,
}: ToastStackProps) {
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const urgentItems = items.filter((item) => item.tone === "error");
  const politeItems = items.filter((item) => item.tone !== "error");

  const dismissWithFocus = (
    item: ToastItem,
    event: MouseEvent<HTMLButtonElement>,
  ) => {
    const card = cardRefs.current.get(item.id);
    // 키보드(Enter·Space, detail === 0)로 토스트 내부 버튼에서 닫았을 때만 인접 토스트로 포커스를 옮긴다
    const keyboardClose =
      event.detail === 0 && (card?.contains(document.activeElement) ?? false);

    let nextFocusId: string | null = null;
    if (keyboardClose) {
      const focusableItems = items.filter(
        (candidate) =>
          candidate.kind !== "persistent" ||
          Boolean(candidate.actionLabel && candidate.onAction),
      );
      const currentIndex = focusableItems.findIndex(
        (candidate) => candidate.id === item.id,
      );
      if (currentIndex !== -1) {
        const neighbor =
          focusableItems[currentIndex + 1] ?? focusableItems[currentIndex - 1];
        nextFocusId = neighbor?.id ?? null;
      }
    }

    onDismiss(item);

    if (nextFocusId !== null) {
      const targetId = nextFocusId;
      queueMicrotask(() => {
        const targetCard = cardRefs.current.get(targetId);
        targetCard?.querySelector<HTMLButtonElement>("button")?.focus();
      });
    }
  };

  const renderCard = (item: ToastItem) => {
    const paused = pausedIds.has(item.id);
    const isAuto = item.kind === "auto";
    const isManual = item.kind === "manual";

    return (
      <div
        key={item.id}
        ref={(node) => {
          if (node) {
            cardRefs.current.set(item.id, node);
          } else {
            cardRefs.current.delete(item.id);
          }
        }}
        className={[styles.card, styles[item.tone]].join(" ")}
        onMouseEnter={() => {
          if (isAuto) {
            onPause(item.id, "hover");
          }
        }}
        onMouseLeave={() => {
          if (isAuto) {
            onResume(item.id, "hover");
          }
        }}
        onFocus={() => {
          if (isAuto) {
            onPause(item.id, "focus");
          }
        }}
        onBlur={(event) => {
          if (!isAuto) {
            return;
          }
          const nextTarget = event.relatedTarget as Node | null;
          if (!event.currentTarget.contains(nextTarget)) {
            onResume(item.id, "focus");
          }
        }}
      >
        <div className={styles.body}>
          <span
            className={[styles.iconBadge, styles[`${item.tone}Icon`]].join(" ")}
            aria-hidden="true"
          >
            <ToneIcon tone={item.tone} />
          </span>

          <div className={styles.content}>
            <div className={styles.messageRow}>
              {item.badge && (
                <span
                  className={[styles.badge, styles[`${item.tone}Badge`]].join(
                    " ",
                  )}
                >
                  {item.badge}
                </span>
              )}
              <p className={styles.message}>{item.message}</p>
              {item.repeatCount > 1 && (
                <span
                  className={styles.repeat}
                  aria-label={`${item.repeatCount}번 반복`}
                >
                  {`×${item.repeatCount}`}
                </span>
              )}
            </div>

            {isManual && (
              <div className={styles.actions}>
                {item.actionLabel && item.onAction && (
                  <Button
                    size="sm"
                    variant={item.tone === "error" ? "dangerSolid" : "primary"}
                    onClick={item.onAction}
                  >
                    {item.actionLabel}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={(event) => dismissWithFocus(item, event)}
                >
                  {item.dismissLabel ?? "닫기"}
                </Button>
              </div>
            )}
          </div>

          {isAuto && (
            <button
              type="button"
              className={styles.closeIconButton}
              aria-label={item.dismissLabel ?? "알림 닫기"}
              title="닫기"
              onClick={(event) => dismissWithFocus(item, event)}
            >
              ×
            </button>
          )}
        </div>

        {isAuto && (
          <div className={styles.progressTrack} aria-hidden="true">
            <div
              key={item.revision}
              className={[
                styles.progressBar,
                styles[`${item.tone}Progress`],
                paused ? styles.progressPaused : "",
              ]
                .filter(Boolean)
                .join(" ")}
            />
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      role="region"
      aria-label="알림"
      data-audience-lifted={layout.liftForAudience ? "true" : undefined}
      className={[styles.viewport, layout.liftForAudience ? styles.lifted : ""]
        .filter(Boolean)
        .join(" ")}
    >
      <div role="alert" aria-atomic="false" className={styles.group}>
        {urgentItems.map(renderCard)}
      </div>
      <div role="status" aria-atomic="false" className={styles.group}>
        {politeItems.map(renderCard)}
      </div>
    </div>
  );
}
