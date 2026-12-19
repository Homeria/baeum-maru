import { useRef, type MouseEvent } from "react";
import { Button } from "../ui/Button";
import type {
  AutoToastItem,
  CardToastTone,
  ToastItem,
  ToastLayout,
} from "./toastStore";
import styles from "./ToastStack.module.css";

/** {@link ToastStack}의 속성. */
export interface ToastStackProps {
  autoToast: AutoToastItem | null;
  items: readonly ToastItem[];
  layout: ToastLayout;
  onDismiss: (item: ToastItem) => void;
}

function ToneIcon({ tone }: { tone: "ok" | CardToastTone }) {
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
 * 화면 배치를 밀지 않는 고정 층(`z-index: 50`)의 토스트 묶음.
 *
 * - 닫는 알림·지속 상태: 일반 화면은 본문 영역 위쪽 가운데(12px), 공개 참관 중에는 오른쪽 아래(88px).
 * - 완료 알림: 창 아래 가운데 작은 알약(`pointer-events: none`, 공개 참관 중 88px).
 * - 화면 읽기 프로그램이 새 알림을 놓치지 않도록 빈 상태에서도 `alert`·`status` 라이브 영역을 유지한다.
 */
export function ToastStack({
  autoToast,
  items,
  layout,
  onDismiss,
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
    const isManual = item.kind === "manual";

    return (
      <div
        key={`${item.id}:${item.revision}`}
        ref={(node) => {
          if (node) {
            cardRefs.current.set(item.id, node);
          } else {
            cardRefs.current.delete(item.id);
          }
        }}
        className={[styles.card, styles[item.tone]].join(" ")}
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
              <p className={styles.message}>
                {item.title && (
                  <strong className={styles.cardTitle}>{item.title}</strong>
                )}
                {item.title && item.message ? " " : null}
                {item.message}
                {item.revision % 2 === 0 && (
                  <span className="visually-hidden">{"\u00A0"}</span>
                )}
              </p>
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
                  닫기
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      role="region"
      aria-label="알림"
      data-audience-lifted={layout.audienceMode ? "true" : undefined}
      data-sidebar-open={
        !layout.audienceMode && layout.sidebarOpen ? "true" : undefined
      }
      className={[
        styles.cardViewport,
        layout.audienceMode
          ? styles.audienceCorner
          : layout.sidebarOpen
            ? styles.withSidebar
            : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div role="alert" aria-atomic="false" className={styles.group}>
        {urgentItems.map(renderCard)}
      </div>
      <div role="status" aria-atomic="false" className={styles.group}>
        {politeItems.map(renderCard)}
        {autoToast && (
          <div
            className={[
              styles.pillViewport,
              layout.audienceMode ? styles.pillLifted : "",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <div key={autoToast.revision} className={styles.pill}>
              <span className={styles.pillIcon} aria-hidden="true">
                <ToneIcon tone="ok" />
              </span>
              <p className={styles.pillMessage}>
                {autoToast.title && (
                  <strong className={styles.pillTitle}>
                    {autoToast.title}
                  </strong>
                )}
                {autoToast.title && autoToast.message ? " " : null}
                {autoToast.message}
              </p>
              {autoToast.revision % 2 === 0 && (
                <span className="visually-hidden">{"\u00A0"}</span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
