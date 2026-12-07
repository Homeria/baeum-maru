import { useId, useRef, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { NO_FORM_ERRORS, formErrorsFrom } from "../api/formErrors";
import type { SetupStatusResponse } from "../api/generated/SetupStatusResponse";
import { ModalDialog } from "../components/overlay/ModalDialog";
import { NoticeBanner } from "../components/surface/NoticeBanner";
import { Button } from "../components/ui/Button";
import { TextField } from "../components/ui/TextField";
import { updateOrganization } from "../features/gate/auth";
import styles from "./OrganizationNameDialog.module.css";

const ORG_FIELDS = ["organizationName"] as const;

function EditIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M13.75 3.75L16.25 6.25L7.5 15H5V12.5L13.75 3.75Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** {@link OrganizationEditButton}의 속성. */
export interface OrganizationEditButtonProps {
  /** 현재 기관 이름. 없으면 "기관 이름 넣기" 버튼을 보여 준다. */
  organizationName?: string | null;
  onClick: () => void;
}

/** 왼쪽 메뉴 맨 위 기관 이름 옆의 관리자 전용 수정 버튼. */
export function OrganizationEditButton({
  organizationName,
  onClick,
}: OrganizationEditButtonProps) {
  if (organizationName) {
    return (
      <button
        type="button"
        className={styles.iconButton}
        aria-label="기관 이름 고치기"
        title="기관 이름 고치기"
        onClick={onClick}
      >
        <EditIcon />
      </button>
    );
  }
  return (
    <button type="button" className={styles.setButton} onClick={onClick}>
      <EditIcon />
      기관 이름 넣기
    </button>
  );
}

/** {@link OrganizationNameDialog}의 속성. */
export interface OrganizationNameDialogProps {
  initialName: string;
  isFirstSet: boolean;
  onClose: () => void;
}

/** 기관 이름을 고치거나 처음 넣는 관리자 전용 모달 대화상자(BR-O1). */
export function OrganizationNameDialog({
  initialName,
  isFirstSet,
  onClose,
}: OrganizationNameDialogProps) {
  const formId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const [value, setValue] = useState(initialName);
  const [errors, setErrors] = useState(
    NO_FORM_ERRORS as ReturnType<typeof formErrorsFrom<"organizationName">>,
  );

  const save = useMutation({
    mutationFn: (organizationName: string) =>
      updateOrganization({ organizationName }),
    onSuccess: (response) => {
      queryClient.setQueryData<SetupStatusResponse>(
        ["setupStatus"],
        (previous) => ({
          needed: previous?.needed ?? false,
          organizationName: response.organizationName,
        }),
      );
      onClose();
    },
    onError: (error) => {
      setErrors(formErrorsFrom(error, ORG_FIELDS));
      inputRef.current?.focus();
    },
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (save.isPending) {
      return;
    }
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      setErrors({
        fields: { organizationName: "기관 이름을 입력해 주세요" },
        form: null,
      });
      inputRef.current?.focus();
      return;
    }
    if (trimmed.length > 40) {
      setErrors({
        fields: { organizationName: "기관 이름은 40자 이하로 입력해 주세요" },
        form: null,
      });
      inputRef.current?.focus();
      return;
    }
    save.mutate(trimmed);
  };

  return (
    <ModalDialog
      open
      size="sm"
      title={isFirstSet ? "기관 이름 넣기" : "기관 이름 고치기"}
      subtitle="로그인 화면과 왼쪽 메뉴 위쪽에 보이는 이름입니다."
      isDirty={value !== initialName}
      busy={save.isPending}
      initialFocusRef={inputRef}
      onClose={onClose}
      cancelLabel="취소"
      footer={
        <Button
          type="submit"
          form={formId}
          variant="primary"
          busy={save.isPending}
          busyLabel="저장하는 중…"
        >
          저장
        </Button>
      }
    >
      <form
        id={formId}
        className={styles.form}
        onSubmit={handleSubmit}
        noValidate
      >
        <TextField
          ref={inputRef}
          label="기관 이름"
          required
          autoComplete="off"
          maxLength={40}
          placeholder="예: 배움 문화센터"
          hint="1~40자. 앞뒤 공백은 자동으로 뺍니다."
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setErrors(NO_FORM_ERRORS);
          }}
          error={errors.fields.organizationName}
        />

        {errors.form && <NoticeBanner tone="error" message={errors.form} />}
      </form>
    </ModalDialog>
  );
}
