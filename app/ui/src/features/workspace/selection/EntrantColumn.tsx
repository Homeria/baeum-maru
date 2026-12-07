import type { EntrantResponse } from "../../../api/generated/EntrantResponse";
import { StatusPill } from "../../../components/ui/StatusPill";
import styles from "./SelectionPage.module.css";

/** {@link EntrantColumn}의 속성. */
export interface EntrantColumnProps {
  title: string;
  /** 열 성격에 따라 머리줄과 카드 색을 맞춘다. */
  variant: "applicants" | "winners" | "waitlisted";
  entrants: readonly EntrantResponse[];
  /** 머리줄 오른쪽에 보여 줄 인원 글자(기본값 `${entrants.length}명`). */
  countText?: string;
  /** 섞는 중이면 목록을 강조하고 머리줄에 `섞는 중`을 표시한다. */
  shuffling?: boolean;
  /** 자리 보장 신청에 `우선` 배지를 표시할지 여부. */
  showPriorityBadge?: boolean;
  /** 공개 참관 결과 강조(진한 테두리·바탕 채움). */
  emphasized?: boolean;
  /** 부모 그리드 높이를 꽉 채우고 내부 목록만 스크롤할지 여부(참관 모드). */
  fillHeight?: boolean;
  /** 빔 프로젝터·큰 화면용으로 글자와 카드 크기를 키울지 여부(참관 모드). */
  large?: boolean;
  /** 비어 있을 때 굵은 제목. */
  emptyTitle?: string;
  /** 비어 있을 때 설명 문구. */
  emptyText: string;
}

/** 추첨 보드의 세 목록 가운데 하나. 제목과 인원, 카드 목록을 보여 준다. */
export function EntrantColumn({
  title,
  variant,
  entrants,
  countText,
  shuffling = false,
  showPriorityBadge = true,
  emphasized = false,
  fillHeight = false,
  large = false,
  emptyTitle,
  emptyText,
}: EntrantColumnProps) {
  const headerClass =
    variant === "winners"
      ? styles.columnWinnerHeader
      : variant === "waitlisted"
        ? styles.columnWaitlistHeader
        : styles.columnApplicantHeader;

  const columnEmphasizedClass =
    emphasized && variant === "winners"
      ? styles.columnWinnerEmphasized
      : emphasized && variant === "waitlisted"
        ? styles.columnWaitlistEmphasized
        : "";

  const displayCount = countText ?? `${entrants.length}명`;

  return (
    <section
      className={[
        styles.column,
        fillHeight ? styles.columnFillHeight : "",
        large ? styles.columnLarge : "",
        columnEmphasizedClass,
      ]
        .filter(Boolean)
        .join(" ")}
      data-shuffling={shuffling ? "true" : undefined}
      aria-label={title}
      aria-busy={shuffling}
    >
      <div className={[styles.columnHeader, headerClass].join(" ")}>
        <h3 className={styles.columnTitle}>{title}</h3>
        <span
          className={[
            styles.columnCount,
            shuffling ? styles.columnCountShuffling : "",
          ]
            .filter(Boolean)
            .join(" ")}
        >
          {shuffling ? `섞는 중 · ${displayCount}` : displayCount}
        </span>
      </div>

      {entrants.length === 0 ? (
        <div className={styles.emptyColumn}>
          {emptyTitle && <p className={styles.emptyTitle}>{emptyTitle}</p>}
          <p className={styles.emptyDesc}>{emptyText}</p>
        </div>
      ) : variant === "waitlisted" ? (
        <ol className={styles.cardList}>
          {entrants.map((entrant, index) => (
            <li
              key={entrant.applicationId}
              className={[
                styles.entrantCard,
                emphasized ? styles.waitlistCardEmphasized : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <span className={styles.cardLeft}>
                <span
                  className={[
                    styles.rankCircle,
                    emphasized ? styles.rankCircleSolid : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {index + 1}
                </span>
                <span className={styles.memberName}>{entrant.memberName}</span>
              </span>
              <span className={styles.memberNo}>{entrant.memberNo}</span>
            </li>
          ))}
        </ol>
      ) : (
        <ul className={styles.cardList}>
          {entrants.map((entrant) => {
            const cardTone =
              variant === "winners"
                ? entrant.guaranteed
                  ? emphasized
                    ? styles.winnerCardPriorityEmphasized
                    : styles.winnerCardPriority
                  : emphasized
                    ? styles.winnerCardEmphasized
                    : styles.winnerCard
                : "";
            return (
              <li
                key={entrant.applicationId}
                className={[styles.entrantCard, cardTone]
                  .filter(Boolean)
                  .join(" ")}
              >
                <span className={styles.cardLeft}>
                  <span className={styles.memberName}>
                    {entrant.memberName}
                  </span>
                  {showPriorityBadge && entrant.guaranteed && (
                    <StatusPill tone="turn">우선</StatusPill>
                  )}
                </span>
                <span className={styles.memberNo}>{entrant.memberNo}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
