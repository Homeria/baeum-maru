import { useEffect, useId, useRef, useState } from "react";
import type { PriorityReasonResponse } from "../../../api/generated/PriorityReasonResponse";
import styles from "./PrioritySelector.module.css";

/** {@link PrioritySelector}의 속성. */
export interface PrioritySelectorProps {
  /** 기관이 등록한 우선 배정 사유 목록. */
  reasons: readonly PriorityReasonResponse[];
  /** 현재 선택된 사유 id 목록. */
  checked: readonly number[];
  /** 접근성 라벨에 쓸 강좌 이름. */
  courseName: string;
  /** 비활성 여부. */
  disabled?: boolean;
  /** 사유 하나를 켜거나 끌 때 호출된다. */
  onToggle: (reasonId: number) => void;
}

/**
 * 슬롯 하단에 놓는 컴팩트 우선 배정 사유 선택기(BR-S12 복수 선택 지원).
 *
 * 닫혀 있을 때는 `우선 배정: 없음` 또는 고른 사유를 노란 강조로 보여 주고,
 * 누르면 체크박스 목록이 열려 여러 사유를 함께 고를 수 있다.
 */
export function PrioritySelector({
  reasons,
  checked,
  courseName,
  disabled = false,
  onToggle,
}: PrioritySelectorProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) {
      return;
    }
    const handlePointerDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const selectedNames = reasons
    .filter((reason) => checked.includes(reason.id))
    .map((reason) => reason.name);

  const labelText =
    selectedNames.length === 0
      ? "우선 배정: 없음"
      : selectedNames.length === 1
        ? `우선 배정: ${selectedNames[0]}`
        : `우선 배정: ${selectedNames[0]} 외 ${selectedNames.length - 1}건`;

  return (
    <div ref={wrapRef} className={styles.wrap}>
      <button
        type="button"
        className={[
          styles.trigger,
          selectedNames.length > 0 ? styles.triggerActive : "",
        ]
          .filter(Boolean)
          .join(" ")}
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`${courseName} ${labelText}`}
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className={styles.triggerText}>{labelText}</span>
        <span className={styles.caret} aria-hidden="true">
          {open ? "▴" : "▾"}
        </span>
      </button>

      {open && !disabled && (
        <div
          id={menuId}
          role="group"
          aria-label={`${courseName} 우선 배정`}
          className={styles.popover}
        >
          {reasons.map((reason) => (
            <label key={reason.id} className={styles.option}>
              <input
                type="checkbox"
                checked={checked.includes(reason.id)}
                onChange={() => onToggle(reason.id)}
              />
              <span>{reason.name}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
