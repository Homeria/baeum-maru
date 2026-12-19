import {
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type Ref,
} from "react";
import { Card } from "../../../components/surface/Card";
import { Button } from "../../../components/ui/Button";
import {
  SHARED_MEMO_GUIDE,
  SHARED_MEMO_MAX_LENGTH,
  sharedMemoCharCount,
} from "./sharedMemoData";
import styles from "./SharedMemosPage.module.css";

/** 부모 화면이 저장 결과에 따라 입력 칸을 비우거나 오류를 표시할 때 쓰는 핸들. */
export interface SharedMemoComposerHandle {
  reset: () => void;
  showError: (message: string) => void;
}

/** {@link SharedMemoComposer}의 속성. */
export interface SharedMemoComposerProps {
  pending: boolean;
  onSubmit: (content: string) => void;
  ref?: Ref<SharedMemoComposerHandle>;
}

/**
 * 새 공용 메모를 쓰는 카드.
 *
 * 쓰던 글과 인라인 오류를 지역 상태로 두어 목록 재조회 중에도 입력과 초점이 흔들리지 않는다.
 */
export function SharedMemoComposer({
  pending,
  onSubmit,
  ref,
}: SharedMemoComposerProps) {
  const inputId = useId();
  const guideId = `${inputId}-guide`;
  const countId = `${inputId}-count`;
  const errorId = `${inputId}-error`;
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const [content, setContent] = useState("");
  const [error, setError] = useState<string | null>(null);

  useImperativeHandle(ref, () => ({
    reset() {
      setContent("");
      setError(null);
    },
    showError(message: string) {
      setError(message);
    },
  }));

  const count = sharedMemoCharCount(content);
  const isOver = count > SHARED_MEMO_MAX_LENGTH;
  const describedBy = [guideId, countId, error ? errorId : null]
    .filter(Boolean)
    .join(" ");

  const triggerSubmit = () => {
    if (pending) {
      return;
    }
    // 저장 중 readOnly로 잠가 초점을 유지하고, 성공·422·실패 모달 닫기 뒤에도 이어 쓸 수 있게 한다
    textareaRef.current?.focus();
    onSubmit(content);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    triggerSubmit();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // [실험 03]: 한글 조합 중 Enter·Ctrl+Enter 무시
    if (event.nativeEvent.isComposing || event.key === "Process") {
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      triggerSubmit();
    }
  };

  return (
    <Card>
      <form className={styles.composerBody} onSubmit={handleSubmit} noValidate>
        <div className={styles.composerGuide}>
          <label htmlFor={inputId} className={styles.composerLabel}>
            새 메모
          </label>
          <p id={guideId} className={styles.composerHint}>
            {SHARED_MEMO_GUIDE}
          </p>
        </div>
        <textarea
          ref={textareaRef}
          id={inputId}
          rows={3}
          readOnly={pending}
          aria-busy={pending || undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={styles.textarea}
          placeholder="다른 직원에게 전할 말을 적어 주세요."
          value={content}
          onChange={(event) => {
            if (pending) {
              return;
            }
            setContent(event.target.value);
            if (error !== null) {
              setError(null);
            }
          }}
          onKeyDown={handleKeyDown}
        />
        {error && (
          <p id={errorId} className={styles.fieldError} role="alert">
            {error}
          </p>
        )}
        <div className={styles.composerFooter}>
          <p
            id={countId}
            className={[styles.charMeta, isOver ? styles.charMetaOver : ""]
              .filter(Boolean)
              .join(" ")}
          >
            {count} / {SHARED_MEMO_MAX_LENGTH}자 · Ctrl+Enter로 등록
          </p>
          <Button
            type="submit"
            variant="primary"
            busy={pending}
            busyLabel="등록하는 중…"
          >
            등록
          </Button>
        </div>
      </form>
    </Card>
  );
}
