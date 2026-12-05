import type { PriorityReasonResponse } from "../../../api/generated/PriorityReasonResponse";
import type { SubjectResponse } from "../../../api/generated/SubjectResponse";
import { PriorityReasonsCard } from "./PriorityReasonsCard";
import styles from "./SetupBasicsPage.module.css";
import { SubjectsCard } from "./SubjectsCard";

/** {@link SubjectsAndReasonsStep}의 속성. */
export interface SubjectsAndReasonsStepProps {
  subjects: readonly SubjectResponse[];
  subjectsLoading: boolean;
  subjectsError: string | null;
  onRetrySubjects: () => void;
  reasons: readonly PriorityReasonResponse[];
  reasonsLoading: boolean;
  reasonsError: string | null;
  onRetryReasons: () => void;
}

/** 3단계 하위 화면 2: 과목(분류 유지 연속 입력)과 우선 배정 사유를 나란히 입력한다. */
export function SubjectsAndReasonsStep({
  subjects,
  subjectsLoading,
  subjectsError,
  onRetrySubjects,
  reasons,
  reasonsLoading,
  reasonsError,
  onRetryReasons,
}: SubjectsAndReasonsStepProps) {
  return (
    <div className={styles.subjectsGrid}>
      <SubjectsCard
        subjects={subjects}
        loading={subjectsLoading}
        error={subjectsError}
        onRetry={onRetrySubjects}
      />
      <PriorityReasonsCard
        reasons={reasons}
        loading={reasonsLoading}
        error={reasonsError}
        onRetry={onRetryReasons}
      />
    </div>
  );
}
