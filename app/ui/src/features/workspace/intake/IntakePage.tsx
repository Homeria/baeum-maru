import { useId, useRef, useState, type FormEvent } from "react";
import { NO_FORM_ERRORS } from "../../../api/formErrors";
import { Card } from "../../../components/surface/Card";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { formatPhoneNumber } from "../../../lib/phone";
import { useCan } from "../../gate/auth";
import {
  CourseSlotList,
  RuleViolationDialog,
  clearSlotFrom,
  pickSlotCourse,
  prunePriorities,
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
import { hasIntakeInput } from "./intakeData";
import styles from "./IntakePage.module.css";
import { useDuplicateMemberCheck } from "./useDuplicateMemberCheck";
import { useIntakeSubmit } from "./useIntakeSubmit";

/**
 * 신규 접수 탭. 처음 온 사람의 회원 정보와 신청할 강좌를 한 화면에서 받아 저장한다.
 *
 * 왼쪽 카드에서 새 회원 정보를 입력하며 기존 회원 중복 여부를 바로 확인하고,
 * 오른쪽 단계형 슬롯에서 강좌와 우선 배정 사유를 고른다. 강좌를 고르지 않으면 회원만 등록한다.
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

  const courseItems = (courses.data?.items ?? []).filter(
    (course) => course.takesApplications,
  );

  const duplicateCheck = useDuplicateMemberCheck(values, canIntake);

  const submit = useIntakeSubmit({
    termId,
    priorities,
    canAssign,
    courses: courseItems,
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
      <NoticeBanner message="아직 등록된 학기가 없습니다. 학기 탭에서 학기를 먼저 등록해 주세요." />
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
    submit.clearNotice();
    setErrors((prev) => ({ ...prev, form: null }));
    submit.mutate({
      member: values,
      courseIds: chosen,
      overrideReason: null,
      previews: additional,
    });
  };

  const trimmedName = values.name.trim();
  const headerBadge =
    current.maxApplications !== null
      ? `${chosen.length} / 최대 ${current.maxApplications}개 선택됨`
      : `${chosen.length}개 선택됨`;

  const banner = (
    <>
      {errors.form && <NoticeBanner tone="error" message={errors.form} />}
      {!errors.form && submit.notice && (
        <NoticeBanner message={submit.notice.join(" / ")} />
      )}
    </>
  );

  const footerLeft =
    trimmedName !== "" ? (
      chosen.length > 0 ? (
        <span>
          {trimmedName} · 새 회원 + 강좌 {chosen.length}개 신청
        </span>
      ) : (
        <span>{trimmedName} · 새 회원만 등록</span>
      )
    ) : chosen.length > 0 ? (
      <span>새 회원 + 강좌 {chosen.length}개 신청</span>
    ) : (
      <span className={styles.muted}>
        새 회원 정보를 적고 필요하면 강좌를 골라 주세요.
      </span>
    );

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
        showActions={false}
        compactMeta
        summary="앞 칸 강좌를 바꾸면 뒤 칸은 다시 고릅니다"
      />

      <div className={styles.content}>
        <div className={styles.memberSide}>
          <Card
            title="1. 새 회원 정보"
            subtitle="회원 등록과 강좌 신청을 한 번에 마칩니다."
            className={styles.memberCard}
          >
            <div className={styles.memberCardBody}>
              <form
                id={formId}
                className={styles.memberForm}
                onSubmit={handleSubmit}
                aria-label="새 회원 정보"
                noValidate
              >
                <MemberFields
                  layout="stack"
                  values={values}
                  fieldErrors={errors.fields}
                  onChange={changeMember}
                  onInputRef={(field, element) => {
                    inputs.current[field] = element;
                  }}
                  disabled={!canIntake}
                />
              </form>

              <div
                role="status"
                className={
                  duplicateCheck.status === "duplicate"
                    ? styles.duplicateWarn
                    : styles.duplicateBox
                }
              >
                {duplicateCheck.status === "duplicate" ? (
                  <>
                    이미 등록된 회원이 있습니다:{" "}
                    {duplicateCheck.match.member.name} (
                    {duplicateCheck.match.member.memberNo} ·{" "}
                    {formatPhoneNumber(duplicateCheck.match.member.phoneNumber)}
                    ). 기존 회원은 신청 탭에서 접수해 주세요.
                  </>
                ) : duplicateCheck.status === "clear" ? (
                  "같은 이름·연락처 중복 확인됨 (기존 회원 없음)"
                ) : duplicateCheck.status === "checking" ? (
                  "기존 회원 중복 여부를 확인하는 중입니다…"
                ) : (
                  "이름과 연락처를 입력하면 기존 회원 중복 여부를 자동으로 확인합니다."
                )}
              </div>
            </div>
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
            <CourseSlotList
              key={current.id}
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
              selectable={canIntake && !submit.isPending}
              chosen={chosen}
              priorities={priorities}
              onPickSlot={(slotIndex, courseId) => {
                submit.clearNotice();
                setErrors((prev) => ({ ...prev, form: null }));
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
              headerBadge={headerBadge}
              guidanceText="강좌를 고르지 않으면 회원만 추가됩니다. 규칙 예외가 필요하면 오른쪽 위 '규칙에 걸린 강좌도 보기'를 켜세요."
              banner={banner}
              footerLeft={footerLeft}
              footerRight={
                <>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={!hasInput || submit.isPending}
                    onClick={resetAll}
                  >
                    입력 비우기
                  </Button>
                  <Button
                    type="submit"
                    form={formId}
                    variant="primary"
                    busy={submit.isPending && submit.violations === null}
                    busyLabel={
                      chosen.length > 0 ? "접수하는 중…" : "등록하는 중…"
                    }
                    disabled={!canIntake || submit.isPending}
                  >
                    {chosen.length > 0
                      ? "회원 등록하고 신청하기"
                      : "회원만 등록하기"}
                  </Button>
                </>
              }
            />
          ) : (
            <NoticeBanner message="강좌를 불러오는 중입니다…" />
          )}
        </div>
      </div>

      {submit.violations && courses.data && (
        <RuleViolationDialog
          violations={submit.violations}
          courses={courseItems}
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
