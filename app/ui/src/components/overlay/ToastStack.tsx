import type { AutoToastItem, ToastLayout } from "./toastStore";
import styles from "./ToastStack.module.css";

/** {@link ToastStack}의 속성. */
export interface ToastStackProps {
  autoToast: AutoToastItem | null;
  layout: ToastLayout;
}

function OkIcon() {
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

/**
 * 화면 배치를 밀지 않는 고정 층(`z-index: 50`)의 완료 알약 토스트.
 *
 * 창 아래 가운데 작은 알약(`pointer-events: none`, 공개 참관 중에는 88px)으로 뜨며,
 * 화면 읽기 프로그램이 새 알림을 놓치지 않도록 빈 상태에서도 `status` 라이브 영역을 유지한다.
 */
export function ToastStack({ autoToast, layout }: ToastStackProps) {
  return (
    <div
      role="region"
      aria-label="알림"
      data-audience-lifted={layout.audienceMode ? "true" : undefined}
      className={[
        styles.pillViewport,
        layout.audienceMode ? styles.pillLifted : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div role="status" aria-atomic="false">
        {autoToast && (
          <div key={autoToast.revision} className={styles.pill}>
            <span className={styles.pillIcon} aria-hidden="true">
              <OkIcon />
            </span>
            <p className={styles.pillMessage}>
              {autoToast.title && (
                <strong className={styles.pillTitle}>{autoToast.title}</strong>
              )}
              {autoToast.title && autoToast.message ? " " : null}
              {autoToast.message}
            </p>
            {autoToast.revision % 2 === 0 && (
              <span className="visually-hidden">{"\u00A0"}</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
