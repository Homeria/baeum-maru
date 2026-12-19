import { useEffect, useRef } from "react";
import type { SharedMemoResponse } from "../../../api/generated/SharedMemoResponse";
import { Button } from "../../../components/ui/Button";
import { formatLocalDateMinute } from "../../../lib/dates";
import styles from "./SharedMemosPage.module.css";

/** {@link SharedMemoList}의 속성. */
export interface SharedMemoListProps {
  items: readonly SharedMemoResponse[];
  onDeleteRequest: (memo: SharedMemoResponse) => void;
}

/**
 * 공용 메모 목록을 서버 정렬 그대로 표시한다.
 *
 * 초점이 있던 삭제 버튼이 다른 PC의 삭제로 사라지면 가까운 삭제 버튼이나 화면 제목으로 초점을 옮긴다.
 */
export function SharedMemoList({
  items,
  onDeleteRequest,
}: SharedMemoListProps) {
  const deleteButtonRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const focusedDeleteIdRef = useRef<number | null>(null);
  const prevItemsRef = useRef<readonly SharedMemoResponse[]>(items);

  useEffect(() => {
    const prevItems = prevItemsRef.current;
    const focusedId = focusedDeleteIdRef.current;
    prevItemsRef.current = items;

    if (focusedId === null) {
      return;
    }
    const prevIndex = prevItems.findIndex((item) => item.id === focusedId);
    if (prevIndex === -1) {
      return;
    }
    const stillDeletable = items.some(
      (item) => item.id === focusedId && item.canDelete,
    );
    if (stillDeletable) {
      return;
    }

    focusedDeleteIdRef.current = null;
    const focusLost =
      document.activeElement === document.body ||
      document.activeElement === null;
    if (!focusLost) {
      return;
    }

    const nextCandidate =
      prevItems
        .slice(prevIndex + 1)
        .find((prev) =>
          items.some((curr) => curr.id === prev.id && curr.canDelete),
        ) ??
      [...prevItems.slice(0, prevIndex)]
        .reverse()
        .find((prev) =>
          items.some((curr) => curr.id === prev.id && curr.canDelete),
        ) ??
      items.find((curr) => curr.canDelete);

    if (nextCandidate) {
      deleteButtonRefs.current.get(nextCandidate.id)?.focus();
      return;
    }

    const heading = document.querySelector<HTMLElement>(
      "h1[tabindex], header h1, h1",
    );
    if (heading) {
      if (!heading.hasAttribute("tabindex")) {
        heading.tabIndex = -1;
      }
      heading.focus();
    }
  }, [items]);

  return (
    <section className={styles.listSection} aria-label="공용 메모 목록">
      <div className={styles.listHeader}>
        <h2 className={styles.listTitle}>최근 메모 {items.length}건</h2>
        <span className={styles.listSub}>최신 글이 위에 보입니다</span>
      </div>
      <ul className={styles.memoList}>
        {items.map((memo) => (
          <li key={memo.id} className={styles.memoCard}>
            <div className={styles.memoMeta}>
              <div className={styles.memoAuthorRow}>
                <span className={styles.memoAuthor}>{memo.authorName}</span>
                <span className={styles.memoTime}>
                  {formatLocalDateMinute(memo.createdAt)}
                </span>
              </div>
              {memo.canDelete && (
                <Button
                  ref={(node) => {
                    if (node) {
                      deleteButtonRefs.current.set(memo.id, node);
                    } else {
                      deleteButtonRefs.current.delete(memo.id);
                    }
                  }}
                  type="button"
                  size="sm"
                  variant="danger"
                  onFocus={() => {
                    focusedDeleteIdRef.current = memo.id;
                  }}
                  onBlur={(event) => {
                    // 다른 요소로 직접 옮겼을 때만 해제한다(재조회로 버튼이 사라질 때는 null)
                    if (event.relatedTarget !== null) {
                      focusedDeleteIdRef.current = null;
                    }
                  }}
                  onClick={() => onDeleteRequest(memo)}
                >
                  삭제
                </Button>
              )}
            </div>
            <p className={styles.memoContent}>{memo.content}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
