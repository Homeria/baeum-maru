import {
  useEffect,
  useId,
  useRef,
  type KeyboardEvent,
  type RefObject,
} from "react";
import type { NoticeModalItem, NoticeModalTone } from "../../lib/toastMessage";
import { Button } from "../ui/Button";
import { useModalDialog } from "./useModalDialog";
import styles from "./NoticeModal.module.css";

function ModalToneIcon({ tone }: { tone: NoticeModalTone }) {
  if (tone === "warn") {
    return (
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M12 3.5L21 19.5H3L12 3.5Z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M12 9.5V13.8"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx="12" cy="16.8" r="1.2" fill="currentColor" />
      </svg>
    );
  }
  if (tone === "error") {
    return (
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
        <path
          d="M12 7.5V13"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx="12" cy="16.3" r="1.2" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="4"
        y="3"
        width="16"
        height="18"
        rx="2.5"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path
        d="M8.5 9H15.5M8.5 13H15.5M8.5 17H12.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** {@link NoticeModal}의 속성. */
export interface NoticeModalProps {
  /** 띄울 알림 모달 내용. `null`이면 닫힌 상태다. */
  item: NoticeModalItem | null;
  /** 같은 모달이나 다음 대기 모달이 열릴 때 갱신되는 일련번호. */
  revision?: number;
  /** 모달이 열릴 시점에 Enter 키가 이미 눌려 있는지 추적하는 참조. */
  enterHeldRef?: RefObject<boolean>;
  /** Enter로 모달을 닫은 뒤 키를 뗄 때까지 반복 입력을 막기 위한 참조. */
  suppressEnterUntilReleaseRef?: { current: boolean };
  /** 확인 버튼, Enter, Esc로 닫을 때 호출된다. */
  onClose: () => void;
}

/**
 * 직원이 읽고 넘어가야 하는 가운데 알림 모달(대기 순번, 추첨 취소, 저장 실패 등).
 *
 * 네이티브 `<dialog>`의 `showModal()`로 띄워 이미 열린 대화상자 위에도 안전하게 겹치며,
 * 닫히면 원래 초점으로 돌아간다. 저장할 때 누르고 있던 Enter로는 바로 닫히지 않고,
 * 닫을 때 길게 누른 Enter도 뗄 때까지 뒤 화면이나 다음 모달로 새지 않는다.
 */
export function NoticeModal({
  item,
  revision = 0,
  enterHeldRef,
  suppressEnterUntilReleaseRef,
  onClose,
}: NoticeModalProps) {
  const open = item !== null;
  const titleId = useId();
  const okButtonRef = useRef<HTMLButtonElement>(null);
  // 모달이 열린 순간 Enter가 눌려 있었다면, 한 번 뗄 때까지 Enter 닫기를 막는다
  const waitingEnterReleaseRef = useRef(false);

  useEffect(() => {
    if (!open) {
      waitingEnterReleaseRef.current = false;
      return;
    }
    waitingEnterReleaseRef.current = Boolean(enterHeldRef?.current);
    okButtonRef.current?.focus();

    const handleKeyUp = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Enter") {
        waitingEnterReleaseRef.current = false;
      }
    };
    const handleBlur = () => {
      waitingEnterReleaseRef.current = false;
    };

    window.addEventListener("keyup", handleKeyUp, true);
    window.addEventListener("blur", handleBlur);
    return () => {
      window.removeEventListener("keyup", handleKeyUp, true);
      window.removeEventListener("blur", handleBlur);
    };
  }, [open, revision, enterHeldRef]);

  const { dialogRef, isClosingProgrammatically } = useModalDialog({
    open,
    allowOutsideDismiss: false,
    initialFocusRef: okButtonRef,
    onOutsideDismiss: () => undefined,
  });

  if (item === null) {
    return null;
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key !== "Enter") {
      return;
    }
    if (event.repeat || waitingEnterReleaseRef.current) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (suppressEnterUntilReleaseRef) {
      suppressEnterUntilReleaseRef.current = true;
    }
    onClose();
  };

  const dialogAttrs: Record<string, string> = { closedby: "closerequest" };
  const items = item.items ?? [];

  return (
    <dialog
      {...dialogAttrs}
      ref={dialogRef}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className={styles.dialog}
      onKeyDown={handleKeyDown}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={() => {
        const dialog = dialogRef.current;
        if (dialog) {
          dialog.returnValue = "";
        }
        if (dialog?.open) {
          return;
        }
        if (open && !isClosingProgrammatically()) {
          onClose();
        }
      }}
    >
      <div className={styles.content}>
        <span
          className={[styles.emblem, styles[`${item.tone}Emblem`]].join(" ")}
          aria-hidden="true"
        >
          <ModalToneIcon tone={item.tone} />
        </span>

        <div className={styles.heading}>
          <h2 id={titleId} className={styles.title}>
            {item.title}
          </h2>
          {item.subject && <p className={styles.subject}>{item.subject}</p>}
        </div>

        {items.length === 1 && (
          <div className={styles.hero}>
            <p className={styles.heroCourse}>{items[0].course}</p>
            <p className={styles.heroValue}>{items[0].value}</p>
            {items[0].note && (
              <p className={styles.heroItemNote}>{items[0].note}</p>
            )}
          </div>
        )}

        {items.length === 2 && (
          <div className={styles.tileGrid}>
            {items.map((entry, index) => (
              <div key={`${entry.course}-${index}`} className={styles.tile}>
                <span className={styles.tileCourse}>{entry.course}</span>
                <span className={styles.tileValue}>{entry.value}</span>
                {entry.note && (
                  <span className={styles.tileNote}>{entry.note}</span>
                )}
              </div>
            ))}
          </div>
        )}

        {items.length >= 3 && (
          <ul className={styles.itemList}>
            {items.map((entry, index) => (
              <li key={`${entry.course}-${index}`} className={styles.itemRow}>
                <span className={styles.itemMeta}>
                  <span className={styles.itemCourse}>{entry.course}</span>
                  {entry.note && (
                    <span className={styles.itemNote}>{entry.note}</span>
                  )}
                </span>
                <span className={styles.itemValue}>{entry.value}</span>
              </li>
            ))}
          </ul>
        )}

        {item.callout && (
          <div
            className={[styles.callout, styles[`${item.tone}Callout`]].join(
              " ",
            )}
          >
            {item.callout}
          </div>
        )}

        {item.note && <p className={styles.note}>{item.note}</p>}

        <Button
          ref={okButtonRef}
          type="button"
          variant="primary"
          className={styles.confirmButton}
          onClick={onClose}
        >
          확인
        </Button>
      </div>
    </dialog>
  );
}
