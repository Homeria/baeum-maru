import { useRef } from "react";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import { ModalDialog } from "../../../components/overlay/ModalDialog";
import { Card } from "../../../components/surface/Card";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { StatusPill } from "../../../components/ui/StatusPill";
import { courseName, scheduleSummary } from "../courses";
import { EntrantColumn } from "./EntrantColumn";
import {
  drawPool,
  guaranteedOf,
  lotteryButtons,
  resultColumns,
} from "./selectionData";
import styles from "./SelectionPage.module.css";
import { useLotteryBoard } from "./useLotteryBoard";

/** {@link LotteryBoard}의 속성. */
export interface LotteryBoardProps {
  termId: number;
  course: CourseResponse;
  /** 현재 탭 목록에서의 순서(1부터). */
  position: number;
  /** 현재 탭 목록의 전체 강좌 수. */
  totalInTab: number;
  /** 다음 강좌. 있으면 헤더에 `다음 강좌: ... >` 버튼을 둔다. */
  nextCourse: CourseResponse | null;
  onSelectCourse: (id: number) => void;
  /** 섞는 중 여부가 바뀔 때 왼쪽 목록 잠금을 위해 알린다. */
  onShufflingChange?: (shuffling: boolean) => void;
  /** 선발 마감을 마쳤을 때 호출된다. */
  onClosed?: () => void;
}

/**
 * 강좌 하나의 추첨 보드. 신청자, 당첨자, 대기자 세 칸 카드로 구성한다.
 *
 * 추첨 시작을 누르면 우선 배정 외 신청자들이 당첨자·대기자 칸으로 빠르게 섞이고,
 * 멈춤을 누른 순간 호스트가 최종 순서를 확정한다(ADR 0016).
 */
export function LotteryBoard({
  termId,
  course,
  position,
  totalInTab,
  nextCourse,
  onSelectCourse,
  onShufflingChange,
  onClosed,
}: LotteryBoardProps) {
  const {
    lottery,
    shown,
    shuffling,
    switching,
    asking,
    setAsking,
    error,
    draw,
    close,
    start,
  } = useLotteryBoard(termId, course.id, onShufflingChange);
  const cancelAskRef = useRef<HTMLButtonElement>(null);
  const title = courseName(course);
  const busy = draw.isPending || close.isPending || switching;

  if (lottery.isPending) {
    return (
      <Card>
        <NoticeBanner message="추첨 화면을 불러오는 중입니다…" />
      </Card>
    );
  }
  if (lottery.isError) {
    return (
      <Card>
        <NoticeBanner
          tone="error"
          message={lottery.error.message}
          actionLabel="다시 해 보기"
          onAction={() => void lottery.refetch()}
        />
      </Card>
    );
  }

  const data = lottery.data;
  const guaranteedCount = guaranteedOf(data.entrants).length;
  const generalCount = drawPool(data.entrants).length;
  const result = resultColumns(data, shown);
  const buttons = lotteryButtons(data);
  const summary = scheduleSummary(course.schedules, false);
  const subtitleParts = [
    summary.times,
    summary.room,
    `우선 ${guaranteedCount}`,
    `일반 ${generalCount}`,
  ].filter(Boolean);

  const waitExpected = Math.max(0, data.entrants.length - data.capacity);
  const winnerCountText =
    data.stage === "not_drawn" && !shuffling && result.selected.length === 0
      ? `0 / ${data.capacity}명`
      : `${result.selected.length}명`;

  const isReadOnlyView = !data.canDraw;

  const footerMessage = isReadOnlyView
    ? null
    : data.stage === "closed"
      ? "선발이 마감되었습니다. 대기자 연락과 포기 처리는 선발 결과 화면에서 진행합니다."
      : shuffling
        ? "신청자들이 당첨자·대기자 칸을 실시간으로 오가며 섞이고 있습니다. '멈춤'을 누르면 결과가 정해집니다."
        : data.stage === "drawn"
          ? "결과가 저장되었습니다. 확인 후 '선발 마감'을 누르세요. 마감 전에는 '다시 추첨'할 수 있습니다."
          : buttons === "selectAll"
            ? "신청자가 정원 이하라 추첨 없이 전원 당첨으로 바로 처리됩니다."
            : "추첨 결과는 자동 저장되며 선발 결과 화면에서 연락할 수 있습니다.";

  const progressText =
    data.stage === "closed" && !isReadOnlyView
      ? "마감 완료"
      : position > 0
        ? `${totalInTab}개 중 ${position}번째`
        : "마감 완료";

  return (
    <Card padding="none" className={styles.boardCard}>
      <section className={styles.board} aria-label={`${title} 추첨`}>
        <div className={styles.boardHeader}>
          <div className={styles.boardHeading}>
            <h2 className={styles.courseTitle}>{title}</h2>
            <p className={styles.courseSubtitle}>{subtitleParts.join(" · ")}</p>
          </div>

          {!isReadOnlyView && (
            <div className={styles.boardActions}>
              {data.stage === "closed" ? (
                <>
                  <StatusPill tone="ok">선발 마감</StatusPill>
                  {nextCourse && (
                    <Button
                      type="button"
                      variant="primary"
                      onClick={() => onSelectCourse(nextCourse.id)}
                    >
                      {`다음 강좌: ${courseName(nextCourse)} >`}
                    </Button>
                  )}
                </>
              ) : buttons === "overCapacity" ? null : (
                <>
                  {shuffling ? (
                    <Button
                      key="stop"
                      type="button"
                      variant="dangerSolid"
                      busy={draw.isPending}
                      busyLabel="뽑는 중…"
                      disabled={switching}
                      onClick={() => draw.mutate()}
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
                      disabled={busy}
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
                      disabled={busy}
                      onClick={() => start(data)}
                    >
                      전원 당첨
                    </Button>
                  ) : buttons === "redraw" ? (
                    <Button
                      key="redraw"
                      type="button"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => setAsking("redraw")}
                    >
                      다시 추첨
                    </Button>
                  ) : null}

                  {buttons !== "none" && (
                    <Button
                      type="button"
                      variant={
                        data.stage === "drawn" && !shuffling
                          ? "primary"
                          : "secondary"
                      }
                      disabled={data.stage !== "drawn" || shuffling || busy}
                      onClick={() => setAsking("close")}
                    >
                      선발 마감
                    </Button>
                  )}

                  {nextCourse && (
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={shuffling || draw.isPending || close.isPending}
                      onClick={() => onSelectCourse(nextCourse.id)}
                    >
                      {`다음 강좌: ${courseName(nextCourse)} >`}
                    </Button>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {error && (
          <div className={styles.alertWrap}>
            <NoticeBanner tone="error" message={error} />
          </div>
        )}

        {buttons === "overCapacity" && (
          <div className={styles.alertWrap}>
            <NoticeBanner
              tone="error"
              message={`우선 배정 신청 ${guaranteedCount}명이 정원 ${data.capacity}명보다 많아 추첨할 수 없습니다. 신청 탭에서 우선 배정을 줄이거나 강좌 탭에서 정원을 늘려 주세요.`}
            />
          </div>
        )}

        {data.entrants.length === 0 && (
          <div className={styles.alertWrap}>
            <NoticeBanner message="추첨할 신청이 없습니다." />
          </div>
        )}

        <div className={styles.columns}>
          <EntrantColumn
            title="신청자"
            variant="applicants"
            entrants={data.entrants}
            showPriorityBadge={!isReadOnlyView}
            emptyText="신청자가 없습니다."
          />
          <EntrantColumn
            title="당첨자"
            variant="winners"
            entrants={result.selected}
            countText={winnerCountText}
            shuffling={shuffling}
            showPriorityBadge
            emptyTitle="아직 추첨 전입니다."
            emptyText={
              guaranteedCount > 0
                ? `'추첨 시작'을 누르면 신청자 목록이 섞이고, 멈추는 순간 우선 ${guaranteedCount}명 포함 ${data.capacity}명이 이곳에 채워집니다.`
                : `'추첨 시작'을 누르면 신청자 목록이 섞이고, 멈추는 순간 ${data.capacity}명이 이곳에 채워집니다.`
            }
          />
          <EntrantColumn
            title="대기자"
            variant="waitlisted"
            entrants={result.waitlisted}
            shuffling={shuffling}
            emptyTitle="추첨 대기 중"
            emptyText={
              waitExpected > 0
                ? `당첨되지 않은 나머지 ${waitExpected}명이 순서대로 대기 순번을 받습니다.`
                : "대기자가 없습니다."
            }
          />
        </div>

        <div className={styles.boardFooter}>
          {footerMessage ? (
            <>
              <p className={styles.footerText}>{footerMessage}</p>
              <span className={styles.footerProgress}>{progressText}</span>
            </>
          ) : (
            <span className={styles.footerProgress}>{progressText}</span>
          )}
        </div>
      </section>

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
                start(data);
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
                close.mutate(undefined, {
                  onSuccess: () => onClosed?.(),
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
    </Card>
  );
}
