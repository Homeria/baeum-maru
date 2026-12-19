import { useId, useRef, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { MemberListItem } from "../../../api/generated/MemberListItem";
import { NO_FORM_ERRORS } from "../../../api/formErrors";
import { ModalDialog } from "../../../components/overlay/ModalDialog";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import type { ToastMessage } from "../../../lib/toastMessage";
import { useCan } from "../../gate/auth";
import { createMember, deleteMember, updateMember } from "./api";
import { MemberFields } from "./MemberFields";
import {
  EMPTY_MEMBER_FORM,
  firstErrorField,
  memberAddedToast,
  memberDeletedToast,
  memberFormErrorsFrom,
  memberFormValuesFrom,
  memberUpdatedToast,
  toMemberRequest,
  type MemberField,
  type MemberFormErrors,
  type MemberFormValues,
} from "./memberFormData";
import styles from "./MemberForm.module.css";

/** {@link MemberForm}의 속성. */
export interface MemberFormProps {
  /** 고칠 회원. 없으면 새 회원 추가. */
  editing?: MemberListItem;
  /** 저장이나 추가를 끝낸 뒤 대화상자를 닫으며 보여 줄 알림을 넘긴다. */
  onSaved: (notice: ToastMessage) => void;
  /** 회원을 삭제한 뒤 대화상자를 닫으며 보여 줄 알림을 넘긴다. */
  onDeleted?: (notice: ToastMessage) => void;
  /** 저장하지 않고 대화상자를 닫는다. */
  onClose: () => void;
}

/** 회원 추가와 정보 고치기를 맡는 모달 대화상자. */
export function MemberForm({
  editing,
  onSaved,
  onDeleted,
  onClose,
}: MemberFormProps) {
  const formId = useId();
  const queryClient = useQueryClient();
  const [initialValues] = useState<MemberFormValues>(() =>
    editing ? memberFormValuesFrom(editing) : EMPTY_MEMBER_FORM,
  );
  const [values, setValues] = useState<MemberFormValues>(() => initialValues);
  const [errors, setErrors] = useState<MemberFormErrors>(NO_FORM_ERRORS);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const canDelete = useCan("deleteMembers");
  const memberNoInputRef = useRef<HTMLInputElement>(null);
  const cancelDeleteRef = useRef<HTMLButtonElement>(null);
  const inputs = useRef<Partial<Record<MemberField, HTMLInputElement | null>>>(
    {},
  );

  const isDirty =
    values.memberNo !== initialValues.memberNo ||
    values.name !== initialValues.name ||
    values.phoneNumber !== initialValues.phoneNumber ||
    values.birthDate !== initialValues.birthDate ||
    values.gender !== initialValues.gender;

  const showErrors = (error: unknown) => {
    const next = memberFormErrorsFrom(error);
    setErrors(next);
    const field = firstErrorField(next.fields);
    if (field) {
      inputs.current[field]?.focus();
    }
  };

  const save = useMutation({
    mutationFn: (nextValues: MemberFormValues) => {
      const request = toMemberRequest(nextValues);
      return editing
        ? updateMember(editing.id, request).then(() => undefined)
        : createMember(request).then(() => undefined);
    },
    onSuccess: (_, nextValues) => {
      void queryClient.invalidateQueries({ queryKey: ["members"] });
      setErrors(NO_FORM_ERRORS);
      onSaved(
        editing
          ? memberUpdatedToast(initialValues, nextValues)
          : memberAddedToast(nextValues),
      );
    },
    onError: showErrors,
  });

  const remove = useMutation({
    mutationFn: deleteMember,
    onSuccess: () => {
      setConfirmingDelete(false);
      // 목록만 새로 고침. 삭제한 회원 하나 보기를 다시 받으면 404가 남
      void queryClient.invalidateQueries({ queryKey: ["members", "search"] });
      if (editing) {
        (onDeleted ?? onSaved)(memberDeletedToast(editing));
      }
    },
    onError: (error) => {
      setConfirmingDelete(false);
      showErrors(error);
    },
  });

  const busy = save.isPending || remove.isPending;

  const change = (field: MemberField, value: string) => {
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
    <ModalDialog
      open
      size="md"
      title={editing ? "회원 고치기" : "새 회원 추가"}
      subtitle={editing ? editing.name : undefined}
      isDirty={isDirty}
      busy={busy}
      initialFocusRef={memberNoInputRef}
      onClose={onClose}
      cancelLabel="취소"
      footerLeft={
        editing && canDelete ? (
          <Button
            variant="danger"
            disabled={busy}
            onClick={() => setConfirmingDelete(true)}
          >
            회원 삭제
          </Button>
        ) : undefined
      }
      footer={
        <Button
          type="submit"
          form={formId}
          variant="primary"
          busy={save.isPending}
          busyLabel={editing ? "저장하는 중…" : "추가하는 중…"}
          disabled={remove.isPending}
        >
          {editing ? "회원 저장" : "회원 추가"}
        </Button>
      }
    >
      <form id={formId} className={styles.form} onSubmit={submit} noValidate>
        <MemberFields
          values={values}
          fieldErrors={errors.fields}
          disabled={busy}
          onChange={change}
          onInputRef={(field, element) => {
            inputs.current[field] = element;
            if (field === "memberNo") {
              memberNoInputRef.current = element;
            }
          }}
        />

        {editing && canDelete && (
          <p className={styles.deleteHint}>
            신청 기록이 없는 회원만 삭제할 수 있습니다.
          </p>
        )}

        {errors.form && <NoticeBanner tone="error" message={errors.form} />}
      </form>

      <ModalDialog
        open={Boolean(editing && confirmingDelete)}
        size="sm"
        title={`${editing?.name ?? ""}님을 삭제할까요?`}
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
              회원 삭제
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
