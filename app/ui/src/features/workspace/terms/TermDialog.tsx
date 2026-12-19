import { useId, useRef, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { TermResponse } from "../../../api/generated/TermResponse";
import { NO_FORM_ERRORS } from "../../../api/formErrors";
import { ModalDialog } from "../../../components/overlay/ModalDialog";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import {
  StatusPill,
  type StatusPillTone,
} from "../../../components/ui/StatusPill";
import type { ToastMessage } from "../../../lib/toastMessage";
import { createTerm, deleteTerm, updateTerm } from "./api";
import {
  TERM_STATUS_LABELS,
  emptyTermForm,
  firstErrorField,
  termCreatedToast,
  termDeletedToast,
  termFormErrorsFrom,
  termFormValuesFrom,
  termStatus,
  termUpdatedToast,
  toTermRequest,
  type TermField,
  type TermFormErrors,
  type TermFormValues,
  type TermSettings,
  type TermStatus,
} from "./termFormData";
import { TermFormFields } from "./TermForm";
import styles from "./TermForm.module.css";

const STATUS_TONES: Record<TermStatus, StatusPillTone> = {
  upcoming: "primary",
  active: "ok",
  ended: "neutral",
};

/** {@link TermDialog}의 속성. */
export interface TermDialogProps {
  /** 고칠 학기. 없으면 새 학기 등록. */
  editing?: TermResponse;
  /** 새 학기를 만들 때 미리 채울 학기 설정. */
  defaultSettings?: Partial<TermSettings>;
  /** 저장했다. `id`는 저장한 학기, `notice`는 보여 줄 알림. */
  onSaved: (id: number, notice: ToastMessage) => void;
  /** 지웠다. 고칠 때만 부른다. */
  onDeleted?: (notice: ToastMessage) => void;
  /** 저장하지 않고 닫는다. */
  onCancel: () => void;
}

/**
 * 학기 등록·고치기 모달 대화상자.
 *
 * 바닥 왼쪽에는 현재 상태 배지와 삭제 버튼, 오른쪽에는 취소·저장 버튼을 둔다.
 */
export function TermDialog({
  editing,
  defaultSettings,
  onSaved,
  onDeleted,
  onCancel,
}: TermDialogProps) {
  const formId = useId();
  const queryClient = useQueryClient();
  const [initialValues] = useState<TermFormValues>(() =>
    editing ? termFormValuesFrom(editing) : emptyTermForm(defaultSettings),
  );
  const [values, setValues] = useState<TermFormValues>(() => initialValues);
  const [errors, setErrors] = useState<TermFormErrors>(NO_FORM_ERRORS);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const cancelDeleteRef = useRef<HTMLButtonElement>(null);
  const inputs = useRef<Partial<Record<TermField, HTMLInputElement | null>>>(
    {},
  );

  const isDirty =
    values.name !== initialValues.name ||
    values.startsOn !== initialValues.startsOn ||
    values.endsOn !== initialValues.endsOn ||
    values.confirmationRequired !== initialValues.confirmationRequired ||
    values.timeOverlapRule !== initialValues.timeOverlapRule ||
    values.sameSubjectRule !== initialValues.sameSubjectRule ||
    values.maxApplications !== initialValues.maxApplications;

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
      form: null,
    }));
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) {
      return;
    }
    save.mutate(values);
  };

  const status = editing ? termStatus(editing) : null;

  return (
    <ModalDialog
      open
      size="md"
      title={editing ? "학기 고치기" : "새 학기 등록"}
      subtitle={
        editing
          ? `${editing.name} 설정과 신청 규칙을 바꿉니다.`
          : "새 학기 이름, 운영 기간, 신청 규칙을 입력해 주세요."
      }
      isDirty={isDirty}
      busy={busy}
      initialFocusRef={nameInputRef}
      onClose={onCancel}
      cancelLabel="취소"
      footerLeft={
        editing && status ? (
          <>
            <StatusPill tone={STATUS_TONES[status]}>
              {`현재 상태: ${TERM_STATUS_LABELS[status]}`}
            </StatusPill>
            <Button
              size="sm"
              variant="danger"
              disabled={busy}
              onClick={() => setConfirmingDelete(true)}
            >
              학기 삭제
            </Button>
          </>
        ) : undefined
      }
      footer={
        <Button
          type="submit"
          form={formId}
          variant="primary"
          busy={save.isPending}
          busyLabel={editing ? "저장하는 중…" : "등록하는 중…"}
          disabled={remove.isPending}
        >
          {editing ? "학기 저장" : "학기 등록"}
        </Button>
      }
    >
      <form id={formId} className={styles.form} onSubmit={submit} noValidate>
        <TermFormFields
          values={values}
          errors={errors}
          disabled={busy}
          onFieldRef={(field, element) => {
            inputs.current[field] = element;
            if (field === "name") {
              nameInputRef.current = element;
            }
          }}
          onChangeField={change}
          onChangeBoolean={(field, checked) =>
            setValues((current) => ({ ...current, [field]: checked }))
          }
        />

        {errors.form && <NoticeBanner tone="error" message={errors.form} />}
      </form>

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
    </ModalDialog>
  );
}
