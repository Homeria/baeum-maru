import { useId, useRef, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { RoleCode } from "../../../api/generated/RoleCode";
import type { StaffResponse } from "../../../api/generated/StaffResponse";
import { NO_FORM_ERRORS } from "../../../api/formErrors";
import { ModalDialog } from "../../../components/overlay/ModalDialog";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { DateField } from "../../../components/ui/DateField";
import { TextField } from "../../../components/ui/TextField";
import type { ToastMessage } from "../../../lib/toastMessage";
import { pinConfirmError, ROLE_LABELS } from "../../gate/auth";
import { createStaff, updateStaff } from "./api";
import {
  EMPTY_STAFF_FORM,
  ROLE_DESCRIPTIONS,
  firstErrorField,
  staffCreatedToast,
  staffFormErrorsFrom,
  staffFormValuesFrom,
  staffStatusToggledToast,
  staffUpdatedToast,
  toCreateStaffRequest,
  toUpdateStaffRequest,
  type StaffField,
  type StaffFormErrors,
  type StaffFormValues,
} from "./staffFormData";
import styles from "./StaffPage.module.css";

const ROLES: readonly RoleCode[] = [
  "admin",
  "staff",
  "temp_staff",
  "read_only",
];

/** {@link StaffForm}의 속성. */
export interface StaffFormProps {
  /** 고칠 직원. 없으면 새 직원 등록. */
  editing?: StaffResponse;
  /** 저장이나 등록을 끝낸 뒤 대화상자를 닫으며 알림 문구를 넘긴다. */
  onSaved: (notice: ToastMessage) => void;
  /** 저장하지 않고 대화상자를 닫는다. */
  onClose: () => void;
  /** 고치는 중인 직원의 PIN 초기화 창을 연다. */
  onRequestPinReset?: () => void;
}

/**
 * 직원 등록과 고치기를 맡는 모달 대화상자.
 *
 * 등록할 때와 관리자가 아닌 직원을 관리자로 바꿀 때(BR-K4) 새 PIN을 넣는다. 고칠 때는 바닥
 * 왼쪽에서 사용 중지·다시 사용을 정하고, 직원은 지우지 않는다(BR-K6).
 */
export function StaffForm({
  editing,
  onSaved,
  onClose,
  onRequestPinReset,
}: StaffFormProps) {
  const formId = useId();
  const roleLabelId = useId();
  const roleGroupName = useId();
  const queryClient = useQueryClient();
  const [initialValues] = useState<StaffFormValues>(() =>
    editing ? staffFormValuesFrom(editing) : EMPTY_STAFF_FORM,
  );
  const [values, setValues] = useState<StaffFormValues>(() => initialValues);
  const [errors, setErrors] = useState<StaffFormErrors>(NO_FORM_ERRORS);
  const [confirmingDisable, setConfirmingDisable] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const cancelDisableRef = useRef<HTMLButtonElement>(null);
  const inputs = useRef<Partial<Record<StaffField, HTMLInputElement | null>>>(
    {},
  );

  const promotingToAdmin =
    editing !== undefined &&
    editing.role !== "admin" &&
    values.role === "admin";
  const needsPin = !editing || promotingToAdmin;

  const isDirty =
    values.name !== initialValues.name ||
    values.role !== initialValues.role ||
    values.validUntil !== initialValues.validUntil ||
    values.pin !== initialValues.pin ||
    values.pinConfirm !== initialValues.pinConfirm;

  const showErrors = (next: StaffFormErrors) => {
    setErrors(next);
    const field = firstErrorField(next.fields);
    if (field) {
      inputs.current[field]?.focus();
    }
  };

  const save = useMutation({
    mutationFn: (nextValues: StaffFormValues) =>
      editing
        ? updateStaff(
            editing.id,
            toUpdateStaffRequest(nextValues, editing.role),
          ).then(() => undefined)
        : createStaff(toCreateStaffRequest(nextValues)).then(() => undefined),
    onSuccess: (_, nextValues) => {
      void queryClient.invalidateQueries({ queryKey: ["staff"] });
      void queryClient.invalidateQueries({ queryKey: ["loginStaff"] });
      setErrors(NO_FORM_ERRORS);
      onSaved(
        editing
          ? staffUpdatedToast(initialValues, nextValues)
          : staffCreatedToast(nextValues),
      );
    },
    onError: (error) => showErrors(staffFormErrorsFrom(error)),
  });

  const toggleDisabled = useMutation({
    mutationFn: () => {
      if (!editing) {
        return Promise.reject(new Error("고칠 직원이 없습니다"));
      }
      const nextDisabled = !editing.disabled;
      return updateStaff(
        editing.id,
        toUpdateStaffRequest(
          {
            ...staffFormValuesFrom(editing),
            disabled: nextDisabled,
          },
          editing.role,
        ),
      );
    },
    onSuccess: (saved) => {
      setConfirmingDisable(false);
      void queryClient.invalidateQueries({ queryKey: ["staff"] });
      void queryClient.invalidateQueries({ queryKey: ["loginStaff"] });
      onSaved(staffStatusToggledToast(saved));
    },
    onError: (error) => {
      setConfirmingDisable(false);
      showErrors(staffFormErrorsFrom(error));
    },
  });

  const busy = save.isPending || toggleDisabled.isPending;

  const change = <F extends StaffField>(
    field: F,
    value: StaffFormValues[F],
  ) => {
    setValues((current) => {
      const next = { ...current, [field]: value };
      if (field === "role" && editing && value !== "admin") {
        next.pin = "";
        next.pinConfirm = "";
      }
      return next;
    });
    setErrors((current) => {
      const nextFields = { ...current.fields, [field]: undefined };
      if (field === "pin") {
        nextFields.pinConfirm = undefined;
      }
      if (field === "role" && editing && value !== "admin") {
        nextFields.pin = undefined;
        nextFields.pinConfirm = undefined;
      }
      return {
        ...current,
        fields: nextFields,
        form: null,
      };
    });
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) {
      return;
    }
    if (needsPin) {
      const mismatch = pinConfirmError(values.pin, values.pinConfirm);
      if (mismatch) {
        showErrors({ fields: { pinConfirm: mismatch }, form: null });
        return;
      }
    }
    save.mutate(values);
  };

  return (
    <ModalDialog
      open
      size="md"
      title={editing ? "직원 고치기" : "새 직원 등록"}
      isDirty={isDirty}
      busy={busy}
      initialFocusRef={nameInputRef}
      onClose={onClose}
      cancelLabel="취소"
      footerLeft={
        editing ? (
          <Button
            variant={editing.disabled ? "secondary" : "danger"}
            disabled={busy}
            onClick={() => setConfirmingDisable(true)}
          >
            {editing.disabled ? "다시 사용" : "사용 중지"}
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
          disabled={toggleDisabled.isPending}
        >
          {editing ? "직원 저장" : "직원 등록"}
        </Button>
      }
    >
      <form id={formId} className={styles.form} onSubmit={submit} noValidate>
        {editing?.locked && (
          <div className={styles.lockedBanner} role="alert">
            <p className={styles.lockedTitle}>
              PIN 5회 연속 틀림으로 잠긴 계정입니다.
            </p>
            <p className={styles.lockedDesc}>
              아래 &lsquo;PIN 초기화&rsquo;로 새 PIN을 정하면 잠금이 풀립니다.
            </p>
          </div>
        )}

        <div className={styles.twoCol}>
          <TextField
            ref={(element) => {
              inputs.current.name = element;
              nameInputRef.current = element;
            }}
            label="이름"
            required
            autoComplete="off"
            value={values.name}
            onChange={(event) => change("name", event.target.value)}
            error={errors.fields.name}
          />

          <DateField
            ref={(element) => {
              inputs.current.validUntil = element;
            }}
            label="유효기간"
            required={values.role === "temp_staff"}
            hint=""
            placeholder="2027-06-30"
            value={values.validUntil}
            onChange={(value) => change("validUntil", value)}
            error={errors.fields.validUntil}
          />
        </div>

        <div
          role="radiogroup"
          aria-labelledby={roleLabelId}
          className={styles.roleGroup}
        >
          <div className={styles.roleHeader}>
            <p id={roleLabelId} className={styles.roleLabel}>
              역할
            </p>
            <span className={styles.requiredMark} aria-hidden="true">
              *
            </span>
          </div>
          <div className={styles.roleOptions}>
            {ROLES.map((role, index) => {
              const selected = values.role === role;
              return (
                <label
                  key={role}
                  className={[
                    styles.roleOption,
                    selected ? styles.roleOptionSelected : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <input
                    ref={
                      index === 0
                        ? (element) => {
                            inputs.current.role = element;
                          }
                        : undefined
                    }
                    type="radio"
                    name={roleGroupName}
                    value={role}
                    checked={selected}
                    disabled={busy}
                    className={styles.roleInput}
                    onChange={() => change("role", role)}
                  />
                  {ROLE_LABELS[role]}
                </label>
              );
            })}
          </div>
          <p className={styles.hint}>{ROLE_DESCRIPTIONS[values.role]}</p>
          {errors.fields.role && (
            <p className={styles.fieldError} role="alert">
              {errors.fields.role}
            </p>
          )}
        </div>

        {needsPin ? (
          <>
            {promotingToAdmin && (
              <p className={styles.hint}>
                관리자로 바꾸면 6자리 이상 새 PIN이 필요하고, 이 직원의 로그인은
                모두 끊깁니다.
              </p>
            )}
            <div className={styles.twoCol}>
              <TextField
                ref={(element) => {
                  inputs.current.pin = element;
                }}
                label={promotingToAdmin ? "새 PIN" : "PIN"}
                required
                hint={
                  promotingToAdmin
                    ? "숫자 6~8자리"
                    : "숫자 4~8자리(관리자 6자리 이상)"
                }
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={8}
                value={values.pin}
                onChange={(event) => change("pin", event.target.value)}
                error={errors.fields.pin}
              />

              <TextField
                ref={(element) => {
                  inputs.current.pinConfirm = element;
                }}
                label={promotingToAdmin ? "새 PIN 한 번 더" : "PIN 한 번 더"}
                required
                hint="위 PIN을 다시 입력해 주세요"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={8}
                value={values.pinConfirm}
                onChange={(event) => change("pinConfirm", event.target.value)}
                error={errors.fields.pinConfirm}
              />
            </div>
          </>
        ) : (
          onRequestPinReset && (
            <div className={styles.pinBox}>
              <div className={styles.pinBoxText}>
                <p className={styles.pinBoxTitle}>PIN 관리</p>
                <p className={styles.pinBoxDesc}>
                  임시 PIN을 새로 정해 직원에게 전달합니다.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className={styles.pinResetButton}
                disabled={busy}
                onClick={onRequestPinReset}
              >
                PIN 초기화
              </Button>
            </div>
          )
        )}

        {errors.form && <NoticeBanner tone="error" message={errors.form} />}
      </form>

      <ModalDialog
        open={Boolean(editing && confirmingDisable)}
        size="sm"
        title={
          editing?.disabled
            ? `${editing.name} 계정을 다시 사용할까요?`
            : `${editing?.name ?? ""} 계정을 사용 중지할까요?`
        }
        busy={toggleDisabled.isPending}
        initialFocusRef={cancelDisableRef}
        onClose={() => setConfirmingDisable(false)}
        footer={
          <>
            <Button
              ref={cancelDisableRef}
              variant="secondary"
              disabled={toggleDisabled.isPending}
              onClick={() => setConfirmingDisable(false)}
            >
              취소
            </Button>
            <Button
              variant={editing?.disabled ? "primary" : "dangerSolid"}
              busy={toggleDisabled.isPending}
              busyLabel="바꾸는 중…"
              onClick={() => toggleDisabled.mutate()}
            >
              {editing?.disabled ? "다시 사용" : "사용 중지"}
            </Button>
          </>
        }
      >
        <p className={styles.confirmText}>
          {editing?.disabled
            ? "다시 로그인할 수 있게 됩니다."
            : "사용 중지하면 이 직원은 로그인할 수 없습니다. 기록 보존을 위해 계정은 삭제하지 않고 보관합니다."}
        </p>
      </ModalDialog>
    </ModalDialog>
  );
}
