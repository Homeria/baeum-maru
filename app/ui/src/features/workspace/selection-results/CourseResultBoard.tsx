import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ResultMemberResponse } from "../../../api/generated/ResultMemberResponse";
import {
  NO_FORM_ERRORS,
  formErrorsFrom,
  type FormErrors,
} from "../../../components/form/formErrors";
import { Card } from "../../../components/surface/Card";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { Checkbox } from "../../../components/ui/Checkbox";
import { SearchInput } from "../../../components/ui/SearchInput";
import { StatusPill } from "../../../components/ui/StatusPill";
import { formatPhoneNumber } from "../members/formatPhoneNumber";
import {
  confirmApplication,
  correctConfirmation,
  correctWithdrawal,
  getCourseResult,
  recordContact,
  withdraw,
} from "./api";
import {
  ChangeDialog,
  type ChangeChoice,
  type ChangeRequest,
} from "./ChangeDialog";
import {
  CONTACT_LABELS,
  WITHDRAWN_FROM_LABELS,
  confirmationProgressLabel,
  confirmedCount,
  filterSelected,
  matchesQuery,
  memberLabel,
  openSeatsLabel,
  restoreLabel,
} from "./resultsData";
import styles from "./SelectionResultsPage.module.css";

/** {@link CourseResultBoard}의 속성. */
export interface CourseResultBoardProps {
  courseId: number;
  /** 화면 위에 보여 줄 강좌 이름. 예: 서예 초급 1반 */
  courseName: string;
  /** 이 학기의 확정 받기 설정(BR-C1). 켜져 있을 때만 확정 관련 표시와 버튼을 보여 준다. */
  confirmationRequired: boolean;
}

/**
 * 마감한 강좌 하나의 선발 결과 보드. 당첨자(파란 머리줄), 대기자(가장 넓음), 포기 세 칸이다.
 *
 * 대기자 칸은 대기 순번 순서이고, 빈자리가 있으면 연락할 차례인 대기자를 노란 바탕과
 * "연락할 차례" 꼬리표로 강조한다(BR-W1). 연락처는 연락할 수 있는 역할에게만 온다(BR-W2).
 * 확정 받기가 켜진 학기에서는 당첨자마다 확정·미확정 표시와 바로 확정 버튼을 보여 준다(BR-C2).
 */
export function CourseResultBoard({
  courseId,
  courseName,
  confirmationRequired,
}: CourseResultBoardProps) {
  const result = useQuery({
    queryKey: ["selection-result", courseId],
    queryFn: () => getCourseResult(courseId),
  });
  const [query, setQuery] = useState("");
  const [unconfirmedOnly, setUnconfirmedOnly] = useState(false);
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState<ChangeRequest | null>(null);
  const [errors, setErrors] = useState<FormErrors<"reason">>(NO_FORM_ERRORS);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const open = (request: ChangeRequest) => {
    setActionError(null);
    setErrors(NO_FORM_ERRORS);
    setAsking(request);
  };
  const close = () => {
    setErrors(NO_FORM_ERRORS);
    setAsking(null);
  };

  const invalidateAfterChange = () => {
    // 다른 직원이 먼저 바꿨을 수도 있어 실패해도 새로 받는다
    void queryClient.invalidateQueries({
      queryKey: ["selection-result", courseId],
    });
    void queryClient.invalidateQueries({ queryKey: ["closed-courses"] });
    // 신청 탭의 신청 상태와 인원, 추첨 탭의 결과가 바뀐다
    void queryClient.invalidateQueries({ queryKey: ["applications"] });
    void queryClient.invalidateQueries({ queryKey: ["applicationCounts"] });
    void queryClient.invalidateQueries({ queryKey: ["lottery", courseId] });
  };

  const change = useMutation({
    mutationFn: ({ member, choice }: Change) =>
      send(member.applicationId, choice),
    onSuccess: (_, { member, choice }) => {
      setActionError(null);
      setNotice(`${member.memberName}${DONE[doneKey(choice)]}`);
      close();
    },
    onError: (failure) => {
      setErrors(formErrorsFrom(failure, ["reason"] as const));
    },
    onSettled: invalidateAfterChange,
  });

  const confirm = useMutation({
    mutationFn: (member: ResultMemberResponse) =>
      confirmApplication(member.applicationId),
    onSuccess: (_, member) => {
      setActionError(null);
      setNotice(`${member.memberName} 님을 확정했습니다.`);
    },
    onError: (failure) => {
      setActionError(
        failure instanceof Error
          ? failure.message
          : "확정하지 못했습니다. 다시 해 주세요.",
      );
    },
    onSettled: invalidateAfterChange,
  });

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
  const visibleSelected = filterSelected(data.selected, filterUnconfirmed);
  const confirmedTotal = confirmedCount(data.selected);
  const allConfirmed =
    data.selected.length > 0 && confirmedTotal === data.selected.length;

  return (
    <section className={styles.board} aria-label={`${courseName} 선발 결과`}>
      <Card>
        <div className={styles.boardHeader}>
          <div className={styles.boardTitleGroup}>
            <h2 className={styles.courseTitle}>{courseName}</h2>
            <span className={styles.meta}>정원 {data.capacity}명</span>
            <StatusPill tone={data.openSeats > 0 ? "primary" : "neutral"}>
              {openSeatsLabel(data.openSeats)}
            </StatusPill>
            {confirmationRequired && (
              <StatusPill tone={allConfirmed ? "ok" : "neutral"}>
                {confirmationProgressLabel(data.selected)}
              </StatusPill>
            )}
          </div>
          <SearchInput
            label="회원 찾기"
            hideLabel
            placeholder="이름이나 회원번호로 찾기"
            value={query}
            onChange={setQuery}
            className={styles.searchInput}
          />
        </div>
      </Card>

      {actionError && <NoticeBanner tone="error" message={actionError} />}
      {notice && <NoticeBanner message={notice} />}

      <div className={styles.columns}>
        <Column
          title="당첨자"
          count={data.selected.length}
          visibleCount={visibleSelected.length}
          highlightHeader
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
            const confirmingThis =
              confirm.isPending &&
              confirm.variables?.applicationId === entry.member.applicationId;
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
                <div className={styles.entryMain}>
                  <span className={styles.name}>
                    {memberLabel(entry.member)}
                  </span>
                  {entry.confirmed ? (
                    <StatusPill tone="ok">확정</StatusPill>
                  ) : confirmationRequired ? (
                    <StatusPill tone="neutral">미확정</StatusPill>
                  ) : null}
                  {entry.guaranteed && (
                    <StatusPill tone="primary">우선</StatusPill>
                  )}
                  {entry.waitlistNumber !== null && (
                    <StatusPill tone="ok">
                      대기 {entry.waitlistNumber}번에서 승격
                    </StatusPill>
                  )}
                </div>
                {entry.confirmed ? (
                  data.canCorrect && (
                    <div className={styles.entryActionsEnd}>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={confirm.isPending}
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
                    {confirmationRequired && (
                      <Button
                        size="sm"
                        variant="primary"
                        busy={confirmingThis}
                        busyLabel="확정하는 중…"
                        disabled={confirm.isPending}
                        onClick={() => {
                          setNotice(null);
                          setActionError(null);
                          confirm.mutate(entry.member);
                        }}
                      >
                        확정
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={confirm.isPending}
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
                  </div>
                ) : null}
              </li>
            );
          })}
        </Column>

        <Column
          title="대기자"
          count={data.waitlisted.length}
          emptyText="대기자가 없습니다."
        >
          {data.waitlisted.map((entry) => (
            <li
              key={entry.member.applicationId}
              className={[
                styles.entry,
                entry.contactTurn ? styles.turn : "",
                matchClass(matchesQuery(entry.member, query)),
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <div className={styles.entryMain}>
                <span className={styles.waitNumber}>
                  {entry.waitlistNumber}번
                </span>
                <span className={styles.name}>{memberLabel(entry.member)}</span>
                {entry.phoneNumber !== null && (
                  <span className={styles.phone}>
                    {formatPhoneNumber(entry.phoneNumber)}
                  </span>
                )}
                {entry.contactTurn && (
                  <StatusPill tone="turn">연락할 차례</StatusPill>
                )}
                {entry.lastContact !== null && (
                  <StatusPill tone="neutral">
                    {CONTACT_LABELS[entry.lastContact]}
                  </StatusPill>
                )}
              </div>
              {data.canRecord && (
                <div className={styles.entryActionsEnd}>
                  <Button
                    size="sm"
                    variant={entry.contactTurn ? "primary" : "secondary"}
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
                </div>
              )}
            </li>
          ))}
        </Column>

        <Column
          title="포기"
          count={data.withdrawn.length}
          emptyText="포기한 회원이 없습니다."
        >
          {data.withdrawn.map((entry) => (
            <li
              key={entry.member.applicationId}
              className={[
                styles.entry,
                matchClass(matchesQuery(entry.member, query)),
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <div className={styles.entryMain}>
                <span className={styles.name}>{memberLabel(entry.member)}</span>
                <span className={styles.small}>
                  {WITHDRAWN_FROM_LABELS[entry.withdrawnFrom]}
                  {entry.waitlistNumber !== null &&
                    ` (대기 ${entry.waitlistNumber}번)`}
                </span>
              </div>
              {data.canCorrect && (
                <div className={styles.entryActionsEnd}>
                  <Button
                    size="sm"
                    variant="secondary"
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
                </div>
              )}
            </li>
          ))}
        </Column>
      </div>

      {asking && (
        <ChangeDialog
          request={asking}
          openSeats={data.openSeats}
          busy={change.isPending}
          reasonError={errors.fields.reason ?? null}
          formError={errors.form}
          onChoose={(choice) => {
            setNotice(null);
            change.mutate({ member: asking.member, choice });
          }}
          onCancel={close}
        />
      )}
    </section>
  );
}

/** 보낼 바뀜 하나. 알림에 이름을 쓰려고 회원을 함께 둔다. */
interface Change {
  member: ResultMemberResponse;
  choice: ChangeChoice;
}

/** 창에서 고른 것을 호스트에 보낸다. */
function send(applicationId: number, choice: ChangeChoice): Promise<void> {
  switch (choice.kind) {
    case "withdraw":
      return withdraw(applicationId, choice.reason);
    case "contact":
      return recordContact(applicationId, choice.result);
    case "correct":
      return correctWithdrawal(applicationId, choice.reason);
    case "correctConfirmation":
      return correctConfirmation(applicationId, choice.reason);
  }
}

type DoneKey =
  | "withdraw"
  | "accepted"
  | "declined"
  | "unreachable"
  | "correct"
  | "correctConfirmation";

function doneKey(choice: ChangeChoice): DoneKey {
  return choice.kind === "contact" ? choice.result : choice.kind;
}

/** 저장한 뒤 알림. 이름 뒤에 붙인다. */
const DONE: Record<DoneKey, string> = {
  withdraw: " 님을 포기로 바꿨습니다.",
  accepted: " 님이 수락해 당첨으로 바꿨습니다.",
  declined: " 님이 거절해 포기로 바꿨습니다.",
  unreachable: " 님은 연락 안 됨으로 남겼습니다. 대기 그대로입니다.",
  correct: " 님의 포기를 바로잡았습니다.",
  correctConfirmation: " 님의 확정을 바로잡았습니다.",
};

/** {@link Column}의 속성. */
interface ColumnProps {
  title: string;
  count: number;
  /** 필터 적용 뒤 실제 보이는 인원. 없으면 `count`와 같다. */
  visibleCount?: number;
  highlightHeader?: boolean;
  /** 머리줄 바로 아래에 둘 보조 도구(예: 미확정만 보기). */
  toolbar?: ReactNode;
  emptyText: string;
  children: ReactNode;
}

/** 세 칸 가운데 하나. 제목과 인원을 보여 준다. */
function Column({
  title,
  count,
  visibleCount = count,
  highlightHeader = false,
  toolbar,
  emptyText,
  children,
}: ColumnProps) {
  return (
    <section className={styles.column} aria-label={title}>
      <div
        className={[
          styles.columnHeader,
          highlightHeader ? styles.columnWinnerHeader : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <h3 className={styles.columnTitle}>{title}</h3>
        <span className={styles.columnCount}>{count}명</span>
      </div>
      {toolbar}
      {visibleCount === 0 ? (
        <p className={styles.emptyColumn}>{emptyText}</p>
      ) : (
        <ul className={styles.list}>{children}</ul>
      )}
    </section>
  );
}
