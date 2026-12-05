import type { FormEvent, RefObject } from "react";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { TermResponse } from "../../../api/generated/TermResponse";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { Checkbox } from "../../../components/ui/Checkbox";
import { DateField } from "../../../components/ui/DateField";
import { SelectField } from "../../../components/ui/SelectField";
import { TextField } from "../../../components/ui/TextField";
import { courseInstructorLabel } from "../instructors";
import {
  TermRuleFields,
  termPeriodLabel,
  termRuleSummary,
  type TermField,
  type TermFormErrors,
  type TermFormValues,
} from "../terms";
import { courseName, scheduleSummary } from "./courseFormData";
import styles from "./TermSetupDialog.module.css";

function courseDescription(
  course: CourseResponse,
  showBuilding: boolean,
  instructorLabels?: ReadonlyMap<number, string>,
): string {
  const summary = scheduleSummary(course.schedules, showBuilding);
  const instructor = courseInstructorLabel(course, instructorLabels);
  return [`정원 ${course.capacity}명`, instructor, summary.times, summary.room]
    .filter((part) => part.length > 0)
    .join(" · ");
}

export interface TermSetupInfoStepProps {
  formId: string;
  headingRef: RefObject<HTMLHeadingElement | null>;
  values: TermFormValues;
  errors: TermFormErrors;
  saving: boolean;
  onFieldRef: (field: TermField, element: HTMLInputElement | null) => void;
  onChangeField: (field: TermField, value: string) => void;
  onChangeBoolean: (
    field: "confirmationRequired" | "timeOverlapRule" | "sameSubjectRule",
    checked: boolean,
  ) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}

/** 새 학기 준비 1단계: 학기 이름·기간·확정 받기·신청 규칙 입력. */
export function TermSetupInfoStep({
  formId,
  headingRef,
  values,
  errors,
  saving,
  onFieldRef,
  onChangeField,
  onChangeBoolean,
  onSubmit,
}: TermSetupInfoStepProps) {
  return (
    <form
      id={formId}
      className={styles.stepSection}
      onSubmit={onSubmit}
      noValidate
    >
      <h2 ref={headingRef} tabIndex={-1} className={styles.stepHeading}>
        1단계. 학기 정보·설정
      </h2>

      <TextField
        ref={(element) => onFieldRef("name", element)}
        label="이름"
        required
        autoComplete="off"
        enterKeyHint="next"
        placeholder="예: 2027년 2학기"
        value={values.name}
        onChange={(event) => onChangeField("name", event.target.value)}
        error={errors.fields.name}
      />

      <DateField
        ref={(element) => onFieldRef("startsOn", element)}
        label="시작일"
        required
        placeholder="예: 2027-09-01"
        hint="숫자 8자리 입력 (예: 2027-09-01)"
        value={values.startsOn}
        onChange={(value) => onChangeField("startsOn", value)}
        error={errors.fields.startsOn}
      />

      <DateField
        ref={(element) => onFieldRef("endsOn", element)}
        label="종료일"
        required
        placeholder="예: 2027-12-20"
        hint="숫자 8자리 입력 (예: 2027-12-20)"
        value={values.endsOn}
        onChange={(value) => onChangeField("endsOn", value)}
        error={errors.fields.endsOn}
      />

      <Checkbox
        label="확정 받기"
        description="켜면 선발 마감 뒤 당첨자에게 수강 의사를 받아 확정으로 표시합니다. 끄면 당첨이 최종 상태입니다."
        checked={values.confirmationRequired}
        onChange={(event) =>
          onChangeBoolean("confirmationRequired", event.target.checked)
        }
      />

      <TermRuleFields
        values={values}
        maxApplicationsError={errors.fields.maxApplications}
        disabled={saving}
        maxApplicationsRef={(element) => onFieldRef("maxApplications", element)}
        onChangeTimeOverlap={(checked) =>
          onChangeBoolean("timeOverlapRule", checked)
        }
        onChangeSameSubject={(checked) =>
          onChangeBoolean("sameSubjectRule", checked)
        }
        onChangeMaxApplications={(value) =>
          onChangeField("maxApplications", value)
        }
      />

      {errors.form && <NoticeBanner tone="error" message={errors.form} />}
    </form>
  );
}

export interface TermSetupCoursesStepProps {
  headingRef: RefObject<HTMLHeadingElement | null>;
  terms: readonly TermResponse[];
  sourceTermId: number | null;
  courseItems: readonly CourseResponse[];
  selectedCount: number;
  excludedIds: ReadonlySet<number>;
  loading: boolean;
  loadError: string | null;
  courseError: string | null;
  showBuilding: boolean;
  instructorLabels?: ReadonlyMap<number, string>;
  onSelectSourceTerm: (termId: number | null) => void;
  onRetryCourses: () => void;
  onSelectAll: () => void;
  onClearAll: () => void;
  onToggleCourse: (courseId: number, checked: boolean) => void;
}

/** 새 학기 준비 2단계: 지난 학기 강좌 고르기. */
export function TermSetupCoursesStep({
  headingRef,
  terms,
  sourceTermId,
  courseItems,
  selectedCount,
  excludedIds,
  loading,
  loadError,
  courseError,
  showBuilding,
  instructorLabels,
  onSelectSourceTerm,
  onRetryCourses,
  onSelectAll,
  onClearAll,
  onToggleCourse,
}: TermSetupCoursesStepProps) {
  return (
    <div className={styles.stepSection}>
      <h2 ref={headingRef} tabIndex={-1} className={styles.stepHeading}>
        2단계. 강좌 가져오기
      </h2>
      <p className={styles.stepDesc}>
        지난 학기 강좌가 모두 선택되어 있습니다. 이번에 열지 않을 강좌만 꺼
        주세요. 정원과 수업 시간은 저장 뒤 강좌 탭에서 고칠 수 있습니다.
      </p>

      {courseError && <NoticeBanner tone="error" message={courseError} />}

      <SelectField
        label="가져올 학기"
        value={sourceTermId === null ? "" : String(sourceTermId)}
        onChange={(event) => {
          const raw = event.target.value;
          onSelectSourceTerm(raw === "" ? null : Number(raw));
        }}
      >
        {terms.map((term) => (
          <option key={term.id} value={term.id}>
            {term.name} ({termPeriodLabel(term)})
          </option>
        ))}
        <option value="">가져오지 않기 (빈 학기로 시작)</option>
      </SelectField>

      {sourceTermId === null ? (
        <NoticeBanner message="강좌를 가져오지 않고 새 학기만 만듭니다. 강좌는 저장 뒤 강좌 탭에서 등록할 수 있습니다." />
      ) : loading ? (
        <NoticeBanner message="강좌 목록을 불러오는 중입니다…" />
      ) : loadError ? (
        <NoticeBanner
          tone="error"
          message={loadError}
          actionLabel="다시 해 보기"
          onAction={onRetryCourses}
        />
      ) : courseItems.length === 0 ? (
        <NoticeBanner message="이 학기에 등록된 강좌가 없습니다. 다른 학기를 고르거나 강좌 없이 넘어갈 수 있습니다." />
      ) : (
        <>
          <div className={styles.courseToolbar}>
            <p className={styles.selectionCount}>
              선택 {selectedCount} / 전체 {courseItems.length}개
            </p>
            <div className={styles.bulkActions}>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={selectedCount === courseItems.length}
                onClick={onSelectAll}
              >
                모두 선택
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={selectedCount === 0}
                onClick={onClearAll}
              >
                모두 해제
              </Button>
            </div>
          </div>

          <fieldset className={styles.courseFieldset}>
            <legend className="visually-hidden">가져올 강좌 목록</legend>
            <div className={styles.courseList}>
              {courseItems.map((course) => {
                const checked = !excludedIds.has(course.id);
                return (
                  <div
                    key={course.id}
                    className={[
                      styles.courseRow,
                      checked ? styles.courseRowChecked : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    <Checkbox
                      label={courseName(course)}
                      description={courseDescription(
                        course,
                        showBuilding,
                        instructorLabels,
                      )}
                      checked={checked}
                      onChange={(event) =>
                        onToggleCourse(course.id, event.target.checked)
                      }
                    />
                  </div>
                );
              })}
            </div>
          </fieldset>
        </>
      )}
    </div>
  );
}

export interface TermSetupConfirmStepProps {
  formId: string;
  headingRef: RefObject<HTMLHeadingElement | null>;
  stepNumber: number;
  values: TermFormValues;
  sourceTerm: TermResponse | null;
  selectedCourseCount: number;
  formError: string | null;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}

/** 새 학기 준비 마지막 단계: 만들 학기와 가져올 강좌 요약 확인. */
export function TermSetupConfirmStep({
  formId,
  headingRef,
  stepNumber,
  values,
  sourceTerm,
  selectedCourseCount,
  formError,
  onSubmit,
}: TermSetupConfirmStepProps) {
  return (
    <form
      id={formId}
      className={styles.stepSection}
      onSubmit={onSubmit}
      noValidate
    >
      <h2 ref={headingRef} tabIndex={-1} className={styles.stepHeading}>
        {stepNumber}단계. 확인
      </h2>

      <div className={styles.summaryHighlight}>
        <p className={styles.summaryHeadline}>
          {selectedCourseCount > 0
            ? `학기 1개, 강좌 ${selectedCourseCount}개를 만듭니다.`
            : "학기 1개를 만듭니다."}
        </p>
        <p className={styles.summarySub}>
          {selectedCourseCount > 0
            ? "신청, 추첨 기록, 선발 마감은 가져오지 않습니다. 저장 뒤 강좌 탭에서 정원과 수업 시간을 고칠 수 있습니다."
            : "강좌는 저장 뒤 강좌 탭에서 등록할 수 있습니다."}
        </p>
      </div>

      <dl className={styles.summaryList}>
        <div className={styles.summaryRow}>
          <dt className={styles.summaryTerm}>학기 이름</dt>
          <dd className={styles.summaryValue}>{values.name.trim()}</dd>
        </div>
        <div className={styles.summaryRow}>
          <dt className={styles.summaryTerm}>기간</dt>
          <dd className={styles.summaryValue}>
            {values.startsOn} ~ {values.endsOn}
          </dd>
        </div>
        <div className={styles.summaryRow}>
          <dt className={styles.summaryTerm}>확정 받기</dt>
          <dd className={styles.summaryValue}>
            {values.confirmationRequired ? "켜기" : "끄기"}
          </dd>
        </div>
        <div className={styles.summaryRow}>
          <dt className={styles.summaryTerm}>신청 규칙</dt>
          <dd className={styles.summaryValue}>{termRuleSummary(values)}</dd>
        </div>
        <div className={styles.summaryRow}>
          <dt className={styles.summaryTerm}>강좌 가져오기</dt>
          <dd className={styles.summaryValue}>
            {selectedCourseCount > 0 && sourceTerm
              ? `${sourceTerm.name}에서 ${selectedCourseCount}개`
              : "가져오지 않음"}
          </dd>
        </div>
      </dl>

      {formError && <NoticeBanner tone="error" message={formError} />}
    </form>
  );
}
