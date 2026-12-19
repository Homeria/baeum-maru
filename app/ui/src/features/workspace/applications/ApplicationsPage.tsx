import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HostError } from "../../../api/client";
import type { AdditionalOutcomeResponse } from "../../../api/generated/AdditionalOutcomeResponse";
import type { ApplicationResponse } from "../../../api/generated/ApplicationResponse";
import type { CoursePrioritiesRequest } from "../../../api/generated/CoursePrioritiesRequest";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { MemberListItem } from "../../../api/generated/MemberListItem";
import type { RuleViolationResponse } from "../../../api/generated/RuleViolationResponse";
import { ModalDialog } from "../../../components/overlay/ModalDialog";
import { useToast } from "../../../components/overlay/useToast";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { failureModal, joinToastParts } from "../../../lib/toastMessage";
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
  applicationDeletedToast,
  lotteryCancelledModal,
  priorityRequests,
  priorityUpdatedToast,
  splitSubmittedNotices,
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

interface SubmitPayload {
  termId: number;
  memberId: number;
  memberName: string;
  courseIds: readonly number[];
  courses: readonly CourseResponse[];
  overrideReason: string | null;
  previews: ReadonlyMap<number, AdditionalOutcomeResponse>;
  priorities: readonly CoursePrioritiesRequest[];
}

interface DeletePayload {
  termId: number;
  memberId: number;
  memberName: string;
  applicationId: number;
  courseName: string;
  reason: string | null;
}

interface PendingPriority {
  termId: number;
  memberId: number;
  memberName: string;
  courseName: string;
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
  const toast = useToast();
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
  const activeTargetRef = useRef({ termId, memberId });
  useEffect(() => {
    activeTargetRef.current = { termId, memberId };
  }, [termId, memberId]);

  const applications = useQuery({
    queryKey: ["applications", termId, memberId],
    queryFn: () => listApplications(termId ?? 0, memberId ?? 0),
    enabled: termId !== null && memberId !== null,
  });

  const courseItems = (courses.data?.items ?? []).filter(
    (course) => course.takesApplications,
  );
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

  const isSameTarget = (targetTermId: number, targetMemberId: number) =>
    activeTargetRef.current.termId === targetTermId &&
    activeTargetRef.current.memberId === targetMemberId;

  const submit = useMutation({
    mutationFn: (payload: SubmitPayload) =>
      submitApplications(payload.termId, {
        memberId: payload.memberId,
        courseIds: [...payload.courseIds],
        overrideReason: payload.overrideReason,
        priorities: [...payload.priorities],
      }),
    onSuccess: (response, payload) => {
      const notices = splitSubmittedNotices(
        payload.memberName,
        response.items,
        payload.previews,
        payload.courses,
      );
      if (notices.auto !== null) {
        toast.ok(notices.auto);
      }
      if (notices.modal !== null) {
        toast.modal(notices.modal);
      }
      if (isSameTarget(payload.termId, payload.memberId)) {
        clearChoices();
      }
      void queryClient.invalidateQueries({
        queryKey: ["applications", payload.termId, payload.memberId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["course-statuses", payload.termId],
      });
    },
    onError: (failure, payload) => {
      const sameTarget = isSameTarget(payload.termId, payload.memberId);
      if (
        sameTarget &&
        failure instanceof HostError &&
        failure.code === "RULES_BROKEN"
      ) {
        setViolations(failure.violations);
        setOverrideReasonError(null);
      } else if (
        sameTarget &&
        violations !== null &&
        failure instanceof HostError &&
        failure.fields.length > 0
      ) {
        setOverrideReasonError(failure.fields[0].message);
      } else {
        if (sameTarget) {
          setViolations(null);
        }
        const rejectedByServer =
          failure instanceof HostError &&
          failure.status >= 400 &&
          failure.status < 500;
        toast.modal(
          failureModal("신청 실패", failure.message, {
            subject: payload.memberName,
            note: rejectedByServer
              ? "신청은 저장되지 않았습니다."
              : "저장됐는지 확인하지 못했습니다. 신청 목록을 확인한 뒤 다시 해 주세요.",
            containsMemberName: true,
          }),
        );
        if (!rejectedByServer) {
          void queryClient.invalidateQueries({
            queryKey: ["applications", payload.termId, payload.memberId],
          });
          void queryClient.invalidateQueries({
            queryKey: ["course-statuses", payload.termId],
          });
        }
      }
    },
  });

  const remove = useMutation({
    mutationFn: (payload: DeletePayload) =>
      deleteApplication(payload.applicationId, { reason: payload.reason }),
    onSuccess: (_, payload) => {
      toast.ok(applicationDeletedToast(payload.memberName, payload.courseName));
      setDeleting((current) =>
        current?.id === payload.applicationId ? null : current,
      );
      setDeleteReasonError(null);
      void queryClient.invalidateQueries({
        queryKey: ["applications", payload.termId, payload.memberId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["course-statuses", payload.termId],
      });
    },
    onError: (failure, payload) => {
      if (
        isSameTarget(payload.termId, payload.memberId) &&
        failure instanceof HostError &&
        failure.fields.length > 0
      ) {
        setDeleteReasonError(failure.fields[0].message);
        return;
      }
      setDeleting((current) =>
        current?.id === payload.applicationId ? null : current,
      );
      toast.modal(
        failureModal("신청 삭제 실패", failure.message, {
          subject: joinToastParts([payload.memberName, payload.courseName]),
          containsMemberName: true,
        }),
      );
      void queryClient.invalidateQueries({
        queryKey: ["applications", payload.termId, payload.memberId],
      });
    },
  });

  const changePriority = useMutation({
    mutationFn: (payload: PendingPriority) =>
      setPriorityReasons(payload.application.id, payload.reasonIds),
    onSuccess: (result, payload) => {
      if (result.lotteryCancelled) {
        toast.modal(lotteryCancelledModal(payload.courseName));
      } else {
        toast.ok(priorityUpdatedToast(payload.memberName, payload.courseName));
      }
      setPendingPriority((current) =>
        current?.application.id === payload.application.id ? null : current,
      );
      void queryClient.invalidateQueries({
        queryKey: ["applications", payload.termId, payload.memberId],
      });
      if (result.lotteryCancelled) {
        void queryClient.invalidateQueries({
          queryKey: ["course-statuses", payload.termId],
        });
        void queryClient.invalidateQueries({
          queryKey: ["lottery", payload.application.courseId],
        });
      }
    },
    onError: (failure, payload) => {
      setPendingPriority((current) =>
        current?.application.id === payload.application.id ? null : current,
      );
      toast.modal(
        failureModal("우선 배정 수정 실패", failure.message, {
          subject: joinToastParts([payload.memberName, payload.courseName]),
          containsMemberName: true,
        }),
      );
      void queryClient.invalidateQueries({
        queryKey: ["applications", payload.termId, payload.memberId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["course-statuses", payload.termId],
      });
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
    if (termId === null || selectedMember === null) {
      return;
    }
    const next: PendingPriority = {
      termId,
      memberId: selectedMember.id,
      memberName: selectedMember.name,
      courseName: nameOf(application.courseId),
      application,
      reasonIds: [...toggleId(application.priorityReasonIds, reasonId)],
    };
    if (stages.get(application.courseId) === "drawn") {
      setPendingPriority(next);
    } else {
      changePriority.mutate(next);
    }
  };

  const triggerSubmit = (overrideReason: string | null) => {
    if (termId === null || selectedMember === null) {
      return;
    }
    const priorityCourseIds = chosen.filter((id) => !additional.has(id));
    submit.mutate({
      termId,
      memberId: selectedMember.id,
      memberName: selectedMember.name,
      courseIds: [...chosen],
      courses: [...courseItems],
      overrideReason,
      previews: new Map(additional),
      priorities: canAssign
        ? priorityRequests(priorityCourseIds, priorities)
        : [],
    });
  };

  const banner = applications.isError ? (
    <NoticeBanner
      tone="error"
      message={applications.error.message}
      actionLabel="다시 해 보기"
      onAction={() => void applications.refetch()}
    />
  ) : undefined;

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
        }}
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
                      onClick={() => triggerSubmit(null)}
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
          onOverride={(reason) => triggerSubmit(reason)}
          onCancel={() => setViolations(null)}
        />
      )}

      {deleting && (
        <DeleteApplicationDialog
          courseName={nameOf(deleting.courseId)}
          deleting={remove.isPending}
          reasonError={deleteReasonError}
          onConfirm={(reason) => {
            if (termId === null || selectedMember === null) {
              return;
            }
            remove.mutate({
              termId,
              memberId: selectedMember.id,
              memberName: selectedMember.name,
              applicationId: deleting.id,
              courseName: nameOf(deleting.courseId),
              reason,
            });
          }}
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
