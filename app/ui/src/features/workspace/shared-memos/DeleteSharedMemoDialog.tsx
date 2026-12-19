import { useRef } from "react";
import type { SharedMemoResponse } from "../../../api/generated/SharedMemoResponse";
import { ModalDialog } from "../../../components/overlay/ModalDialog";
import { Button } from "../../../components/ui/Button";
import { formatLocalDateMinute } from "../../../lib/dates";
import { sharedMemoPreview } from "./sharedMemoData";
import styles from "./SharedMemosPage.module.css";

/** {@link DeleteSharedMemoDialog}의 속성. */
export interface DeleteSharedMemoDialogProps {
  memo: SharedMemoResponse;
  deleting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** 공용 메모 삭제 전 작성자와 본문 앞부분을 보여 주고 한 번 더 확인하는 모달(BR-N2). */
export function DeleteSharedMemoDialog({
  memo,
  deleting,
  onConfirm,
  onCancel,
}: DeleteSharedMemoDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  return (
    <ModalDialog
      open
      size="sm"
      title="공용 메모를 삭제할까요?"
      busy={deleting}
      initialFocusRef={cancelRef}
      onClose={onCancel}
      footer={
        <>
          <Button
            ref={cancelRef}
            variant="secondary"
            disabled={deleting}
            onClick={onCancel}
          >
            취소
          </Button>
          <Button
            variant="dangerSolid"
            busy={deleting}
            busyLabel="삭제하는 중…"
            onClick={() => {
              if (!deleting) {
                onConfirm();
              }
            }}
          >
            삭제
          </Button>
        </>
      }
    >
      <div className={styles.dialogBody}>
        <div className={styles.previewBox}>
          <p className={styles.previewMeta}>
            <span className={styles.previewAuthor}>{memo.authorName}</span> ·{" "}
            {formatLocalDateMinute(memo.createdAt)}
          </p>
          <p className={styles.previewText}>
            {sharedMemoPreview(memo.content)}
          </p>
        </div>
        <p className={styles.confirmText}>삭제하면 되돌릴 수 없습니다.</p>
      </div>
    </ModalDialog>
  );
}
