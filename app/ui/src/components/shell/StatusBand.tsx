import { useRef, type MouseEvent } from "react";
import { Button } from "../ui/Button";
import styles from "./StatusBand.module.css";

/** 위쪽 한 줄 상태 띠 항목 하나. */
export interface StatusBandItem {
  id: string;
  tone: "info" | "error";
  /** 맨 앞 굵은 상태 이름(예: "연결 끊김", "기기 승인 요청", "백업 실패"). */
  label: string;
  /** 상태 설명 문구. */
  message: string;
  /** 오른쪽 동작 버튼 문구(예: "확인하기"). */
  actionLabel?: string;
  /** 동작 버튼을 눌렀을 때 호출된다. */
  onAction?: () => void;
  /** 닫기 버튼을 둘 때 호출할 함수. 없으면 닫기 버튼을 그리지 않는다(예: 연결 끊김). */
  onDismiss?: () => void;
}

/** {@link StatusBandList}의 속성. */
export interface StatusBandListProps {
  items: readonly StatusBandItem[];
  /** 공개 참관 모드처럼 전체 화면 덮개가 있을 때 맨 위에 고정 띄울지 여부. */
  floating?: boolean;
}

/**
 * 제목줄 바로 아래에서 본문을 밀어내며 지금 상태를 알리는 한 줄 띠 묶음.
 *
 * 여러 상태가 겹치면 세로로 쌓이며, 닫기 버튼이 있는 항목만 사용자가 잠시 접어 둘 수 있다.
 */
export function StatusBandList({
  items,
  floating = false,
}: StatusBandListProps) {
  const bandRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  if (items.length === 0) {
    return null;
  }

  const handleDismiss = (
    item: StatusBandItem,
    index: number,
    event: MouseEvent<HTMLButtonElement>,
  ) => {
    const band = bandRefs.current.get(item.id);
    const keyboardClose =
      event.detail === 0 && (band?.contains(document.activeElement) ?? false);
    const nextBandId = keyboardClose
      ? (items
          .slice(index + 1)
          .find((candidate) =>
            Boolean(
              (candidate.actionLabel && candidate.onAction) ||
              candidate.onDismiss,
            ),
          )?.id ?? null)
      : null;

    item.onDismiss?.();

    if (keyboardClose) {
      queueMicrotask(() => {
        if (nextBandId !== null) {
          const nextButton = bandRefs.current
            .get(nextBandId)
            ?.querySelector<HTMLButtonElement>("button");
          if (nextButton) {
            nextButton.focus();
            return;
          }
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
      });
    }
  };

  return (
    <div
      className={[styles.list, floating ? styles.floating : ""]
        .filter(Boolean)
        .join(" ")}
    >
      {items.map((item, index) => (
        <div
          key={item.id}
          ref={(node) => {
            if (node) {
              bandRefs.current.set(item.id, node);
            } else {
              bandRefs.current.delete(item.id);
            }
          }}
          role={item.tone === "error" ? "alert" : "status"}
          className={[styles.band, styles[item.tone]].join(" ")}
        >
          <p className={styles.text}>
            <strong className={styles.label}>{item.label}</strong>
            {item.message}
          </p>
          {(item.actionLabel && item.onAction) || item.onDismiss ? (
            <div className={styles.actions}>
              {item.actionLabel && item.onAction && (
                <Button size="sm" variant="secondary" onClick={item.onAction}>
                  {item.actionLabel}
                </Button>
              )}
              {item.onDismiss && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={(event) => handleDismiss(item, index, event)}
                >
                  닫기
                </Button>
              )}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}
