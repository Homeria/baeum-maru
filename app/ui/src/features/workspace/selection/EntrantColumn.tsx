import type { EntrantResponse } from "../../../api/generated/EntrantResponse";
import { StatusPill } from "../../../components/ui/StatusPill";
import { entrantLabel } from "./selectionData";
import styles from "./SelectionPage.module.css";

/** {@link EntrantColumn}의 속성. */
export interface EntrantColumnProps {
  title: string;
  entrants: readonly EntrantResponse[];
  /** 섞는 중이면 목록을 강조한다. */
  shuffling?: boolean;
  /** 대기자처럼 순번을 붙일지. */
  numbered?: boolean;
  /** 당첨자 칸처럼 파란 머리줄을 쓸지. */
  highlightHeader?: boolean;
  /** 제목 아래 붙일 짧은 안내. */
  note?: string;
  /** 비어 있을 때 안내 문구. */
  emptyText: string;
}

/** 추첨 보드의 세 목록 가운데 하나. 제목과 인원을 보여 준다. */
export function EntrantColumn({
  title,
  entrants,
  shuffling = false,
  numbered = false,
  highlightHeader = false,
  note,
  emptyText,
}: EntrantColumnProps) {
  return (
    <section
      className={styles.column}
      data-shuffling={shuffling ? "true" : undefined}
      aria-label={title}
      aria-busy={shuffling}
    >
      <div
        className={[
          styles.columnHeader,
          highlightHeader ? styles.columnWinnerHeader : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <h3 className={styles.columnTitle}>{title}</h3>
        <div className={styles.metaGroup}>
          {shuffling && (
            <StatusPill tone={highlightHeader ? "neutral" : "primary"}>
              섞는 중
            </StatusPill>
          )}
          <span className={styles.columnCount}>{entrants.length}명</span>
        </div>
      </div>

      {note && <p className={styles.columnNote}>{note}</p>}

      {entrants.length === 0 ? (
        <p className={styles.emptyColumn}>{emptyText}</p>
      ) : numbered ? (
        <ol className={styles.numberedList}>
          {entrants.map((entrant) => (
            <li key={entrant.applicationId} className={styles.numberedItem}>
              {entrantLabel(entrant)}
            </li>
          ))}
        </ol>
      ) : (
        <ul className={styles.entrantList}>
          {entrants.map((entrant) => (
            <li
              key={entrant.applicationId}
              className={[
                styles.entrantItem,
                entrant.guaranteed ? styles.guaranteed : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <span>{entrantLabel(entrant)}</span>
              {entrant.guaranteed && (
                <StatusPill tone="primary">우선</StatusPill>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
