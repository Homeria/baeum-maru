import { useRef } from "react";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import { ModalDialog } from "../../../components/overlay/ModalDialog";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { courseName } from "../courses";
import { EntrantColumn } from "./EntrantColumn";
import { guaranteedOf, lotteryButtons, resultColumns } from "./selectionData";
import { useLotteryBoard } from "./useLotteryBoard";
import styles from "./AudienceLotteryView.module.css";

/** 참관 모드 강좌 선택 상자의 항목 하나. */
export interface AudienceCourseOption {
  course: CourseResponse;
  badgeLabel: string;
}

/** {@link AudienceLotteryView}의 속성. */
export interface AudienceLotteryViewProps {
  termId: number;
  termName: string;
  course: CourseResponse;
  remainingCourses: readonly AudienceCourseOption[];
  doneCourses: readonly AudienceCourseOption[];
  prevCourse: CourseResponse | null;
  nextCourse: CourseResponse | null;
  /** 아직 선발 마감하지 않은 남은 강좌 수. */
  remainingCount: number;
  onSelectCourse: (id: number) => void;
  onExit: () => void;
  onClosed: () => void;
}

function formatDrawTimestamp(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/**
 * 프로젝터·큰 화면으로 신청자들과 함께 보는 전체 화면 공개 추첨 모드.
 *
 * 신청자 칸의 `우선` 배지를 숨기고, 추첨 완료 시 당첨자·대기자 칸을 선명하게 강조한다.
 * 선발 마감 전까지는 `다시 추첨`으로 몇 번이든 다시 섞을 수 있다(BR-L4, BR-L5).
 */
export function AudienceLotteryView({
  termId,
  termName,
  course,
  remainingCourses,
  doneCourses,
  prevCourse,
  nextCourse,
  remainingCount,
  onSelectCourse,
  onExit,
  onClosed,
}: AudienceLotteryViewProps) {
  const title = courseName(course);
  const {
    lottery,
    shown,
    shuffling,
    switching,
    asking,
    setAsking,
    lastDrawnAt,
    draw,
    close,
    start,
  } = useLotteryBoard(termId, course.id, title);
  const cancelAskRef = useRef<HTMLButtonElement>(null);
  const mutating = draw.isPending || close.isPending;
  const actionDisabled = mutating || switching;
  const data = lottery.data;

  const guaranteedCount = data ? guaranteedOf(data.entrants).length : 0;
  const result = data ? resultColumns(data, shown) : null;
  const buttons = data ? lotteryButtons(data) : "none";
  const waitExpected = data
    ? Math.max(0, data.entrants.length - data.capacity)
    : 0;
  const isResultHighlighted =
    data !== undefined &&
    !shuffling &&
    (data.stage === "drawn" || data.stage === "closed");

  const stageLabel = !data
    ? "불러오는 중"
    : shuffling
      ? "섞는 중"
      : data.stage === "closed"
        ? "선발 마감"
        : data.stage === "drawn"
          ? "추첨 완료"
          : "추첨 전";

  const stagePillClass = !data
    ? styles.stageBefore
    : shuffling
      ? styles.stageShuffling
      : data.stage === "drawn" || data.stage === "closed"
        ? styles.stageDone
        : styles.stageBefore;

  const winnerCountText =
    data && result
      ? data.stage === "not_drawn" && !shuffling && result.selected.length === 0
        ? `0 / ${data.capacity}명`
        : `${result.selected.length}명`
      : `0 / ${course.capacity}명`;

  const bottomMessage = !data
    ? "추첨 화면을 불러오는 중입니다…"
    : shuffling
      ? "신청자들이 당첨자·대기자 칸을 실시간으로 오가며 섞이고 있습니다. '멈춤'을 누르면 결과가 정해집니다."
      : data.stage === "closed"
        ? nextCourse && remainingCount > 0
          ? "선발이 마감되었습니다. '다음 강좌'를 눌러 남은 강좌 추첨을 이어가세요."
          : remainingCount === 0
            ? "선발이 마감되었습니다. 모든 강좌의 추첨과 마감이 끝났습니다."
            : "선발이 마감되었습니다."
        : data.stage === "drawn"
          ? lastDrawnAt
            ? `추첨 시각: ${formatDrawTimestamp(lastDrawnAt)} · 결과 자동 저장됨 · 마감 전 다시 추첨 가능`
            : "추첨 완료 · 결과 자동 저장됨 · 마감 전 다시 추첨 가능"
          : "공개 참관 모드 · '추첨 시작'을 누르면 신청자 목록이 화면에서 섞입니다.";

  return (
    <div className={styles.overlay} role="region" aria-label="공개 참관 추첨">
      <div className={styles.inner}>
        <header className={styles.topBar}>
          <div className={styles.topLeft}>
            <span className={styles.kicker}>배움마루 공개 추첨</span>
            <h2 className={styles.title}>{title}</h2>
            <span className={[styles.stagePill, stagePillClass].join(" ")}>
              {stageLabel}
            </span>
          </div>
          <div className={styles.topRight}>
            <span className={styles.termMeta}>
              {data
                ? `${termName} · ${data.entrants.length} / ${data.capacity}명`
                : `${termName} · 정원 ${course.capacity}명`}
            </span>
            <div className={styles.coursePicker}>
              <select
                aria-label="강좌"
                className={styles.courseSelect}
                value={course.id}
                disabled={shuffling || mutating}
                onChange={(event) => onSelectCourse(Number(event.target.value))}
              >
                {remainingCourses.length > 0 && (
                  <optgroup label={`마감 전 (${remainingCourses.length})`}>
                    {remainingCourses.map(({ course: option, badgeLabel }) => (
                      <option key={option.id} value={option.id}>
                        {`${courseName(option)} · ${badgeLabel}`}
                      </option>
                    ))}
                  </optgroup>
                )}
                {doneCourses.length > 0 && (
                  <optgroup label={`선발 마감 (${doneCourses.length})`}>
                    {doneCourses.map(({ course: option, badgeLabel }) => (
                      <option key={option.id} value={option.id}>
                        {`${courseName(option)} · ${badgeLabel}`}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
            <button
              type="button"
              className={styles.exitButton}
              disabled={mutating}
              onClick={onExit}
            >
              편집 화면으로 돌아가기
            </button>
          </div>
        </header>

        {lottery.isError && !data ? (
          <NoticeBanner
            tone="error"
            message={lottery.error.message}
            actionLabel="다시 해 보기"
            onAction={() => void lottery.refetch()}
          />
        ) : !data || !result ? (
          <NoticeBanner message="추첨 화면을 불러오는 중입니다…" />
        ) : (
          <>
            {buttons === "overCapacity" && (
              <NoticeBanner
                tone="error"
                message={`우선 배정 신청 ${guaranteedCount}명이 정원 ${data.capacity}명보다 많아 추첨할 수 없습니다.`}
              />
            )}

            <div className={styles.columns}>
              <EntrantColumn
                title="신청자"
                variant="applicants"
                entrants={data.entrants}
                showPriorityBadge={false}
                fillHeight
                large
                emptyText="신청자가 없습니다."
              />
              <EntrantColumn
                title="당첨자"
                variant="winners"
                entrants={result.selected}
                countText={winnerCountText}
                shuffling={shuffling}
                showPriorityBadge
                emphasized={isResultHighlighted}
                fillHeight
                large
                emptyTitle="아직 추첨 전입니다."
                emptyText={
                  guaranteedCount > 0
                    ? `'추첨 시작'을 누르면 신청자 목록이 섞이고, '멈춤'을 누르는 순간 우선 ${guaranteedCount}명 포함 ${data.capacity}명이 이곳에 채워집니다.`
                    : `'추첨 시작'을 누르면 신청자 목록이 섞이고, '멈춤'을 누르는 순간 ${data.capacity}명이 이곳에 채워집니다.`
                }
              />
              <EntrantColumn
                title="대기자"
                variant="waitlisted"
                entrants={result.waitlisted}
                shuffling={shuffling}
                emphasized={isResultHighlighted}
                fillHeight
                large
                emptyTitle="추첨 대기 중"
                emptyText={
                  waitExpected > 0
                    ? `당첨되지 않은 나머지 ${waitExpected}명이 순서대로 대기 순번을 받습니다.`
                    : "대기자가 없습니다."
                }
              />
            </div>
          </>
        )}

        <footer className={styles.bottomBar}>
          <p className={styles.bottomText}>{bottomMessage}</p>
          <div className={styles.bottomActions}>
            <Button
              type="button"
              variant="secondary"
              disabled={!prevCourse || shuffling || mutating}
              onClick={() => {
                if (prevCourse) {
                  onSelectCourse(prevCourse.id);
                }
              }}
            >
              {"< 이전 강좌"}
            </Button>

            {data &&
              (shuffling ? (
                <Button
                  key="stop"
                  type="button"
                  variant="dangerSolid"
                  busy={draw.isPending}
                  busyLabel="뽑는 중…"
                  disabled={switching}
                  onClick={() => draw.mutate(course.id)}
                >
                  멈춤
                </Button>
              ) : buttons === "start" ? (
                <Button
                  key="start"
                  type="button"
                  variant="primary"
                  busy={draw.isPending}
                  busyLabel="뽑는 중…"
                  disabled={actionDisabled}
                  onClick={() => start(data)}
                >
                  추첨 시작
                </Button>
              ) : buttons === "selectAll" ? (
                <Button
                  key="select-all"
                  type="button"
                  variant="primary"
                  busy={draw.isPending}
                  busyLabel="처리하는 중…"
                  disabled={actionDisabled}
                  onClick={() => start(data)}
                >
                  전원 당첨
                </Button>
              ) : buttons === "redraw" ? (
                <Button
                  key="redraw"
                  type="button"
                  variant="secondary"
                  busy={draw.isPending}
                  busyLabel="처리하는 중…"
                  disabled={actionDisabled}
                  onClick={() => setAsking("redraw")}
                >
                  다시 추첨
                </Button>
              ) : null)}

            {data && data.canDraw && data.stage !== "closed" && (
              <Button
                type="button"
                variant={
                  data.stage === "drawn" && !shuffling ? "primary" : "secondary"
                }
                disabled={data.stage !== "drawn" || shuffling || actionDisabled}
                onClick={() => setAsking("close")}
              >
                선발 마감
              </Button>
            )}

            <Button
              type="button"
              variant={
                data?.stage === "closed" && nextCourse ? "primary" : "secondary"
              }
              disabled={!nextCourse || shuffling || mutating}
              onClick={() => {
                if (nextCourse) {
                  onSelectCourse(nextCourse.id);
                }
              }}
            >
              {nextCourse
                ? `다음 강좌: ${courseName(nextCourse)} >`
                : "다음 강좌 >"}
            </Button>
          </div>
        </footer>
      </div>

      <ModalDialog
        open={asking === "redraw"}
        size="sm"
        title={`${title}을(를) 다시 추첨할까요?`}
        busy={draw.isPending}
        initialFocusRef={cancelAskRef}
        onClose={() => setAsking(null)}
        footer={
          <>
            <Button
              ref={cancelAskRef}
              variant="secondary"
              disabled={draw.isPending}
              onClick={() => setAsking(null)}
            >
              취소
            </Button>
            <Button
              variant="dangerSolid"
              busy={draw.isPending}
              busyLabel="처리하는 중…"
              onClick={() => {
                setAsking(null);
                if (data) {
                  start(data);
                }
              }}
            >
              다시 추첨
            </Button>
          </>
        }
      >
        <NoticeBanner
          tone="error"
          message="지금 결과는 취소됨으로 기록에 남고, 신청자 모두를 처음부터 다시 뽑습니다."
        />
      </ModalDialog>

      <ModalDialog
        open={asking === "close"}
        size="sm"
        title={`${title}의 선발을 마감할까요?`}
        busy={close.isPending}
        initialFocusRef={cancelAskRef}
        onClose={() => setAsking(null)}
        footer={
          <>
            <Button
              ref={cancelAskRef}
              variant="secondary"
              disabled={close.isPending}
              onClick={() => setAsking(null)}
            >
              취소
            </Button>
            <Button
              variant="dangerSolid"
              busy={close.isPending}
              busyLabel="마감하는 중…"
              onClick={() =>
                close.mutate(course.id, {
                  onSuccess: () => onClosed(),
                })
              }
            >
              선발 마감
            </Button>
          </>
        }
      >
        <NoticeBanner
          tone="error"
          message="마감하면 다시 추첨할 수 없습니다."
        />
      </ModalDialog>
    </div>
  );
}
