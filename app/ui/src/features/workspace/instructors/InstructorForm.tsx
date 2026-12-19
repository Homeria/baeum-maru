import { useId, useRef, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { InstructorResponse } from "../../../api/generated/InstructorResponse";
import { NO_FORM_ERRORS } from "../../../api/formErrors";
import { ModalDialog } from "../../../components/overlay/ModalDialog";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { TextField } from "../../../components/ui/TextField";
import type { ToastMessage } from "../../../lib/toastMessage";
import { createInstructor, deleteInstructor, updateInstructor } from "./api";
import {
  EMPTY_INSTRUCTOR_FORM,
  INSTRUCTOR_MEMO_MAX_LENGTH,
  firstErrorField,
  instructorCreatedToast,
  instructorDeletedToast,
  instructorFormErrorsFrom,
  instructorFormValuesFrom,
  instructorUpdatedToast,
  toInstructorRequest,
  type InstructorField,
  type InstructorFormErrors,
  type InstructorFormValues,
} from "./instructorFormData";
import styles from "./InstructorsPage.module.css";

/** {@link InstructorForm}의 속성. */
export interface InstructorFormProps {
  /** 고칠 강사. 없으면 새 강사 등록. */
  editing?: InstructorResponse;
  /** 저장이나 등록을 끝낸 뒤 대화상자를 닫으며 알림 문구를 넘긴다. */
  onSaved: (notice: ToastMessage) => void;
  /** 강사를 지운 뒤 대화상자를 닫으며 알림 문구를 넘긴다. */
  onDeleted?: (notice: ToastMessage) => void;
  /** 저장하지 않고 대화상자를 닫는다. */
  onClose: () => void;
}

/** 강사 등록과 고치기를 맡는 모달 대화상자(BR-I1, BR-I2). */
export function InstructorForm({
  editing,
  onSaved,
  onDeleted,
  onClose,
}: InstructorFormProps) {
  const formId = useId();
  const memoId = useId();
  const queryClient = useQueryClient();
  const [initialValues] = useState<InstructorFormValues>(() =>
    editing ? instructorFormValuesFrom(editing) : EMPTY_INSTRUCTOR_FORM,
  );
  const [values, setValues] = useState<InstructorFormValues>(
    () => initialValues,
  );
  const [errors, setErrors] = useState<InstructorFormErrors>(NO_FORM_ERRORS);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const cancelDeleteRef = useRef<HTMLButtonElement>(null);
  const inputs = useRef<Partial<Record<InstructorField, HTMLElement | null>>>(
    {},
  );

  const isDirty =
    values.name !== initialValues.name ||
    values.phone !== initialValues.phone ||
    values.memo !== initialValues.memo;

  const showErrors = (error: unknown) => {
    const next = instructorFormErrorsFrom(error);
    setErrors(next);
    const field = firstErrorField(next.fields);
    if (field) {
      inputs.current[field]?.focus();
    }
  };

  const save = useMutation({
    mutationFn: (nextValues: InstructorFormValues) => {
      const request = toInstructorRequest(nextValues);
      return editing
        ? updateInstructor(editing.id, request).then(() => undefined)
        : createInstructor(request).then(() => undefined);
    },
    onSuccess: (_, nextValues) => {
      void queryClient.invalidateQueries({ queryKey: ["instructors"] });
      if (editing) {
        void queryClient.invalidateQueries({ queryKey: ["courses"] });
      }
      setErrors(NO_FORM_ERRORS);
      onSaved(
        editing
          ? instructorUpdatedToast(initialValues, nextValues)
          : instructorCreatedToast(nextValues),
      );
    },
    onError: showErrors,
  });

  const remove = useMutation({
    mutationFn: deleteInstructor,
    onSuccess: () => {
      setConfirmingDelete(false);
      void queryClient.invalidateQueries({ queryKey: ["instructors"] });
      void queryClient.invalidateQueries({ queryKey: ["courses"] });
      if (editing) {
        (onDeleted ?? onSaved)(instructorDeletedToast(editing.name));
      }
    },
    onError: (error) => {
      setConfirmingDelete(false);
      showErrors(error);
    },
  });

  const busy = save.isPending || remove.isPending;

  const change = (field: InstructorField, value: string) => {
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

  const memoHintId = `${memoId}-hint`;
  const memoErrorId = errors.fields.memo ? `${memoId}-error` : undefined;
  const memoDescribedBy = [memoHintId, memoErrorId].filter(Boolean).join(" ");

  return (
    <ModalDialog
      open
      size="md"
      title={editing ? "강사 고치기" : "새 강사 등록"}
      subtitle={
        editing
          ? editing.name
          : "강사 이름, 휴대전화, 메모(선택)를 입력해 주세요."
      }
      isDirty={isDirty}
      busy={busy}
      initialFocusRef={nameInputRef}
      onClose={onClose}
      cancelLabel="취소"
      footerLeft={
        editing ? (
          <Button
            variant="danger"
            disabled={busy}
            onClick={() => setConfirmingDelete(true)}
          >
            강사 삭제
          </Button>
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
          {editing ? "강사 저장" : "강사 등록"}
        </Button>
      }
    >
      <form id={formId} className={styles.form} onSubmit={submit} noValidate>
        <TextField
          ref={(element) => {
            inputs.current.name = element;
            nameInputRef.current = element;
          }}
          label="이름"
          required
          autoComplete="off"
          maxLength={20}
          placeholder="예: 김강사"
          value={values.name}
          onChange={(event) => change("name", event.target.value)}
          error={errors.fields.name}
        />

        <TextField
          ref={(element) => {
            inputs.current.phone = element;
          }}
          label="휴대전화"
          required
          type="tel"
          inputMode="tel"
          autoComplete="off"
          placeholder="예: 010-1234-5678"
          hint="하이픈 없이 숫자만 입력해도 됩니다. 동명이인은 뒷자리 4개로 구분합니다."
          value={values.phone}
          onChange={(event) => change("phone", event.target.value)}
          error={errors.fields.phone}
        />

        <div className={styles.field}>
          <label htmlFor={memoId} className={styles.label}>
            메모
          </label>
          <p id={memoHintId} className={styles.hint}>
            선택 입력 ({INSTRUCTOR_MEMO_MAX_LENGTH}자까지). 담당 분야나 연락
            가능 시간 등을 적어 둘 수 있습니다.
          </p>
          <textarea
            ref={(element) => {
              inputs.current.memo = element;
            }}
            id={memoId}
            rows={3}
            maxLength={INSTRUCTOR_MEMO_MAX_LENGTH}
            aria-invalid={errors.fields.memo ? true : undefined}
            aria-describedby={memoDescribedBy}
            className={styles.textarea}
            placeholder="예: 수채화 전문, 화·목 오전 가능"
            value={values.memo}
            onChange={(event) => change("memo", event.target.value)}
          />
          {errors.fields.memo && (
            <p id={memoErrorId} className={styles.error} role="alert">
              {errors.fields.memo}
            </p>
          )}
        </div>

        {errors.form && <NoticeBanner tone="error" message={errors.form} />}
      </form>

      <ModalDialog
        open={Boolean(editing && confirmingDelete)}
        size="sm"
        title={`${editing?.name ?? ""} 강사를 삭제할까요?`}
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
