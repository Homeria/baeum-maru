import { useId, useRef, useState, type FormEvent } from "react";
import { NO_FORM_ERRORS } from "../../../api/formErrors";
import { Card } from "../../../components/surface/Card";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { useCan } from "../../gate/auth";
import {
  CourseChoiceList,
  RuleViolationDialog,
  toggleChoice,
  togglePriority,
  useTermApplicationData,
  type ChosenPriorities,
} from "../applications";
import {
  EMPTY_MEMBER_FORM,
  MemberFields,
  type MemberField,
  type MemberFormErrors,
  type MemberFormValues,
} from "../members";
import { TermBar } from "../terms";
import { IntakeBar } from "./IntakeBar";
import { hasIntakeInput } from "./intakeData";
import styles from "./IntakePage.module.css";
import { useIntakeSubmit } from "./useIntakeSubmit";

const EMPTY_APPLIED_IDS: ReadonlySet<number> = new Set();

/**
 * 신규 접수 탭. 처음 온 사람의 회원 정보와 신청할 강좌를 한 화면에서 받아
 * 한 트랜잭션으로 저장한다.
 *
 * 왼쪽 카드에서 새 회원 정보를 입력하고 오른쪽에서 강좌와 우선 배정 사유를 고른다.
 * 저장에 성공하면 방금 접수한 요약을 알리고 입력을 비운 뒤 첫 칸으로 커서를 돌려
 * 다음 사람을 바로 받을 수 있게 한다.
 */
export function IntakePage() {
  const formId = useId();
  const [selectedTermId, setSelectedTermId] = useState<number | null>(null);
  const [values, setValues] = useState<MemberFormValues>(EMPTY_MEMBER_FORM);
  const [errors, setErrors] = useState<MemberFormErrors>(NO_FORM_ERRORS);
  const [chosen, setChosen] = useState<readonly number[]>([]);
  const [priorities, setPriorities] = useState<ChosenPriorities>(new Map());
  const inputs = useRef<Partial<Record<MemberField, HTMLInputElement | null>>>(
    {},
  );

  const canEditMembers = useCan("editMembers");
  const canTake = useCan("takeApplications");
  const canIntake = canEditMembers && canTake;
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

  const submit = useIntakeSubmit({
    termId,
    priorities,
    canAssign,
    courses: courses.data?.items ?? [],
    onResetForm: () => {
      setErrors(NO_FORM_ERRORS);
      setValues(EMPTY_MEMBER_FORM);
      setChosen([]);
      setPriorities(new Map());
    },
    onErrors: setErrors,
    onFocusField: (field) => {
      inputs.current[field]?.focus();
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
      <NoticeBanner message="아직 등록된 학기가 없습니다. 강좌 탭에서 학기와 강좌를 먼저 등록해 주세요." />
    );
  }

  const hasInput = hasIntakeInput(values, chosen);

  const clearChoices = () => {
    setChosen([]);
    setPriorities(new Map());
    submit.clearViolations();
  };

  const resetAll = () => {
    setValues(EMPTY_MEMBER_FORM);
    setErrors(NO_FORM_ERRORS);
    clearChoices();
    submit.clearNotice();
    inputs.current.memberNo?.focus();
  };

  const changeMember = (field: MemberField, value: string) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({
      ...prev,
      fields: { ...prev.fields, [field]: undefined },
      form: null,
    }));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canIntake || submit.isPending) {
      return;
    }
    if (chosen.length === 0) {
      setErrors((prev) => ({
        ...prev,
        form: "신청할 강좌를 하나 이상 골라 주세요",
      }));
      return;
    }
    submit.clearNotice();
    setErrors((prev) => ({ ...prev, form: null }));
    submit.mutate({
      member: values,
      courseIds: chosen,
      overrideReason: null,
      previews: additional,
    });
  };

  return (
    <div className={styles.page}>
      <TermBar
        terms={terms.data.items}
        current={current}
        onSelect={(id) => {
          setSelectedTermId(id);
          clearChoices();
          setErrors((prev) => ({ ...prev, form: null }));
          submit.clearNotice();
        }}
        notice={null}
        onNotice={() => undefined}
        canEdit={false}
      />

      <div className={styles.content}>
        <div className={styles.memberSide}>
          <Card
            title="새 회원 정보"
            subtitle="처음 온 사람의 정보를 적은 뒤 오른쪽에서 강좌를 고르세요"
            actions={
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={!hasInput || submit.isPending}
                onClick={resetAll}
              >
                입력 비우기
              </Button>
            }
          >
            <form
              id={formId}
              className={styles.memberForm}
              onSubmit={handleSubmit}
              aria-label="새 회원 정보"
              noValidate
            >
              <MemberFields
                values={values}
                fieldErrors={errors.fields}
                onChange={changeMember}
                onInputRef={(field, element) => {
                  inputs.current[field] = element;
                }}
                disabled={!canIntake}
              />
            </form>
          </Card>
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
            <>
              <CourseChoiceList
                courses={courses.data.items}
                counts={courseCounts}
                showBuilding={showBuilding}
                selectable={canIntake && !submit.isPending}
                chosen={chosen}
                appliedIds={EMPTY_APPLIED_IDS}
                stages={stages}
                additional={additional}
                termEnded={termEnded}
                rules={current}
                canOverride={canOverride}
                showRuleHints={canIntake}
                onToggle={(id) => {
                  setChosen((prev) => toggleChoice(prev, id));
                  setPriorities((prev) => {
                    const next = new Map(prev);
                    next.delete(id);
                    return next;
                  });
                  setErrors((prev) => ({ ...prev, form: null }));
                }}
              />

              <IntakeBar
                formId={formId}
                chosen={chosen}
                courses={courses.data.items}
                reasons={reasonItems}
                priorities={priorities}
                onTogglePriority={(courseId, reasonId) =>
                  setPriorities((prev) =>
                    togglePriority(prev, courseId, reasonId),
                  )
                }
                additional={additional}
                memberName={values.name}
                busy={submit.isPending && submit.violations === null}
                error={errors.form}
                notice={submit.notice}
              />
            </>
          ) : (
            <NoticeBanner message="강좌를 불러오는 중입니다…" />
          )}
        </div>
      </div>

      {submit.violations && courses.data && (
        <RuleViolationDialog
          violations={submit.violations}
          courses={courses.data.items}
          memberLabel={
            values.name.trim() || values.memberNo.trim()
              ? `${values.name.trim() || "새 회원"}${values.memberNo.trim() ? ` (${values.memberNo.trim()})` : ""}`
              : undefined
          }
          showBuilding={showBuilding}
          maxApplications={current.maxApplications}
          canOverride={canOverride}
          saving={submit.isPending}
          reasonError={submit.reasonError}
          onOverride={(reason) =>
            submit.mutate({
              member: values,
              courseIds: chosen,
              overrideReason: reason,
              previews: additional,
            })
          }
          onCancel={submit.clearViolations}
        />
      )}
    </div>
  );
}
