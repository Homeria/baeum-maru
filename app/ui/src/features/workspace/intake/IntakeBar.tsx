import type { AdditionalOutcomeResponse } from "../../../api/generated/AdditionalOutcomeResponse";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { PriorityReasonResponse } from "../../../api/generated/PriorityReasonResponse";
import { Card } from "../../../components/surface/Card";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { useCan } from "../../gate/auth/useCan";
import type { ChosenPriorities } from "../applications/applicationsData";
import { PriorityChoices } from "../applications/PriorityChoices";
import { courseName } from "../courses/courseFormData";
import styles from "./IntakePage.module.css";

/** {@link IntakeBar}의 속성. */
export interface IntakeBarProps {
  /** 왼쪽 새 회원 정보 `<form>`의 `id`. 주 저장 버튼과 연결한다. */
  formId: string;
  /** 고른 강좌. 고른 순서. */
  chosen: readonly number[];
  courses: readonly CourseResponse[];
  /** 우선 배정 사유. 없으면 우선 배정 칸을 보여 주지 않는다. */
  reasons: readonly PriorityReasonResponse[];
  /** 고른 강좌에 붙일 사유. */
  priorities: ChosenPriorities;
  onTogglePriority: (courseId: number, reasonId: number) => void;
  /** 마감한 강좌의 추가 신청 미리 보기(BR-X2). 마감 강좌에는 우선 배정 사유를 붙이지 않는다. */
  additional: ReadonlyMap<number, AdditionalOutcomeResponse>;
  /** 왼쪽에 적고 있는 새 회원 이름. 안내 문구에 함께 보여 준다. */
  memberName: string;
  /** 신규 접수 저장이 진행 중인지. */
  busy: boolean;
  /** 칸에 붙일 수 없는 오류 문구. */
  error: string | null;
  /** 방금 마친 신규 접수 요약. */
  notice: readonly string[] | null;
}

/**
 * 강좌 목록 아래의 신규 접수 막대 카드.
 *
 * 고른 강좌별 우선 배정 사유(BR-S12, 마감 강좌 제외 BR-S13)와 상태·완료 안내,
 * 왼쪽 새 회원 폼과 이어진 제출 버튼을 한 곳에 둔다.
 */
export function IntakeBar({
  formId,
  chosen,
  courses,
  reasons,
  priorities,
  onTogglePriority,
  additional,
  memberName,
  busy,
  error,
  notice,
}: IntakeBarProps) {
  const canAssign = useCan("assignPriority");
  const priorityCourseIds = chosen.filter((id) => !additional.has(id));
  const count = chosen.length;
  const trimmedName = memberName.trim();
  const showPriorities =
    canAssign && reasons.length > 0 && priorityCourseIds.length > 0;

  return (
    <Card>
      <div className={styles.intakeDock}>
        {showPriorities && (
          <ul
            className={styles.chosenPriorities}
            aria-label="고른 강좌의 우선 배정"
          >
            {priorityCourseIds.map((courseId) => {
              const course = courses.find(
                (candidate) => candidate.id === courseId,
              );
              const name = course ? courseName(course) : "지워진 강좌";
              return (
                <li key={courseId} className={styles.chosenPriority}>
                  <span className={styles.courseName}>{name}</span>
                  <PriorityChoices
                    reasons={reasons}
                    checked={priorities.get(courseId) ?? []}
                    courseName={name}
                    disabled={busy}
                    onToggle={(reasonId) =>
                      onTogglePriority(courseId, reasonId)
                    }
                  />
                </li>
              );
            })}
          </ul>
        )}

        <div className={styles.intakeBar}>
          <div className={styles.intakeStatus}>
            {error && <NoticeBanner tone="error" message={error} />}
            {!error && notice && count === 0 && (
              <NoticeBanner message={notice.join(" / ")} />
            )}
            {!error && (!notice || count > 0) && (
              <span className={styles.muted}>
                {count === 0
                  ? "새 회원 정보를 적고 신청할 강좌를 체크해 주세요."
                  : trimmedName !== ""
                    ? `${trimmedName}님 · ${count}개 강좌를 골랐습니다.`
                    : `${count}개 강좌를 골랐습니다.`}
              </span>
            )}
          </div>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            busy={busy}
            busyLabel="접수하는 중…"
            disabled={count === 0 || busy}
          >
            {count > 0 ? `등록하고 ${count}건 신청하기` : "등록하고 신청하기"}
          </Button>
        </div>
      </div>
    </Card>
  );
}
