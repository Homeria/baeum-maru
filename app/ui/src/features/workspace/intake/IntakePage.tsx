import { useId, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HostError } from "../../../api/client";
import type { AdditionalOutcomeResponse } from "../../../api/generated/AdditionalOutcomeResponse";
import type { RuleViolationResponse } from "../../../api/generated/RuleViolationResponse";
import { NO_FORM_ERRORS } from "../../../components/form/formErrors";
import { Card } from "../../../components/surface/Card";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { todayText } from "../../../lib/dates";
import { useCan } from "../../gate/auth/useCan";
import {
  additionalByCourse,
  isTermEnded,
  toggleChoice,
  togglePriority,
  type ChosenPriorities,
} from "../applications/applicationsData";
import { CourseChoiceList } from "../applications/CourseChoiceList";
import { RuleViolationDialog } from "../applications/RuleViolationDialog";
import {
  listApplicationCounts,
  listCourses,
  listSelections,
} from "../courses/api";
import { countsByCourse, stagesByCourse } from "../courses/courseStatusData";
import { MemberFields } from "../members/MemberFields";
import {
  EMPTY_MEMBER_FORM,
  firstErrorField,
  type MemberField,
  type MemberFormErrors,
  type MemberFormValues,
} from "../members/memberFormData";
import { listPriorityReasons } from "../priority-reasons/api";
import { listRooms } from "../rooms/api";
import { hasSeveralBuildings } from "../rooms/roomFormData";
import { listClosedCourses } from "../selection-results/api";
import { listTerms } from "../terms/api";
import { TermBar } from "../terms/TermBar";
import { currentTerm } from "../terms/termFormData";
import { submitIntake } from "./api";
import { IntakeBar } from "./IntakeBar";
import {
  hasIntakeInput,
  intakeFormErrorsFrom,
  intakeSubmittedNotice,
  toIntakeRequest,
} from "./intakeData";
import styles from "./IntakePage.module.css";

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
  const queryClient = useQueryClient();
  const terms = useQuery({ queryKey: ["terms"], queryFn: listTerms });
  const [selectedTermId, setSelectedTermId] = useState<number | null>(null);
  const [values, setValues] = useState<MemberFormValues>(EMPTY_MEMBER_FORM);
  const [errors, setErrors] = useState<MemberFormErrors>(NO_FORM_ERRORS);
  const [chosen, setChosen] = useState<readonly number[]>([]);
  const [priorities, setPriorities] = useState<ChosenPriorities>(new Map());
  const [violations, setViolations] = useState<
    readonly RuleViolationResponse[] | null
  >(null);
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [notice, setNotice] = useState<readonly string[] | null>(null);
  const inputs = useRef<Partial<Record<MemberField, HTMLInputElement | null>>>(
    {},
  );

  const canEditMembers = useCan("editMembers");
  const canTake = useCan("takeApplications");
  const canIntake = canEditMembers && canTake;
  const canOverride = useCan("overrideRules");
  const canAssign = useCan("assignPriority");

  const current = terms.data
    ? currentTerm(terms.data.items, selectedTermId)
    : null;
  const termId = current?.id ?? null;

  const courses = useQuery({
    queryKey: ["courses", termId],
    queryFn: () => listCourses(termId ?? 0),
    enabled: termId !== null,
  });
  const counts = useQuery({
    queryKey: ["applicationCounts", termId],
    queryFn: () => listApplicationCounts(termId ?? 0),
    enabled: termId !== null,
  });
  const selections = useQuery({
    queryKey: ["selections", termId],
    queryFn: () => listSelections(termId ?? 0),
    enabled: termId !== null,
  });
  const closedCourses = useQuery({
    queryKey: ["closed-courses", termId],
    queryFn: () => listClosedCourses(termId ?? 0),
    enabled: termId !== null,
  });
  const rooms = useQuery({ queryKey: ["rooms"], queryFn: listRooms });
  const reasons = useQuery({
    queryKey: ["priority-reasons"],
    queryFn: listPriorityReasons,
  });

  const submit = useMutation({
    mutationFn: ({
      member,
      courseIds,
      overrideReason,
      previews,
    }: {
      member: MemberFormValues;
      courseIds: readonly number[];
      overrideReason: string | null;
      previews: ReadonlyMap<number, AdditionalOutcomeResponse>;
    }) =>
      submitIntake(
        termId ?? 0,
        toIntakeRequest({
          member,
          courseIds,
          priorities,
          overrideReason,
          canAssign,
          additional: previews,
        }),
      ),
    onSuccess: (response, { member, previews }) => {
      setViolations(null);
      setReasonError(null);
      setErrors(NO_FORM_ERRORS);
      setValues(EMPTY_MEMBER_FORM);
      setChosen([]);
      setPriorities(new Map());
      setNotice(
        intakeSubmittedNotice(
          member.name,
          member.memberNo,
          response.items,
          previews,
          courses.data?.items ?? [],
        ),
      );
      inputs.current.memberNo?.focus();
      void queryClient.invalidateQueries({ queryKey: ["members"] });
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
        setReasonError(null);
        setErrors(NO_FORM_ERRORS);
        return;
      }
      if (violations !== null && failure instanceof HostError) {
        const overrideField = failure.fields.find(
          (entry) => entry.field === "overrideReason",
        );
        if (overrideField) {
          setReasonError(overrideField.message);
          return;
        }
      }
      setViolations(null);
      setReasonError(null);
      const next = intakeFormErrorsFrom(failure);
      setErrors(next);
      const field = firstErrorField(next.fields);
      if (field) {
        inputs.current[field]?.focus();
      }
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

  const showBuilding = rooms.data
    ? hasSeveralBuildings(rooms.data.items)
    : false;
  const reasonItems = reasons.data?.items ?? [];
  const stages = stagesByCourse(selections.data?.items ?? []);
  const additional = additionalByCourse(closedCourses.data?.items ?? []);
  const termEnded = isTermEnded(current, todayText());
  const hasInput = hasIntakeInput(values, chosen);

  const clearChoices = () => {
    setChosen([]);
    setPriorities(new Map());
    setViolations(null);
    setReasonError(null);
  };

  const resetAll = () => {
    setValues(EMPTY_MEMBER_FORM);
    setErrors(NO_FORM_ERRORS);
    clearChoices();
    setNotice(null);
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
    setNotice(null);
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
          setNotice(null);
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
          ) : courses.data && counts.data ? (
            <>
              <CourseChoiceList
                courses={courses.data.items}
                counts={countsByCourse(counts.data.items)}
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
                busy={submit.isPending && violations === null}
                error={errors.form}
                notice={notice}
              />
            </>
          ) : (
            <NoticeBanner message="강좌를 불러오는 중입니다…" />
          )}
        </div>
      </div>

      {violations && courses.data && (
        <RuleViolationDialog
          violations={violations}
          courses={courses.data.items}
          maxApplications={current.maxApplications}
          canOverride={canOverride}
          saving={submit.isPending}
          reasonError={reasonError}
          onOverride={(reason) =>
            submit.mutate({
              member: values,
              courseIds: chosen,
              overrideReason: reason,
              previews: additional,
            })
          }
          onCancel={() => {
            setViolations(null);
            setReasonError(null);
          }}
        />
      )}
    </div>
  );
}
