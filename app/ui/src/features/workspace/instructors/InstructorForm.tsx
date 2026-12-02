import { useId, useRef, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { InstructorResponse } from "../../../api/generated/InstructorResponse";
import { NO_FORM_ERRORS } from "../../../components/form/formErrors";
import { Drawer } from "../../../components/overlay/Drawer";
import { ModalDialog } from "../../../components/overlay/ModalDialog";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { TextField } from "../../../components/ui/TextField";
import { createInstructor, deleteInstructor, updateInstructor } from "./api";
import {
  EMPTY_INSTRUCTOR_FORM,
  INSTRUCTOR_BIRTH_YEAR_MIN,
  firstErrorField,
  instructorFormErrorsFrom,
  instructorFormValuesFrom,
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
  /** 저장이나 등록을 끝낸 뒤 서랍을 닫으며 알림 문구를 넘긴다. */
  onSaved: (notice: string) => void;
  /** 강사를 지운 뒤 서랍을 닫으며 알림 문구를 넘긴다. */
  onDeleted?: (notice: string) => void;
  /** 저장하지 않고 서랍을 닫는다. */
  onClose: () => void;
}

/** 강사 등록과 고치기를 맡는 오른쪽 편집 서랍(BR-I1, BR-I2). */
export function InstructorForm({
  editing,
  onSaved,
  onDeleted,
  onClose,
}: InstructorFormProps) {
  const formId = useId();
  const queryClient = useQueryClient();
  const initialValues = editing
    ? instructorFormValuesFrom(editing)
    : EMPTY_INSTRUCTOR_FORM;
  const [values, setValues] = useState<InstructorFormValues>(
    () => initialValues,
  );
  const [errors, setErrors] = useState<InstructorFormErrors>(NO_FORM_ERRORS);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const cancelDeleteRef = useRef<HTMLButtonElement>(null);
  const inputs = useRef<
    Partial<Record<InstructorField, HTMLInputElement | null>>
  >({});

  const isDirty =
    values.name !== initialValues.name ||
    values.birthYear !== initialValues.birthYear;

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
        ? updateInstructor(editing.id, request).then((saved) => saved.name)
        : createInstructor(request).then(() => request.name.trim());
    },
    onSuccess: (name) => {
      void queryClient.invalidateQueries({ queryKey: ["instructors"] });
      if (editing) {
        void queryClient.invalidateQueries({ queryKey: ["courses"] });
      }
      setErrors(NO_FORM_ERRORS);
      onSaved(editing ? `저장했습니다: ${name}` : `등록했습니다: ${name}`);
    },
    onError: showErrors,
  });

  const remove = useMutation({
    mutationFn: deleteInstructor,
    onSuccess: () => {
      setConfirmingDelete(false);
      void queryClient.invalidateQueries({ queryKey: ["instructors"] });
      void queryClient.invalidateQueries({ queryKey: ["courses"] });
      (onDeleted ?? onSaved)(`지웠습니다: ${editing?.name ?? ""}`);
    },
    onError: (error) => {
      setConfirmingDelete(false);
      showErrors(error);
    },
  });

  const busy = save.isPending || remove.isPending;
  const maxBirthYear = new Date().getFullYear();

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

  return (
    <Drawer
      open
      title={editing ? "강사 고치기" : "새 강사 등록"}
      subtitle={
        editing ? editing.name : "강사 이름과 생년(선택)을 입력해 주세요"
      }
      isDirty={isDirty}
      busy={busy}
      onClose={onClose}
      cancelLabel="그만두기"
      footerLeft={
        editing ? (
          <Button
            variant="danger"
            disabled={busy}
            onClick={() => setConfirmingDelete(true)}
          >
            지우기
          </Button>
        ) : undefined
      }
      footerRight={
        <Button
          type="submit"
          form={formId}
          variant="primary"
          busy={save.isPending}
          busyLabel={editing ? "저장하는 중…" : "등록하는 중…"}
          disabled={remove.isPending}
        >
          {editing ? "저장" : "등록"}
        </Button>
      }
    >
      <form id={formId} className={styles.form} onSubmit={submit} noValidate>
        <TextField
          ref={(element) => {
            inputs.current.name = element;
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
            inputs.current.birthYear = element;
          }}
          label="생년"
          type="number"
          inputMode="numeric"
          min={INSTRUCTOR_BIRTH_YEAR_MIN}
          max={maxBirthYear}
          placeholder="예: 1965"
          hint={`선택 입력. 동명이인을 구분할 때 씁니다 (${INSTRUCTOR_BIRTH_YEAR_MIN}~${maxBirthYear}).`}
          value={values.birthYear}
          onChange={(event) => change("birthYear", event.target.value)}
          error={errors.fields.birthYear}
        />

        {errors.form && <NoticeBanner tone="error" message={errors.form} />}
      </form>

      <ModalDialog
        open={Boolean(editing && confirmingDelete)}
        size="sm"
        title={`${editing?.name ?? ""} 강사를 지울까요?`}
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
              그만두기
            </Button>
            <Button
              variant="dangerSolid"
              busy={remove.isPending}
              busyLabel="지우는 중…"
              onClick={() => {
                if (editing) {
                  remove.mutate(editing.id);
                }
              }}
            >
              지우기
            </Button>
          </>
        }
      >
        <p className={styles.confirmText}>
          지우면 되돌릴 수 없습니다. 계속할까요?
        </p>
      </ModalDialog>
    </Drawer>
  );
}
