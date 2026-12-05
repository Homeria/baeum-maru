import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { TermResponse } from "../../../api/generated/TermResponse";
import { NO_FORM_ERRORS } from "../../../api/formErrors";
import { ModalDialog } from "../../../components/overlay/ModalDialog";
import { Button } from "../../../components/ui/Button";
import {
  defaultTermSettings,
  emptyTermForm,
  firstErrorField,
  type TermField,
  type TermFormErrors,
  type TermFormValues,
} from "../terms";
import { createTermSetup, listCourses } from "./api";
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
import {
  TermSetupConfirmStep,
  TermSetupCoursesStep,
  TermSetupInfoStep,
} from "./TermSetupSteps";

/** {@link TermSetupDialog}의 속성. */
export interface TermSetupDialogProps {
  /** 기존 학기 목록(시작일이 늦은 순서). 비었으면 강좌 가져오기 단계를 건너뛴다. */
  terms: readonly TermResponse[];
  /** 강의실 이름에 건물을 붙일지. 건물이 여럿일 때만. */
  showBuilding: boolean;
  /** 강사 id별 표시 이름 맵. 동명이인을 휴대전화 뒷자리로 구분할 때 쓴다. */
  instructorLabels?: ReadonlyMap<number, string>;
  /** 저장을 마쳤다. `termId`는 새 학기 id, `notice`는 보여 줄 알림. */
  onCompleted: (termId: number, notice: string) => void;
  /** 저장하지 않고 닫는다. */
  onCancel: () => void;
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
  instructorLabels,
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
        <TermSetupInfoStep
          formId={infoFormId}
          headingRef={stepHeadingRef}
          values={values}
          errors={termErrors}
          saving={save.isPending}
          onFieldRef={(field, element) => {
            inputs.current[field] = element;
            if (field === "name") {
              nameInputRef.current = element;
            }
          }}
          onChangeField={changeField}
          onChangeBoolean={(field, checked) =>
            setValues((current) => ({ ...current, [field]: checked }))
          }
          onSubmit={handleInfoNext}
        />
      )}

      {step === "courses" && hasPastTerms && (
        <TermSetupCoursesStep
          headingRef={stepHeadingRef}
          terms={terms}
          sourceTermId={sourceTermId}
          courseItems={courseItems}
          selectedCount={selectedCourses.length}
          excludedIds={excludedIds}
          loading={courses.isPending}
          loadError={courses.isError ? courses.error.message : null}
          courseError={courseError}
          showBuilding={showBuilding}
          instructorLabels={instructorLabels}
          onSelectSourceTerm={(nextId) => {
            setSourceTermId(nextId);
            setExcludedIds(new Set());
            setCourseError(null);
          }}
          onRetryCourses={() => void courses.refetch()}
          onSelectAll={() => {
            setCourseError(null);
            setExcludedIds(new Set());
          }}
          onClearAll={() => {
            setCourseError(null);
            setExcludedIds(new Set(courseItems.map((course) => course.id)));
          }}
          onToggleCourse={toggleCourse}
        />
      )}

      {step === "confirm" && (
        <TermSetupConfirmStep
          formId={confirmFormId}
          headingRef={stepHeadingRef}
          stepNumber={currentStepNumber}
          values={values}
          sourceTerm={sourceTerm}
          selectedCourseCount={selectedCourseIds.length}
          formError={formError}
          onSubmit={handleSave}
        />
      )}
    </ModalDialog>
  );
}
