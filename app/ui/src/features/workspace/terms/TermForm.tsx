import { useId, useRef, useState, type FormEvent, type RefObject } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { TermResponse } from "../../../api/generated/TermResponse";
import { NO_FORM_ERRORS } from "../../../api/formErrors";
import { ModalDialog } from "../../../components/overlay/ModalDialog";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { Checkbox } from "../../../components/ui/Checkbox";
import { DateField } from "../../../components/ui/DateField";
import { TextField } from "../../../components/ui/TextField";
import type { ToastMessage } from "../../../lib/toastMessage";
import { createTerm, deleteTerm, updateTerm } from "./api";
import {
  emptyTermForm,
  firstErrorField,
  termCreatedToast,
  termDeletedToast,
  termFormErrorsFrom,
  termFormValuesFrom,
  termUpdatedToast,
  toTermRequest,
  type TermField,
  type TermFormErrors,
  type TermFormValues,
  type TermSettings,
} from "./termFormData";
import { TermRuleFields } from "./TermRuleFields";
import styles from "./TermForm.module.css";

/** {@link TermFormFields}의 속성. */
export interface TermFormFieldsProps {
  values: TermFormValues;
  errors: TermFormErrors;
  disabled?: boolean;
  onFieldRef: (field: TermField, element: HTMLInputElement | null) => void;
  onChangeField: (field: TermField, value: string) => void;
  onChangeBoolean: (
    field: "confirmationRequired" | "timeOverlapRule" | "sameSubjectRule",
    checked: boolean,
  ) => void;
}

/** 학기 이름·기간·신청 규칙·확정 받기 입력 칸 묶음. 대화상자와 마법사 1단계가 함께 쓴다. */
export function TermFormFields({
  values,
  errors,
  disabled = false,
  onFieldRef,
  onChangeField,
  onChangeBoolean,
}: TermFormFieldsProps) {
  const confirmationTitleId = useId();

  return (
    <>
      <TextField
        ref={(element) => onFieldRef("name", element)}
        label="학기 이름"
        required
        autoComplete="off"
        placeholder="예: 2027년 1학기"
        value={values.name}
        onChange={(event) => onChangeField("name", event.target.value)}
        error={errors.fields.name}
      />

      <div className={styles.dateRow}>
        <DateField
          ref={(element) => onFieldRef("startsOn", element)}
          label="시작일"
          required
          hint=""
          placeholder="2027-03-02"
          value={values.startsOn}
          onChange={(value) => onChangeField("startsOn", value)}
          error={errors.fields.startsOn}
        />

        <DateField
          ref={(element) => onFieldRef("endsOn", element)}
          label="종료일"
          required
          hint=""
          placeholder="2027-06-30"
          value={values.endsOn}
          onChange={(value) => onChangeField("endsOn", value)}
          error={errors.fields.endsOn}
        />
      </div>

      <TermRuleFields
        values={values}
        maxApplicationsError={errors.fields.maxApplications}
        disabled={disabled}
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

      <div
        role="group"
        aria-labelledby={confirmationTitleId}
        className={styles.sectionBox}
      >
        <p id={confirmationTitleId} className={styles.sectionTitle}>
          확정 받기
        </p>
        <Checkbox
          label="선발 마감 뒤 당첨자에게 확정 받기"
          checked={values.confirmationRequired}
          disabled={disabled}
          onChange={(event) =>
            onChangeBoolean("confirmationRequired", event.target.checked)
          }
        />
      </div>
    </>
  );
}

/** {@link TermForm}의 속성. */
export interface TermFormProps {
  /** 고칠 학기. 없으면 새 학기 등록. */
  editing?: TermResponse;
  /** 새 학기를 만들 때 미리 채울 학기 설정. 보통 최근 학기 값을 넘긴다. */
  defaultSettings?: Partial<TermSettings>;
  /** 저장했다. `id`는 저장한 학기, `notice`는 보여 줄 알림. */
  onSaved: (id: number, notice: ToastMessage) => void;
  /** 지웠다. 고칠 때만 부른다. */
  onDeleted?: (notice: ToastMessage) => void;
  /** 그만둔다. 없으면 "취소"를 보여 주지 않는다 (학기가 하나도 없을 때). */
  onCancel?: () => void;
  /** 대화상자 안에서 열릴 때 처음 초점을 둘 이름 칸 참조. */
  nameInputRef?: RefObject<HTMLInputElement | null>;
}

/** 학기 입력 칸. 첫 학기 등록 카드에서 쓴다. */
export function TermForm({
  editing,
  defaultSettings,
  onSaved,
  onDeleted,
  onCancel,
  nameInputRef,
}: TermFormProps) {
  const queryClient = useQueryClient();
  const [initialValues] = useState<TermFormValues>(() =>
    editing ? termFormValuesFrom(editing) : emptyTermForm(defaultSettings),
  );
  const [values, setValues] = useState<TermFormValues>(() => initialValues);
  const [errors, setErrors] = useState<TermFormErrors>(NO_FORM_ERRORS);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const cancelDeleteRef = useRef<HTMLButtonElement>(null);
  const inputs = useRef<Partial<Record<TermField, HTMLInputElement | null>>>(
    {},
  );

  const showErrors = (error: unknown) => {
    const next = termFormErrorsFrom(error);
    setErrors(next);
    const field = firstErrorField(next.fields);
    if (field) {
      inputs.current[field]?.focus();
    }
  };

  const save = useMutation({
    mutationFn: (nextValues: TermFormValues) => {
      const request = toTermRequest(nextValues);
      return editing
        ? updateTerm(editing.id, request).then((saved) => saved.id)
        : createTerm(request).then(({ id }) => id);
    },
    onSuccess: (id, nextValues) => {
      void queryClient.invalidateQueries({ queryKey: ["terms"] });
      onSaved(
        id,
        editing
          ? termUpdatedToast(initialValues, nextValues)
          : termCreatedToast(nextValues),
      );
    },
    onError: showErrors,
  });

  const remove = useMutation({
    mutationFn: deleteTerm,
    onSuccess: () => {
      setConfirmingDelete(false);
      void queryClient.invalidateQueries({ queryKey: ["terms"] });
      if (editing) {
        onDeleted?.(termDeletedToast(editing.name));
      }
    },
    onError: (error) => {
      setConfirmingDelete(false);
      showErrors(error);
    },
  });

  const busy = save.isPending || remove.isPending;

  const change = (field: TermField, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({
      ...current,
      fields: { ...current.fields, [field]: undefined },
    }));
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) {
      return;
    }
    save.mutate(values);
  };

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <TermFormFields
        values={values}
        errors={errors}
        disabled={busy}
        onFieldRef={(field, element) => {
          inputs.current[field] = element;
          if (field === "name" && nameInputRef) {
            nameInputRef.current = element;
          }
        }}
        onChangeField={change}
        onChangeBoolean={(field, checked) =>
          setValues((current) => ({ ...current, [field]: checked }))
        }
      />

      {errors.form && <NoticeBanner tone="error" message={errors.form} />}

      <div className={styles.actions}>
        <div className={styles.actionsLeft}>
          {editing && (
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => setConfirmingDelete(true)}
            >
              학기 삭제
            </Button>
          )}
        </div>
        <div className={styles.actionsRight}>
          {onCancel && (
            <Button variant="secondary" disabled={busy} onClick={onCancel}>
              취소
            </Button>
          )}
          <Button
            type="submit"
            variant="primary"
            busy={save.isPending}
            busyLabel={editing ? "저장하는 중…" : "등록하는 중…"}
            disabled={remove.isPending}
          >
            {editing ? "학기 저장" : "학기 등록"}
          </Button>
        </div>
      </div>

      <ModalDialog
        open={Boolean(editing && confirmingDelete)}
        size="sm"
        title={`${editing?.name ?? ""} 학기를 삭제할까요?`}
        busy={remove.isPending}
        initialFocusRef={cancelDeleteRef}
        onClose={() => setConfirmingDelete(false)}
        footer={
          <>
            <Button
              ref={cancelDeleteRef}
              variant="secondary"
              disabled={remove.isPending}
              onClick={() => setConfirmingDelete(false)}
            >
              취소
            </Button>
            <Button
              variant="dangerSolid"
              busy={remove.isPending}
              busyLabel="삭제하는 중…"
              onClick={() => {
                if (editing) {
                  remove.mutate(editing.id);
                }
              }}
            >
              삭제
            </Button>
          </>
        }
      >
        <p className={styles.confirmText}>
          삭제하면 되돌릴 수 없습니다. 계속할까요?
        </p>
      </ModalDialog>
    </form>
  );
}
