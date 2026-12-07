import { useId, useRef, useState } from "react";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { RuleViolationResponse } from "../../../api/generated/RuleViolationResponse";
import { ModalDialog } from "../../../components/overlay/ModalDialog";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { courseName, scheduleSummary } from "../courses";
import { violationMessage } from "./applicationsData";
import styles from "./ApplicationsPage.module.css";

/** {@link RuleViolationDialog}의 속성. */
export interface RuleViolationDialogProps {
  violations: readonly RuleViolationResponse[];
  /** 이 학기의 강좌. 강좌 이름과 수업 시간을 찾는다. */
  courses: readonly CourseResponse[];
  /** 대상 회원 표시(예: `김영희 (26-00143)`). 있으면 요약 상자에 함께 보여 준다. */
  memberLabel?: string;
  /** 강의실 이름에 건물을 붙일지. */
  showBuilding?: boolean;
  /** 학기 최대 신청 개수(BR-A3). 제한 없음이면 `null`. */
  maxApplications?: number | null;
  /** 규칙 예외를 줄 수 있는 역할인지 (BR-K3). */
  canOverride: boolean;
  saving: boolean;
  /** 호스트가 사유를 받지 않았을 때의 문장. 예: 너무 김 */
  reasonError: string | null;
  /** 사유를 적고 다시 신청한다(BR-A6). */
  onOverride: (reason: string) => void;
  onCancel: () => void;
}

/**
 * 신청 규칙을 어겼을 때 어긴 규칙을 모두 보여 주는 모달 대화상자(BR-A5).
 *
 * 모두 예외를 줄 수 있는 규칙이고 역할이 되면 사유를 받아 그대로 신청한다(BR-A6).
 * 같은 강좌 두 번(BR-A4)이 끼어 있으면 예외 없이 강좌를 빼라고 안내한다(BR-A7).
 */
export function RuleViolationDialog({
  violations,
  courses,
  memberLabel,
  showBuilding = false,
  maxApplications = null,
  canOverride,
  saving,
  reasonError,
  onOverride,
  onCancel,
}: RuleViolationDialogProps) {
  const formId = useId();
  const reasonId = useId();
  const hintId = useId();
  const errorId = useId();
  const [reason, setReason] = useState("");
  const cancelRef = useRef<HTMLButtonElement>(null);
  const reasonInputRef = useRef<HTMLTextAreaElement>(null);

  const overridable = violations.every((violation) => violation.canOverride);
  const allowOverride = overridable && canOverride;

  const targetCourseLabels: string[] = [];
  const seenCourseIds = new Set<number>();
  for (const violation of violations) {
    if (seenCourseIds.has(violation.courseId)) {
      continue;
    }
    seenCourseIds.add(violation.courseId);
    const course = courses.find((item) => item.id === violation.courseId);
    if (!course) {
      continue;
    }
    const summary = scheduleSummary(course.schedules, showBuilding);
    const detail = [summary.times, summary.room].filter(Boolean).join(" · ");
    targetCourseLabels.push(
      detail ? `${courseName(course)} (${detail})` : courseName(course),
    );
  }

  const subtitle = allowOverride
    ? "직원이 사유를 적고 규칙 예외로 신청합니다."
    : !overridable
      ? "이미 신청한 강좌는 예외 없이 다시 신청할 수 없습니다."
      : "임시 직원은 규칙 예외를 줄 수 없습니다.";

  return (
    <ModalDialog
      open
      size="md"
      title="신청 규칙 예외 확인"
      subtitle={subtitle}
      busy={saving}
      initialFocusRef={allowOverride ? reasonInputRef : cancelRef}
      onClose={onCancel}
      footer={
        <>
          <Button
            ref={cancelRef}
            variant="secondary"
            disabled={saving}
            onClick={onCancel}
          >
            취소
          </Button>
          {allowOverride && (
            <Button
              type="submit"
              form={formId}
              variant="primary"
              busy={saving}
              busyLabel="신청하는 중…"
              disabled={reason.trim() === ""}
            >
              예외로 신청하기
            </Button>
          )}
        </>
      }
    >
      <div className={styles.dialogBody}>
        {(memberLabel || targetCourseLabels.length > 0) && (
          <div className={styles.targetSummary}>
            {memberLabel && (
              <p className={styles.targetMember}>대상 회원: {memberLabel}</p>
            )}
            {targetCourseLabels.length > 0 && (
              <p className={styles.targetCourse}>
                신청 강좌: {targetCourseLabels.join(", ")}
              </p>
            )}
          </div>
        )}

        <div className={styles.violationBox} role="alert">
          <p className={styles.violationHeading}>
            어기는 규칙 ({violations.length}건)
          </p>
          <ul className={styles.violations}>
            {violations.map((violation) => (
              <li
                key={`${violation.courseId}-${violation.rule}-${violation.otherCourseId}`}
              >
                {violationMessage(violation, courses, maxApplications)}
              </li>
            ))}
          </ul>
        </div>

        {!overridable ? (
          <NoticeBanner
            tone="error"
            message="이미 신청한 강좌는 다시 신청할 수 없습니다. 그 강좌를 빼고 다시 신청해 주세요."
          />
        ) : !canOverride ? (
          <NoticeBanner message="강좌를 빼고 다시 신청해 주세요. 사정이 있으면 직원이나 관리자가 사유를 적고 받을 수 있습니다." />
        ) : (
          <form
            id={formId}
            className={styles.reasonForm}
            onSubmit={(event) => {
              event.preventDefault();
              if (!saving && reason.trim() !== "") {
                onOverride(reason);
              }
            }}
            noValidate
          >
            <div className={styles.reasonLabelRow}>
              <label htmlFor={reasonId} className={styles.reasonLabel}>
                예외 사유
              </label>
              <span className={styles.requiredMark} aria-hidden="true">
                *
              </span>
            </div>
            <textarea
              ref={reasonInputRef}
              id={reasonId}
              className={styles.reasonTextarea}
              rows={3}
              maxLength={100}
              required
              disabled={saving}
              placeholder="예: 강사 허락, 담당자 구두 확인 완료"
              value={reason}
              aria-invalid={reasonError ? true : undefined}
              aria-describedby={
                [hintId, reasonError ? errorId : undefined]
                  .filter(Boolean)
                  .join(" ") || undefined
              }
              onChange={(event) => setReason(event.target.value)}
            />
            {reasonError && (
              <p id={errorId} className={styles.reasonError} role="alert">
                {reasonError}
              </p>
            )}
            <p id={hintId} className={styles.reasonHint}>
              입력한 예외 사유는 신청 기록에 남으며 추첨·결과 화면에서도
              표시됩니다.
            </p>
          </form>
        )}
      </div>
    </ModalDialog>
  );
}
