import type { ReactNode } from "react";
import styles from "./Tabs.module.css";

/** 탭 하나. */
export interface TabItem<K extends string> {
  key: K;
  label: string;
  /** 탭 이름 오른쪽에 붙일 짧은 숫자 배지(예: 승인 대기 대수). */
  badge?: ReactNode;
}

/** {@link Tabs}의 속성. */
export interface TabsProps<K extends string> {
  /** 탭 묶음의 이름. 탭 안에 탭이 또 있을 때 화면 읽기 프로그램이 구분하게 한다. */
  label?: string;
  items: readonly TabItem<K>[];
  selected: K;
  onSelect: (key: K) => void;
  /** 탭 막대 오른쪽 여백에 둘 보조 영역(예: 관리자 전용 설정). */
  endSlot?: ReactNode;
}

/** 가로로 늘어선 하위 메뉴 탭 카드. 고른 탭을 파란 알약으로 강조한다. */
export function Tabs<K extends string>({
  label,
  items,
  selected,
  onSelect,
  endSlot,
}: TabsProps<K>) {
  return (
    <div className={styles.bar}>
      <div role="tablist" aria-label={label} className={styles.tabList}>
        {items.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={item.key === selected}
            className={styles.tab}
            onClick={() => onSelect(item.key)}
          >
            <span>{item.label}</span>
            {item.badge !== undefined && (
              <span className={styles.badge}>{item.badge}</span>
            )}
          </button>
        ))}
      </div>
      {endSlot && <div className={styles.endSlot}>{endSlot}</div>}
    </div>
  );
}
