import { useState, type ReactNode } from "react";
import { Card } from "../../../components/surface/Card";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { Checkbox } from "../../../components/ui/Checkbox";
import { SearchInput } from "../../../components/ui/SearchInput";
import { StatusPill } from "../../../components/ui/StatusPill";
import { formatRelativeDateTime } from "../../../lib/dates";
import { formatPhoneNumber } from "../../../lib/phone";
import { ChangeDialog } from "./ChangeDialog";
import {
  CONTACT_LABELS,
  WITHDRAWN_FROM_LABELS,
  confirmationProgressLabel,
  filterSelected,
  formatWithdrawnAt,
  matchesQuery,
  memberLabel,
  orderSelected,
  restoreLabel,
} from "./resultsData";
import styles from "./SelectionResultsPage.module.css";
import { useCourseResultActions } from "./useCourseResultActions";

/** {@link CourseResultBoard}의 속성. */
export interface CourseResultBoardProps {
  courseId: number;
  /** 화면 위에 보여 줄 강좌 이름. 예: 서예 초급 1반 */
  courseName: string;
  /** 강좌 이름 아래에 보여 줄 수업 시간·강의실 요약. */
  courseSubtitle: string;
  /** 이 학기의 확정 받기 설정(BR-C1). 켜져 있을 때만 확정 관련 표시와 버튼을 보여 준다. */
  confirmationRequired: boolean;
}

/**
 * 마감한 강좌 하나의 선발 결과 보드. 기본은 당첨자·대기자 2열이고,
 * 머리줄의 포기 토글 버튼을 누르면 포기 열이 오른쪽에 펼쳐진다.
 *
 * 대기자 열은 대기 순번 순서이고, 빈자리가 있으면 연락할 차례인 대기자를 노란 강조 카드로
 * 크게 띄워 전화하며 바로 승격·연락 안 됨·포기를 처리할 수 있게 한다(BR-W1~W5).
 */
export function CourseResultBoard({
  courseId,
  courseName,
  courseSubtitle,
  confirmationRequired,
}: CourseResultBoardProps) {
  const [query, setQuery] = useState("");
  const [unconfirmedOnly, setUnconfirmedOnly] = useState(false);
  const [showWithdrawn, setShowWithdrawn] = useState(false);
  const {
    result,
    asking,
    errors,
    notice,
    actionError,
    open,
    close,
    choose,
    confirmMember,
    recordDirectContact,
    changing,
    confirmingId,
    contactingId,
    contactingResult,
    busyAny,
  } = useCourseResultActions(courseId);

  if (result.isPending) {
    return <NoticeBanner message="결과를 불러오는 중입니다…" />;
  }
  if (result.isError) {
    return (
      <NoticeBanner
        tone="error"
        message={result.error.message}
        actionLabel="다시 해 보기"
        onAction={() => void result.refetch()}
      />
    );
  }

  const data = result.data;
  const matchClass = (matched: boolean) => (matched ? styles.match : "");
  const filterUnconfirmed = confirmationRequired && unconfirmedOnly;
  const visibleSelected = orderSelected(
    filterSelected(data.selected, filterUnconfirmed),
  );

  return (
    <section className={styles.board} aria-label={`${courseName} 선발 결과`}>
      <Card>
        <div className={styles.boardHeader}>
          <div className={styles.boardTitleGroup}>
            <h2 className={styles.courseTitle}>{courseName}</h2>
            <p className={styles.courseSubtitle}>{courseSubtitle}</p>
          </div>
          <div className={styles.boardHeaderTools}>
            <SearchInput
              label="회원 찾기"
              hideLabel
              placeholder="이름이나 회원번호로 찾기"
              value={query}
              onChange={setQuery}
              className={styles.searchInput}
            />
            <Button
              size="sm"
              variant={showWithdrawn ? "primary" : "secondary"}
              aria-expanded={showWithdrawn}
              onClick={() => setShowWithdrawn((prev) => !prev)}
            >
              {showWithdrawn
                ? `포기 ${data.withdrawn.length}명 접기 <`
                : `포기 ${data.withdrawn.length}명 보기 >`}
            </Button>
          </div>
        </div>
      </Card>

      {actionError && <NoticeBanner tone="error" message={actionError} />}
      {notice && <NoticeBanner message={notice} />}

      <div
        className={[
          styles.columns,
          showWithdrawn ? styles.columnsWithWithdrawn : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <Column
          ariaLabel="당첨자"
          title={`당첨자 ${data.selected.length} / ${data.capacity}명`}
          meta={
            confirmationRequired
              ? confirmationProgressLabel(data.selected)
              : undefined
          }
          tone="winner"
          visibleCount={visibleSelected.length}
          toolbar={
            confirmationRequired ? (
              <div className={styles.columnToolbar}>
                <Checkbox
                  label="미확정만 보기"
                  checked={unconfirmedOnly}
                  onChange={(event) => setUnconfirmedOnly(event.target.checked)}
                />
              </div>
            ) : undefined
          }
          emptyText={
            filterUnconfirmed && data.selected.length > 0
              ? "미확정 당첨자가 없습니다."
              : "당첨자가 없습니다."
          }
        >
          {visibleSelected.map((entry) => {
            const confirmingThis = confirmingId === entry.member.applicationId;
            return (
              <li
                key={entry.member.applicationId}
                className={[
                  styles.entry,
                  entry.confirmed && entry.guaranteed
                    ? styles.priorityConfirmed
                    : "",
                  matchClass(matchesQuery(entry.member, query)),
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <div className={styles.entryTopRow}>
                  <div className={styles.entryMain}>
                    <span className={styles.name}>
                      {memberLabel(entry.member)}
                    </span>
                    {entry.guaranteed && (
                      <StatusPill tone="turn">우선</StatusPill>
                    )}
                    {entry.waitlistNumber !== null && (
                      <StatusPill tone="ok">
                        대기 {entry.waitlistNumber}번에서 승격
                      </StatusPill>
                    )}
                  </div>
                  {entry.confirmed ? (
                    <StatusPill tone="ok">확정됨</StatusPill>
                  ) : confirmationRequired ? (
                    <StatusPill tone="neutral">미확정</StatusPill>
                  ) : null}
                </div>

                {!entry.confirmed && entry.phoneNumber !== null && (
                  <span className={styles.phone}>
                    {formatPhoneNumber(entry.phoneNumber)}
                  </span>
                )}

                {entry.confirmed ? (
                  data.canCorrect && (
                    <div className={styles.entryActionsEnd}>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busyAny}
                        onClick={() =>
                          open({
                            kind: "correctConfirmation",
                            member: entry.member,
                          })
                        }
                      >
                        확정 바로잡기
                      </Button>
                    </div>
                  )
                ) : data.canRecord ? (
                  <div className={styles.entryActionsEnd}>
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={busyAny}
                      onClick={() =>
                        open({
                          kind: "withdraw",
                          member: entry.member,
                          from: "당첨",
                        })
                      }
                    >
                      포기
                    </Button>
                    {confirmationRequired && (
                      <Button
                        size="sm"
                        variant="primary"
                        busy={confirmingThis}
                        busyLabel="확정하는 중…"
                        disabled={busyAny}
                        onClick={() => confirmMember(entry.member)}
                      >
                        확정
                      </Button>
                    )}
                  </div>
                ) : null}
              </li>
            );
          })}
        </Column>

        <Column
          ariaLabel="대기자"
          title={`대기자 ${data.waitlisted.length}명`}
          meta={
            data.openSeats > 0
              ? `빈자리 ${data.openSeats} · 연락 차례`
              : "빈자리 없음"
          }
          tone="waitlist"
          visibleCount={data.waitlisted.length}
          emptyText="대기자가 없습니다."
        >
          {data.waitlisted.map((entry) => {
            const contactingThis = contactingId === entry.member.applicationId;
            const contactStatusText =
              entry.unreachableCount > 0
                ? `연락 안 됨 ${entry.unreachableCount}회`
                : entry.lastContact !== null
                  ? CONTACT_LABELS[entry.lastContact]
                  : null;
            const contactTimeText =
              entry.lastContactAt !== null
                ? formatRelativeDateTime(entry.lastContactAt)
                : null;

            if (entry.contactTurn) {
              return (
                <li
                  key={entry.member.applicationId}
                  className={[
                    styles.entry,
                    styles.turnCard,
                    matchClass(matchesQuery(entry.member, query)),
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <div className={styles.turnMetaRow}>
                    <StatusPill tone="turn">
                      연락할 차례 · 대기 {entry.waitlistNumber}번
                    </StatusPill>
                    {contactStatusText && (
                      <span className={styles.contactStats}>
                        {contactStatusText}
                        {contactTimeText ? ` · ${contactTimeText}` : ""}
                      </span>
                    )}
                  </div>

                  <span className={styles.turnName}>
                    {memberLabel(entry.member)}
                  </span>

                  {entry.phoneNumber !== null && (
                    <span className={styles.turnPhone}>
                      {formatPhoneNumber(entry.phoneNumber)}
                    </span>
                  )}

                  {data.canRecord && (
                    <div className={styles.turnActions}>
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={busyAny}
                        onClick={() =>
                          open({
                            kind: "decline",
                            member: entry.member,
                            phoneNumber: entry.phoneNumber,
                            waitlistNumber: entry.waitlistNumber,
                          })
                        }
                      >
                        포기
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        busy={
                          contactingThis && contactingResult === "unreachable"
                        }
                        busyLabel="기록하는 중…"
                        disabled={busyAny}
                        onClick={() =>
                          recordDirectContact(entry.member, "unreachable")
                        }
                      >
                        연락 안 됨
                      </Button>
                      <Button
                        size="sm"
                        className={styles.promoteButton}
                        busy={contactingThis && contactingResult === "accepted"}
                        busyLabel="승격하는 중…"
                        disabled={busyAny || data.openSeats === 0}
                        onClick={() =>
                          recordDirectContact(entry.member, "accepted")
                        }
                      >
                        승격
                      </Button>
                    </div>
                  )}
                </li>
              );
            }

            return (
              <li
                key={entry.member.applicationId}
                className={[
                  styles.entry,
                  matchClass(matchesQuery(entry.member, query)),
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <div className={styles.entryTopRow}>
                  <div className={styles.entryMain}>
                    <span
                      className={styles.waitBadge}
                      aria-label={`대기 ${entry.waitlistNumber}번`}
                    >
                      {entry.waitlistNumber}
                    </span>
                    <span className={styles.name}>
                      {memberLabel(entry.member)}
                    </span>
                  </div>
                  {contactStatusText && (
                    <StatusPill tone="neutral">{contactStatusText}</StatusPill>
                  )}
                </div>

                <div className={styles.waitRowFooter}>
                  <span className={styles.small}>
                    {entry.phoneNumber !== null
                      ? formatPhoneNumber(entry.phoneNumber)
                      : ""}
                    {entry.phoneNumber !== null && contactTimeText ? " · " : ""}
                    {contactTimeText ?? ""}
                  </span>
                  {data.canRecord && (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busyAny}
                      onClick={() =>
                        open({
                          kind: "contact",
                          member: entry.member,
                          phoneNumber: entry.phoneNumber,
                          waitlistNumber: entry.waitlistNumber,
                        })
                      }
                    >
                      연락·포기
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </Column>

        {showWithdrawn && (
          <Column
            ariaLabel="포기"
            title="포기"
            meta={`${data.withdrawn.length}명`}
            tone="withdrawn"
            visibleCount={data.withdrawn.length}
            emptyText="포기한 회원이 없습니다."
            footer={
              data.canCorrect && data.withdrawn.length > 0 ? (
                <p className={styles.withdrawnHelper}>
                  실수로 포기 처리했다면 바로잡기로 되돌립니다.
                </p>
              ) : undefined
            }
          >
            {data.withdrawn.map((entry) => {
              const timeText = formatWithdrawnAt(entry.withdrawnAt);
              const fromText =
                WITHDRAWN_FROM_LABELS[entry.withdrawnFrom] +
                (entry.waitlistNumber !== null
                  ? ` (대기 ${entry.waitlistNumber}번)`
                  : "");
              return (
                <li
                  key={entry.member.applicationId}
                  className={[
                    styles.entry,
                    matchClass(matchesQuery(entry.member, query)),
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <span className={styles.name}>
                    {memberLabel(entry.member)}
                  </span>
                  <span className={styles.withdrawnMeta}>
                    {[timeText, fromText].filter(Boolean).join(" · ")}
                  </span>
                  {data.canCorrect && (
                    <Button
                      size="sm"
                      variant="secondary"
                      className={styles.fullWidthButton}
                      disabled={busyAny}
                      onClick={() =>
                        open({
                          kind: "correct",
                          member: entry.member,
                          restoreTo: restoreLabel(entry),
                        })
                      }
                    >
                      바로잡기
                    </Button>
                  )}
                </li>
              );
            })}
          </Column>
        )}
      </div>

      {asking && (
        <ChangeDialog
          request={asking}
          openSeats={data.openSeats}
          busy={changing}
          reasonError={errors.fields.reason ?? null}
          formError={errors.form}
          onChoose={(choice) => choose(asking.member, choice)}
          onCancel={close}
        />
      )}
    </section>
  );
}

type ColumnTone = "winner" | "waitlist" | "withdrawn";

/** {@link Column}의 속성. */
interface ColumnProps {
  ariaLabel: string;
  title: string;
  meta?: string;
  tone: ColumnTone;
  visibleCount: number;
  /** 머리줄 바로 아래에 둘 보조 도구(예: 미확정만 보기). */
  toolbar?: ReactNode;
  footer?: ReactNode;
  emptyText: string;
  children: ReactNode;
}

const HEADER_TONE_CLASS: Record<ColumnTone, string> = {
  winner: styles.columnWinnerHeader,
  waitlist: styles.columnWaitlistHeader,
  withdrawn: styles.columnWithdrawnHeader,
};

/** 결과 보드의 열 하나. 제목, 보조 요약, 카드 목록을 보여 준다. */
function Column({
  ariaLabel,
  title,
  meta,
  tone,
  visibleCount,
  toolbar,
  footer,
  emptyText,
  children,
}: ColumnProps) {
  return (
    <section className={styles.column} aria-label={ariaLabel}>
      <div className={`${styles.columnHeader} ${HEADER_TONE_CLASS[tone]}`}>
        <h3 className={styles.columnTitle}>{title}</h3>
        {meta && <span className={styles.columnMeta}>{meta}</span>}
      </div>
      {toolbar}
      {visibleCount === 0 ? (
        <p className={styles.emptyColumn}>{emptyText}</p>
      ) : (
        <ul className={styles.list}>{children}</ul>
      )}
      {footer}
    </section>
  );
}
