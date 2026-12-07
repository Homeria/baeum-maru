import { useId, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { NO_FORM_ERRORS, formErrorsFrom } from "../../../api/formErrors";
import type { SetupStatusResponse } from "../../../api/generated/SetupStatusResponse";
import { ModalDialog } from "../../../components/overlay/ModalDialog";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { TextField } from "../../../components/ui/TextField";
import { fetchSetupStatus, updateOrganization, useCan } from "../../gate/auth";
import styles from "./OrganizationNameControl.module.css";

const ORG_FIELDS = ["organizationName"] as const;

/** {@link OrganizationNameControl}의 속성. */
export interface OrganizationNameControlProps {
  /** 기관 이름 저장을 마쳤을 때 상단 알림 문구를 넘긴다. */
  onSaved: (notice: string) => void;
}

/**
 * 기초 정보 탭 머리줄 우측의 관리자 전용 기관 이름 고치기(BR-O1).
 *
 * 관리자가 아니면 아무것도 그리지 않는다.
 */
export function OrganizationNameControl({
  onSaved,
}: OrganizationNameControlProps) {
  const canEdit = useCan("editOrganization");
  const status = useQuery({
    queryKey: ["setupStatus"],
    queryFn: fetchSetupStatus,
    enabled: canEdit,
  });
  const [open, setOpen] = useState(false);

  if (!canEdit) {
    return null;
  }

  const currentName = status.data?.organizationName ?? null;
  const buttonLabel = currentName ? "기관 이름 고치기" : "기관 이름 넣기";

  return (
    <div className={styles.bar}>
      <span className={styles.meta}>
        <span className={styles.label}>기관 이름</span>
        {currentName ? (
          <span className={styles.name} title={currentName}>
            {currentName}
          </span>
        ) : (
          <span className={styles.unset}>설정 안 됨</span>
        )}
      </span>
      <Button
        size="sm"
        variant="secondary"
        disabled={status.isPending}
        onClick={() => setOpen(true)}
      >
        {buttonLabel}
      </Button>

      {open && (
        <OrganizationNameDialog
          initialName={currentName ?? ""}
          isFirstSet={currentName === null}
          onSaved={(savedName) => {
            setOpen(false);
            onSaved(`기관 이름을 저장했습니다: ${savedName}`);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

interface OrganizationNameDialogProps {
  initialName: string;
  isFirstSet: boolean;
  onSaved: (savedName: string) => void;
  onClose: () => void;
}

function OrganizationNameDialog({
  initialName,
  isFirstSet,
  onSaved,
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
      onSaved(response.organizationName);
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
