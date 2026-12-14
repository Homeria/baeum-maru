import { useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { Button } from "../ui/Button";
import { useModalDialog } from "./useModalDialog";
import styles from "./ModalDialog.module.css";

function CloseIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M5.5 5.5L14.5 14.5M14.5 5.5L5.5 14.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** {@link ModalDialog}의 속성. */
export interface ModalDialogProps {
  /** 대화상자 열림 여부. */
  open: boolean;
  /** 대화상자 제목. `aria-labelledby`로 연결된다. */
  title: string;
  /** 제목 아래 짧은 보조 설명. */
  subtitle?: string;
  /** 편집 중인 바뀐 내용이 있는지 여부. 참이면 닫기 전에 한 번 더 묻는다. */
  isDirty?: boolean;
  /** 닫기 요청 시 호출된다(Esc, 닫기 버튼, 바깥 클릭). */
  onClose: () => void;
  /** 작업 처리 중 여부. 참이면 Esc·바깥 클릭·닫기 버튼으로 닫히지 않는다. */
  busy?: boolean;
  /** 바깥 어두운 영역을 눌러 닫을 수 있는지 여부. 기본값은 `false`. */
  lightDismiss?: boolean;
  /** 가로 폭. 확인 창은 `"sm"`, 일반 입력 창은 `"md"`, 목록이 넓은 창은 `"lg"`, 여러 줄 입력 창은 `"xl"`. */
  size?: "sm" | "md" | "lg" | "xl";
  /** 본문 배치. 기본값 `"scroll"`은 본문 전체를 스크롤하고, `"fixed"`는 안쪽에서 고정 영역과 스크롤 영역을 직접 나눈다. */
  bodyLayout?: "scroll" | "fixed";
  /** 열릴 때 처음 초점을 둘 요소 참조(예: 안전한 "그만두기" 버튼). */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** 바닥 왼쪽에 배치할 위험·보조 동작 영역(예: 삭제 버튼). */
  footerLeft?: ReactNode;
  /** 바닥 오른쪽에 기본 취소 버튼(예: "취소")을 둘 때 문구. 누르면 닫기 확인을 거친다. */
  cancelLabel?: string;
  /** 바닥 오른쪽에 배치할 버튼 영역. */
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}

/**
 * 네이티브 `<dialog>`의 `showModal()`로 띄우는 공통 모달 대화상자.
 *
 * 열릴 때 뒤쪽 화면 비활성(`inert`)과 포커스 가둠을 제공하고, 닫히거나 언마운트될 때 원래 버튼으로 초점을 돌려준다.
 * 바꾼 내용(`isDirty`)이 있으면 실수로 잃지 않도록 닫기 확인 대화상자를 띄운다.
 */
export function ModalDialog({
  open,
  title,
  subtitle,
  isDirty = false,
  onClose,
  busy = false,
  lightDismiss = false,
  size = "md",
  bodyLayout = "scroll",
  initialFocusRef,
  footerLeft,
  cancelLabel,
  footer,
  children,
  className,
}: ModalDialogProps) {
  const titleId = useId();
  const keepEditingRef = useRef<HTMLButtonElement>(null);
  const [confirmingClose, setConfirmingClose] = useState(false);

  function requestClose() {
    if (busy) {
      return;
    }
    if (isDirty) {
      setConfirmingClose(true);
      return;
    }
    onClose();
  }

  const {
    dialogRef,
    isClosingProgrammatically,
    handlePointerDown,
    handlePointerUp,
  } = useModalDialog({
    open,
    allowOutsideDismiss: lightDismiss && !busy && !confirmingClose,
    deferToNativeClosedBy: !isDirty,
    initialFocusRef,
    onOutsideDismiss: requestClose,
  });

  if (!open) {
    return null;
  }

  const closedby =
    busy || isDirty ? "none" : lightDismiss ? "any" : "closerequest";
  const dialogAttrs: Record<string, string> = { closedby };
  const hasFooterRight = Boolean(cancelLabel || footer);

  return (
    <dialog
      {...dialogAttrs}
      ref={dialogRef}
      aria-labelledby={titleId}
      className={[styles.dialog, styles[size], className]
        .filter(Boolean)
        .join(" ")}
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
      onClose={() => {
        const dialog = dialogRef.current;
        if (dialog) {
          dialog.returnValue = "";
        }
        // 실제 브라우저는 dialog.close()의 close 이벤트를 비동기로 보낸다.
        // StrictMode 이중 마운트 등으로 정리 직후 다시 열린 모달에 낡은 close가 도착하면
        // dialog.open이 이미 참이므로 무시한다.
        if (dialog?.open) {
          return;
        }
        if (open && !busy && !isClosingProgrammatically()) {
          requestClose();
        }
      }}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      <div className={styles.header}>
        <div className={styles.headingGroup}>
          <h1 id={titleId} className={styles.title}>
            {title}
          </h1>
          {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
        </div>
        <button
          type="button"
          className={styles.closeButton}
          aria-label="대화상자 닫기"
          title="닫기"
          disabled={busy}
          onClick={requestClose}
        >
          <CloseIcon />
        </button>
      </div>
      <div
        className={[styles.body, bodyLayout === "fixed" ? styles.bodyFixed : ""]
          .filter(Boolean)
          .join(" ")}
      >
        {children}
      </div>
      {(footerLeft || hasFooterRight) && (
        <div
          className={[styles.footer, footerLeft ? styles.footerSplit : ""]
            .filter(Boolean)
            .join(" ")}
        >
          {footerLeft && <div className={styles.footerLeft}>{footerLeft}</div>}
          {hasFooterRight && (
            <div className={styles.footerRight}>
              {cancelLabel && (
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={requestClose}
                >
                  {cancelLabel}
                </Button>
              )}
              {footer}
            </div>
          )}
        </div>
      )}

      {confirmingClose && (
        <ModalDialog
          open
          size="sm"
          title="저장하지 않은 내용이 있습니다"
          initialFocusRef={keepEditingRef}
          onClose={() => setConfirmingClose(false)}
          footer={
            <>
              <Button
                ref={keepEditingRef}
                variant="secondary"
                onClick={() => setConfirmingClose(false)}
              >
                계속 편집
              </Button>
              <Button
                variant="dangerSolid"
                onClick={() => {
                  setConfirmingClose(false);
                  onClose();
                }}
              >
                버리고 닫기
              </Button>
            </>
          }
        >
          <p className={styles.confirmText}>
            지금 닫으면 고친 내용이 사라집니다. 그대로 닫을까요?
          </p>
        </ModalDialog>
      )}
    </dialog>
  );
}
