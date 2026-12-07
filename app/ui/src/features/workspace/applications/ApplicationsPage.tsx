import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HostError } from "../../../api/client";
import type { AdditionalOutcomeResponse } from "../../../api/generated/AdditionalOutcomeResponse";
import type { ApplicationResponse } from "../../../api/generated/ApplicationResponse";
import type { MemberListItem } from "../../../api/generated/MemberListItem";
import type { RuleViolationResponse } from "../../../api/generated/RuleViolationResponse";
import { ModalDialog } from "../../../components/overlay/ModalDialog";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { useCan } from "../../gate/auth";
import { courseName } from "../courses";
import { TermBar } from "../terms";
import {
  deleteApplication,
  listApplications,
  setPriorityReasons,
  submitApplications,
} from "./api";
import {
  priorityRequests,
  submittedNotice,
  toggleId,
  togglePriority,
  type ChosenPriorities,
} from "./applicationsData";
import styles from "./ApplicationsPage.module.css";
import {
  clearSlotFrom,
  pickSlotCourse,
  prunePriorities,
} from "./courseSlotData";
import { CourseSlotList } from "./CourseSlotList";
import { DeleteApplicationDialog } from "./DeleteApplicationDialog";
import { MemberPicker } from "./MemberPicker";
import { RuleViolationDialog } from "./RuleViolationDialog";
import { useTermApplicationData } from "./useTermApplicationData";

interface PendingPriority {
  application: ApplicationResponse;
  reasonIds: number[];
}

/**
 * 신청 탭. 맨 위에서 학기를 고르고, 왼쪽 3열 표에서 회원을 찾아 고르면
 * 오른쪽 단계형 강좌 선택 카드에서 기존 신청 확인과 새 강좌 신청을 처리한다.
 *
 * 신청을 받을 수 없는 역할(BR-K3)에게는 기존 신청 조회만 보여 주고 선택·삭제·제출을 숨긴다.
 */
export function ApplicationsPage() {
  const queryClient = useQueryClient();
  const [selectedTermId, setSelectedTermId] = useState<number | null>(null);
  const [selectedMember, setSelectedMember] = useState<MemberListItem | null>(
    null,
  );
  const [chosen, setChosen] = useState<readonly number[]>([]);
  const [priorities, setPriorities] = useState<ChosenPriorities>(new Map());
  const [violations, setViolations] = useState<
    readonly RuleViolationResponse[] | null
  >(null);
  const [overrideReasonError, setOverrideReasonError] = useState<string | null>(
    null,
  );
  const [deleting, setDeleting] = useState<ApplicationResponse | null>(null);
  const [deleteReasonError, setDeleteReasonError] = useState<string | null>(
    null,
  );
  const [pendingPriority, setPendingPriority] =
    useState<PendingPriority | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cancelPriorityRef = useRef<HTMLButtonElement>(null);

  const canTake = useCan("takeApplications");
  const canOverride = useCan("overrideRules");
  const canAssign = useCan("assignPriority");

  const {
    terms,
    current,
    termId,
    courses,
    courseCounts,
    showBuilding,
    reasonItems,
    stages,
    additional,
    termEnded,
  } = useTermApplicationData(selectedTermId);

  const memberId = selectedMember?.id ?? null;
  const memberLabel = selectedMember
    ? `${selectedMember.name} (${selectedMember.memberNo})`
    : undefined;

  const applications = useQuery({
    queryKey: ["applications", termId, memberId],
    queryFn: () => listApplications(termId ?? 0, memberId ?? 0),
    enabled: termId !== null && memberId !== null,
  });

  const courseItems = courses.data?.items ?? [];
  const nameOf = (courseId: number) => {
    const course = courseItems.find((candidate) => candidate.id === courseId);
    return course ? courseName(course) : "지워진 강좌";
  };

  const clearChoices = () => {
    setChosen([]);
    setPriorities(new Map());
    setViolations(null);
    setOverrideReasonError(null);
  };

  const submit = useMutation({
    mutationFn: ({
      overrideReason,
    }: {
      overrideReason: string | null;
      previews: ReadonlyMap<number, AdditionalOutcomeResponse>;
    }) => {
      const priorityCourseIds = chosen.filter((id) => !additional.has(id));
      return submitApplications(termId ?? 0, {
        memberId: memberId ?? 0,
        courseIds: [...chosen],
        overrideReason,
        priorities: canAssign
          ? priorityRequests(priorityCourseIds, priorities)
          : [],
      });
    },
    onSuccess: (response, { previews }) => {
      setViolations(null);
      setOverrideReasonError(null);
      setError(null);
      setNotice(
        submittedNotice(response.items, previews, courseItems).join(" / "),
      );
      setChosen([]);
      setPriorities(new Map());
      void queryClient.invalidateQueries({
        queryKey: ["applications", termId, memberId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["course-statuses", termId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["applicationCounts", termId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["closed-courses", termId],
      });
    },
    onError: (failure) => {
      if (failure instanceof HostError && failure.code === "RULES_BROKEN") {
        setViolations(failure.violations);
        setOverrideReasonError(null);
      } else if (
        violations !== null &&
        failure instanceof HostError &&
        failure.fields.length > 0
      ) {
        setOverrideReasonError(failure.fields[0].message);
      } else {
        setViolations(null);
        setError(failure.message);
      }
    },
  });

  const remove = useMutation({
    mutationFn: ({ id, reason }: { id: number; reason: string | null }) =>
      deleteApplication(id, { reason }),
    onSuccess: () => {
      setNotice(`삭제했습니다: ${deleting ? nameOf(deleting.courseId) : ""}`);
      setDeleting(null);
      setDeleteReasonError(null);
      setError(null);
      void queryClient.invalidateQueries({
        queryKey: ["applications", termId, memberId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["course-statuses", termId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["applicationCounts", termId],
      });
    },
    onError: (failure) => {
      if (failure instanceof HostError && failure.fields.length > 0) {
        setDeleteReasonError(failure.fields[0].message);
        return;
      }
      setDeleting(null);
      setError(failure.message);
      void queryClient.invalidateQueries({
        queryKey: ["applications", termId, memberId],
      });
    },
  });

  const changePriority = useMutation({
    mutationFn: ({ application, reasonIds }: PendingPriority) =>
      setPriorityReasons(application.id, reasonIds),
    onSuccess: (result, { application }) => {
      const name = nameOf(application.courseId);
      setNotice(
        result.lotteryCancelled
          ? `${name}: 우선 배정을 바꿔 추첨이 취소되었습니다. 추첨 탭에서 다시 추첨해 주세요`
          : `${name}: 우선 배정을 바꿨습니다`,
      );
      setPendingPriority(null);
      setError(null);
      void queryClient.invalidateQueries({
        queryKey: ["applications", termId, memberId],
      });
      if (result.lotteryCancelled) {
        void queryClient.invalidateQueries({
          queryKey: ["course-statuses", termId],
        });
        void queryClient.invalidateQueries({
          queryKey: ["selections", termId],
        });
        void queryClient.invalidateQueries({
          queryKey: ["lottery", application.courseId],
        });
      }
    },
    onError: (failure) => {
      setPendingPriority(null);
      setError(failure.message);
      void queryClient.invalidateQueries({
        queryKey: ["applications", termId, memberId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["course-statuses", termId],
      });
      void queryClient.invalidateQueries({ queryKey: ["selections", termId] });
    },
  });

  if (terms.isPending) {
    return <NoticeBanner message="학기를 불러오는 중입니다…" />;
  }
  if (terms.isError) {
    return (
      <NoticeBanner
        tone="error"
        message="학기를 불러오지 못했습니다. 다시 시도해 주세요."
        actionLabel="다시 해 보기"
        onAction={() => void terms.refetch()}
      />
    );
  }
  if (!current) {
    return (
      <NoticeBanner message="아직 등록된 학기가 없습니다. 학기 탭에서 학기를 먼저 등록해 주세요." />
    );
  }

  const appliedItems = applications.data?.items ?? [];
  const totalSelected = appliedItems.length + chosen.length;
  const headerBadge = selectedMember
    ? current.maxApplications !== null
      ? `${selectedMember.name} · ${totalSelected} / 최대 ${current.maxApplications}개`
      : `${selectedMember.name} · ${totalSelected}개`
    : undefined;

  const emptyStateMessage =
    memberId === null
      ? "왼쪽에서 회원을 고르면 신청 강좌를 선택할 수 있습니다."
      : applications.isPending
        ? "신청 내역을 불러오는 중입니다…"
        : undefined;

  const handleToggleAppliedPriority = (
    application: ApplicationResponse,
    reasonId: number,
  ) => {
    setNotice(null);
    setError(null);
    const next: PendingPriority = {
      application,
      reasonIds: [...toggleId(application.priorityReasonIds, reasonId)],
    };
    if (stages.get(application.courseId) === "drawn") {
      setPendingPriority(next);
    } else {
      changePriority.mutate(next);
    }
  };

  const banner = (
    <>
      {error && <NoticeBanner tone="error" message={error} />}
      {!error && applications.isError && (
        <NoticeBanner
          tone="error"
          message={applications.error.message}
          actionLabel="다시 해 보기"
          onAction={() => void applications.refetch()}
        />
      )}
      {!error && notice && <NoticeBanner message={notice} />}
    </>
  );

  const footerLeft = selectedMember ? (
    canTake ? (
      <span>
        {selectedMember.name} · 강좌 {chosen.length}개 신청 (총 {totalSelected}
        {current.maxApplications !== null
          ? ` / ${current.maxApplications}개`
          : "개"}
        )
      </span>
    ) : (
      <span className={styles.muted}>
        {selectedMember.name} ({selectedMember.memberNo}) ·{" "}
        {appliedItems.length}건 신청됨
      </span>
    )
  ) : (
    <span className={styles.muted}>왼쪽에서 회원을 먼저 골라 주세요.</span>
  );

  return (
    <div className={styles.page}>
      <TermBar
        terms={terms.data.items}
        current={current}
        onSelect={(id) => {
          setSelectedTermId(id);
          clearChoices();
          setNotice(null);
          setError(null);
        }}
        notice={null}
        onNotice={() => undefined}
        canEdit={false}
        showActions={false}
        compactMeta
        summary="앞 칸 강좌를 바꾸면 뒤 칸은 다시 고릅니다"
      />

      <div className={styles.content}>
        <div className={styles.memberSide}>
          <MemberPicker
            selectedId={memberId}
            onSelect={(member) => {
              setSelectedMember(member);
              clearChoices();
              setNotice(null);
              setError(null);
            }}
          />
        </div>

        <div className={styles.courseSide}>
          {courses.isError ? (
            <NoticeBanner
              tone="error"
              message={courses.error.message}
              actionLabel="다시 해 보기"
              onAction={() => void courses.refetch()}
            />
          ) : courses.data && courseCounts ? (
            <CourseSlotList
              key={`${current.id}-${memberId ?? "none"}`}
              courses={courseItems}
              counts={courseCounts}
              stages={stages}
              additional={additional}
              termEnded={termEnded}
              showBuilding={showBuilding}
              rules={current}
              reasons={reasonItems}
              canAssign={canAssign}
              canOverride={canOverride}
              selectable={
                canTake && memberId !== null && applications.isSuccess
              }
              appliedItems={appliedItems}
              chosen={chosen}
              priorities={priorities}
              onPickSlot={(slotIndex, courseId) => {
                setNotice(null);
                setError(null);
                const nextChosen = pickSlotCourse(chosen, slotIndex, courseId);
                setChosen(nextChosen);
                setPriorities((prev) => prunePriorities(prev, nextChosen));
              }}
              onClearSlot={(slotIndex) => {
                const nextChosen = clearSlotFrom(chosen, slotIndex);
                setChosen(nextChosen);
                setPriorities((prev) => prunePriorities(prev, nextChosen));
              }}
              onTogglePriority={(courseId, reasonId) =>
                setPriorities((prev) =>
                  togglePriority(prev, courseId, reasonId),
                )
              }
              onRequestDeleteApplied={
                canTake
                  ? (application) => {
                      setNotice(null);
                      setError(null);
                      setDeleteReasonError(null);
                      setDeleting(application);
                    }
                  : undefined
              }
              onToggleAppliedPriority={
                canAssign ? handleToggleAppliedPriority : undefined
              }
              appliedBusy={remove.isPending || changePriority.isPending}
              headerBadge={headerBadge}
              emptyStateMessage={emptyStateMessage}
              banner={banner}
              footerLeft={footerLeft}
              footerRight={
                canTake ? (
                  <>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={chosen.length === 0 || submit.isPending}
                      onClick={() => {
                        clearChoices();
                        setError(null);
                      }}
                    >
                      전부 비우기
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      busy={submit.isPending && violations === null}
                      busyLabel="신청하는 중…"
                      disabled={
                        memberId === null ||
                        chosen.length === 0 ||
                        submit.isPending
                      }
                      onClick={() => {
                        setNotice(null);
                        setError(null);
                        submit.mutate({
                          overrideReason: null,
                          previews: additional,
                        });
                      }}
                    >
                      선택한 강좌 신청하기
                    </Button>
                  </>
                ) : undefined
              }
            />
          ) : (
            <NoticeBanner message="강좌를 불러오는 중입니다…" />
          )}
        </div>
      </div>

      {violations && courses.data && (
        <RuleViolationDialog
          violations={violations}
          courses={courseItems}
          memberLabel={memberLabel}
          showBuilding={showBuilding}
          maxApplications={current.maxApplications}
          canOverride={canOverride}
          saving={submit.isPending}
          reasonError={overrideReasonError}
          onOverride={(reason) =>
            submit.mutate({ overrideReason: reason, previews: additional })
          }
          onCancel={() => setViolations(null)}
        />
      )}

      {deleting && (
        <DeleteApplicationDialog
          courseName={nameOf(deleting.courseId)}
          deleting={remove.isPending}
          reasonError={deleteReasonError}
          onConfirm={(reason) => remove.mutate({ id: deleting.id, reason })}
          onCancel={() => setDeleting(null)}
        />
      )}

      <ModalDialog
        open={pendingPriority !== null}
        size="sm"
        title={`${pendingPriority ? nameOf(pendingPriority.application.courseId) : ""}의 우선 배정을 바꿀까요?`}
        busy={changePriority.isPending}
        initialFocusRef={cancelPriorityRef}
        onClose={() => setPendingPriority(null)}
        footer={
          <>
            <Button
              ref={cancelPriorityRef}
              variant="secondary"
              disabled={changePriority.isPending}
              onClick={() => setPendingPriority(null)}
            >
              취소
            </Button>
            <Button
              variant="dangerSolid"
              busy={changePriority.isPending}
              busyLabel="바꾸는 중…"
              onClick={() => {
                if (pendingPriority) {
                  changePriority.mutate(pendingPriority);
                }
              }}
            >
              바꾸기
            </Button>
          </>
        }
      >
        <NoticeBanner
          tone="error"
          message="추첨한 강좌입니다. 바꾸면 이 강좌의 추첨이 취소되고 추첨 전으로 돌아갑니다."
        />
      </ModalDialog>
    </div>
  );
}
