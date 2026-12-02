import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { TermResponse } from "../../../api/generated/TermResponse";
import { NO_FORM_ERRORS } from "../../../components/form/formErrors";
import { ModalDialog } from "../../../components/overlay/ModalDialog";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { Checkbox } from "../../../components/ui/Checkbox";
import { DateField } from "../../../components/ui/DateField";
import { SelectField } from "../../../components/ui/SelectField";
import { TextField } from "../../../components/ui/TextField";
import {
  defaultTermSettings,
  emptyTermForm,
  firstErrorField,
  termPeriodLabel,
  termRuleSummary,
  type TermField,
  type TermFormErrors,
  type TermFormValues,
} from "../terms/termFormData";
import {
  courseInstructorLabel,
  duplicateCourseInstructorNames,
} from "../instructors/instructorFormData";
import { TermRuleFields } from "../terms/TermRuleFields";
import { createTermSetup, listCourses } from "./api";
import { courseName, scheduleSummary } from "./courseFormData";
import {
  hasTermInfoErrors,
  termSetupErrorsFrom,
  termSetupNotice,
  termSetupSteps,
  toTermSetupRequest,
  validateTermInfoStep,
  type TermSetupStep,
} from "./termSetupData";
import styles from "./TermSetupDialog.module.css";

/** {@link TermSetupDialog}의 속성. */
export interface TermSetupDialogProps {
  /** 기존 학기 목록(시작일이 늦은 순서). 비었으면 강좌 가져오기 단계를 건너뛴다. */
  terms: readonly TermResponse[];
  /** 강의실 이름에 건물을 붙일지. 건물이 여럿일 때만. */
  showBuilding: boolean;
  /** 동명이인 강사 이름 집합. 넘기지 않으면 가져올 강좌 목록에서 계산한다. */
  duplicateInstructorNames?: ReadonlySet<string>;
  /** 저장을 마쳤다. `termId`는 새 학기 id, `notice`는 보여 줄 알림. */
  onCompleted: (termId: number, notice: string) => void;
  /** 저장하지 않고 닫는다. */
  onCancel: () => void;
}

function courseDescription(
  course: CourseResponse,
  showBuilding: boolean,
  duplicates: ReadonlySet<string>,
): string {
  const summary = scheduleSummary(course.schedules, showBuilding);
  const instructor = courseInstructorLabel(course, duplicates);
  return [`정원 ${course.capacity}명`, instructor, summary.times, summary.room]
    .filter((part) => part.length > 0)
    .join(" · ");
}

/**
 * 새 학기 준비 3단계 모달 창 (BR-T7).
 *
 * 1단계에서 학기 이름·기간·확정 받기를 입력하고, 2단계에서 지난 학기 강좌를 골라
 * 3단계에서 요약 확인 뒤 한 트랜잭션으로 저장한다. 지난 학기가 없으면 2단계를 건너뛴다.
 */
export function TermSetupDialog({
  terms,
  showBuilding,
  duplicateInstructorNames: duplicateInstructorNamesProp,
  onCompleted,
  onCancel,
}: TermSetupDialogProps) {
  const queryClient = useQueryClient();
  const infoFormId = useId();
  const confirmFormId = useId();

  const hasPastTerms = terms.length > 0;
  const steps = termSetupSteps(hasPastTerms);

  const [step, setStep] = useState<TermSetupStep>("info");
  const [values, setValues] = useState<TermFormValues>(() =>
    emptyTermForm(defaultTermSettings(terms)),
  );
  const [termErrors, setTermErrors] = useState<TermFormErrors>(NO_FORM_ERRORS);
  const [sourceTermId, setSourceTermId] = useState<number | null>(
    () => terms[0]?.id ?? null,
  );
  // 기본값이 전체 선택이므로 제외할 강좌 id만 기록한다
  const [excludedIds, setExcludedIds] = useState<ReadonlySet<number>>(
    () => new Set(),
  );
  const [courseError, setCourseError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const inputs = useRef<Partial<Record<TermField, HTMLInputElement | null>>>(
    {},
  );
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const previousStepRef = useRef<TermSetupStep>(step);
  const pendingFocusFieldRef = useRef<TermField | null>(null);

  useEffect(() => {
    if (previousStepRef.current === step) {
      return;
    }
    previousStepRef.current = step;
    const field = pendingFocusFieldRef.current;
    pendingFocusFieldRef.current = null;
    if (step === "info" && field && inputs.current[field]) {
      inputs.current[field]?.focus();
      return;
    }
    stepHeadingRef.current?.focus();
  }, [step]);

  const courses = useQuery({
    queryKey: ["courses", sourceTermId],
    queryFn: () => listCourses(sourceTermId ?? 0),
    enabled: hasPastTerms && sourceTermId !== null,
  });

  const sourceTerm =
    sourceTermId === null
      ? null
      : (terms.find((term) => term.id === sourceTermId) ?? null);
  const courseItems = sourceTermId !== null ? (courses.data?.items ?? []) : [];
  const duplicateNames =
    duplicateInstructorNamesProp ?? duplicateCourseInstructorNames(courseItems);
  const selectedCourses = courseItems.filter(
    (course) => !excludedIds.has(course.id),
  );
  const selectedCourseIds = selectedCourses.map((course) => course.id);
  const currentStepIndex = steps.findIndex((item) => item.key === step);
  const currentStepNumber = currentStepIndex + 1;

  const save = useMutation({
    mutationFn: () =>
      createTermSetup(
        toTermSetupRequest(values, sourceTermId, selectedCourseIds),
      ),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ["terms"] });
      void queryClient.invalidateQueries({ queryKey: ["courses"] });
      onCompleted(
        result.termId,
        termSetupNotice(values.name, result.courseCount),
      );
    },
    onError: (error) => {
      const parsed = termSetupErrorsFrom(error);
      setTermErrors(parsed.termErrors);
      setCourseError(parsed.courseError);
      setFormError(parsed.formError);

      if (parsed.step === "info") {
        pendingFocusFieldRef.current = firstErrorField(
          parsed.termErrors.fields,
        );
        setStep("info");
        return;
      }

      if (parsed.step === "courses") {
        void queryClient.invalidateQueries({ queryKey: ["terms"] });
        if (sourceTermId !== null) {
          void queryClient.invalidateQueries({
            queryKey: ["courses", sourceTermId],
          });
        }
        if (hasPastTerms) {
          setStep("courses");
        } else {
          setFormError(
            parsed.courseError ?? "저장하지 못했습니다. 다시 해 주세요",
          );
        }
      }
    },
  });

  const changeField = (field: TermField, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setTermErrors((current) => ({
      ...current,
      fields: { ...current.fields, [field]: undefined },
      form: null,
    }));
  };

  const handleInfoNext = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (save.isPending) {
      return;
    }
    const nextErrors = validateTermInfoStep(values, terms);
    if (hasTermInfoErrors(nextErrors)) {
      setTermErrors(nextErrors);
      const field = firstErrorField(nextErrors.fields);
      if (field) {
        inputs.current[field]?.focus();
      }
      return;
    }
    setTermErrors(NO_FORM_ERRORS);
    setFormError(null);
    setStep(hasPastTerms ? "courses" : "confirm");
  };

  const handleSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (save.isPending) {
      return;
    }
    setFormError(null);
    save.mutate();
  };

  const handlePrev = () => {
    if (save.isPending) {
      return;
    }
    setFormError(null);
    if (step === "confirm") {
      setStep(hasPastTerms ? "courses" : "info");
    } else if (step === "courses") {
      setStep("info");
    }
  };

  const toggleCourse = (courseId: number, checked: boolean) => {
    setCourseError(null);
    setExcludedIds((current) => {
      const next = new Set(current);
      if (checked) {
        next.delete(courseId);
      } else {
        next.add(courseId);
      }
      return next;
    });
  };

  const coursesNextDisabled =
    sourceTermId !== null && (courses.isPending || courses.isError);

  return (
    <ModalDialog
      open
      size="lg"
      title="새 학기 준비"
      busy={save.isPending}
      initialFocusRef={nameInputRef}
      onClose={onCancel}
      footer={
        <div className={styles.footerBar}>
          <div className={styles.footerGroup}>
            {step !== "info" && (
              <Button
                type="button"
                variant="secondary"
                disabled={save.isPending}
                onClick={handlePrev}
              >
                이전
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              disabled={save.isPending}
              onClick={onCancel}
            >
              그만두기
            </Button>
          </div>
          <div className={styles.footerGroup}>
            {step === "info" && (
              <Button type="submit" form={infoFormId} variant="primary">
                다음
              </Button>
            )}
            {step === "courses" && (
              <Button
                type="button"
                variant="primary"
                disabled={coursesNextDisabled}
                onClick={() => {
                  setFormError(null);
                  setStep("confirm");
                }}
              >
                다음
              </Button>
            )}
            {step === "confirm" && (
              <Button
                type="submit"
                form={confirmFormId}
                variant="primary"
                busy={save.isPending}
                busyLabel="만드는 중…"
              >
                새 학기 만들기
              </Button>
            )}
          </div>
        </div>
      }
    >
      <nav aria-label="새 학기 준비 단계" className={styles.stepper}>
        <ol className={styles.stepList}>
          {steps.map((item, index) => {
            const isCurrent = item.key === step;
            const isDone = index < currentStepIndex;
            const label = `${index + 1}. ${item.label}`;
            return (
              <li key={item.key} className={styles.stepItem}>
                {index > 0 && (
                  <span className={styles.stepArrow} aria-hidden="true">
                    →
                  </span>
                )}
                {isDone ? (
                  <button
                    type="button"
                    className={`${styles.stepButton} ${styles.stepDone}`}
                    disabled={save.isPending}
                    onClick={() => {
                      setFormError(null);
                      setStep(item.key);
                    }}
                  >
                    {label}
                    <span className="visually-hidden"> (완료)</span>
                  </button>
                ) : (
                  <span
                    aria-current={isCurrent ? "step" : undefined}
                    className={[
                      styles.stepPill,
                      isCurrent ? styles.stepCurrent : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {label}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </nav>

      {step === "info" && (
        <form
          id={infoFormId}
          className={styles.stepSection}
          onSubmit={handleInfoNext}
          noValidate
        >
          <h2 ref={stepHeadingRef} tabIndex={-1} className={styles.stepHeading}>
            1단계. 학기 정보·설정
          </h2>

          <TextField
            ref={(element) => {
              inputs.current.name = element;
              nameInputRef.current = element;
            }}
            label="이름"
            required
            autoComplete="off"
            enterKeyHint="next"
            placeholder="예: 2027년 2학기"
            value={values.name}
            onChange={(event) => changeField("name", event.target.value)}
            error={termErrors.fields.name}
          />

          <DateField
            ref={(element) => {
              inputs.current.startsOn = element;
            }}
            label="시작일"
            required
            placeholder="예: 2027-09-01"
            hint="숫자 8자리 입력 (예: 2027-09-01)"
            value={values.startsOn}
            onChange={(value) => changeField("startsOn", value)}
            error={termErrors.fields.startsOn}
          />

          <DateField
            ref={(element) => {
              inputs.current.endsOn = element;
            }}
            label="종료일"
            required
            placeholder="예: 2027-12-20"
            hint="숫자 8자리 입력 (예: 2027-12-20)"
            value={values.endsOn}
            onChange={(value) => changeField("endsOn", value)}
            error={termErrors.fields.endsOn}
          />

          <Checkbox
            label="확정 받기"
            description="켜면 선발 마감 뒤 당첨자에게 수강 의사를 받아 확정으로 표시합니다. 끄면 당첨이 최종 상태입니다."
            checked={values.confirmationRequired}
            onChange={(event) =>
              setValues((current) => ({
                ...current,
                confirmationRequired: event.target.checked,
              }))
            }
          />

          <TermRuleFields
            values={values}
            maxApplicationsError={termErrors.fields.maxApplications}
            disabled={save.isPending}
            maxApplicationsRef={(element) => {
              inputs.current.maxApplications = element;
            }}
            onChangeTimeOverlap={(checked) =>
              setValues((current) => ({ ...current, timeOverlapRule: checked }))
            }
            onChangeSameSubject={(checked) =>
              setValues((current) => ({ ...current, sameSubjectRule: checked }))
            }
            onChangeMaxApplications={(value) =>
              changeField("maxApplications", value)
            }
          />

          {termErrors.form && (
            <NoticeBanner tone="error" message={termErrors.form} />
          )}
        </form>
      )}

      {step === "courses" && hasPastTerms && (
        <div className={styles.stepSection}>
          <h2 ref={stepHeadingRef} tabIndex={-1} className={styles.stepHeading}>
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
              setSourceTermId(raw === "" ? null : Number(raw));
              setExcludedIds(new Set());
              setCourseError(null);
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
          ) : courses.isPending ? (
            <NoticeBanner message="강좌 목록을 불러오는 중입니다…" />
          ) : courses.isError ? (
            <NoticeBanner
              tone="error"
              message={courses.error.message}
              actionLabel="다시 해 보기"
              onAction={() => void courses.refetch()}
            />
          ) : courseItems.length === 0 ? (
            <NoticeBanner message="이 학기에 등록된 강좌가 없습니다. 다른 학기를 고르거나 강좌 없이 넘어갈 수 있습니다." />
          ) : (
            <>
              <div className={styles.courseToolbar}>
                <p className={styles.selectionCount}>
                  선택 {selectedCourses.length} / 전체 {courseItems.length}개
                </p>
                <div className={styles.bulkActions}>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={selectedCourses.length === courseItems.length}
                    onClick={() => {
                      setCourseError(null);
                      setExcludedIds(new Set());
                    }}
                  >
                    모두 선택
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={selectedCourses.length === 0}
                    onClick={() => {
                      setCourseError(null);
                      setExcludedIds(
                        new Set(courseItems.map((course) => course.id)),
                      );
                    }}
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
                            duplicateNames,
                          )}
                          checked={checked}
                          onChange={(event) =>
                            toggleCourse(course.id, event.target.checked)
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
      )}

      {step === "confirm" && (
        <form
          id={confirmFormId}
          className={styles.stepSection}
          onSubmit={handleSave}
          noValidate
        >
          <h2 ref={stepHeadingRef} tabIndex={-1} className={styles.stepHeading}>
            {currentStepNumber}단계. 확인
          </h2>

          <div className={styles.summaryHighlight}>
            <p className={styles.summaryHeadline}>
              {selectedCourseIds.length > 0
                ? `학기 1개, 강좌 ${selectedCourseIds.length}개를 만듭니다.`
                : "학기 1개를 만듭니다."}
            </p>
            <p className={styles.summarySub}>
              {selectedCourseIds.length > 0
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
                {selectedCourseIds.length > 0 && sourceTerm
                  ? `${sourceTerm.name}에서 ${selectedCourseIds.length}개`
                  : "가져오지 않음"}
              </dd>
            </div>
          </dl>

          {formError && <NoticeBanner tone="error" message={formError} />}
        </form>
      )}
    </ModalDialog>
  );
}
