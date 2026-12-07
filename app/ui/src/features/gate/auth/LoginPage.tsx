import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HostError } from "../../../api/client";
import { NO_FORM_ERRORS } from "../../../api/formErrors";
import { SplitAuthLayout } from "../../../components/shell/SplitAuthLayout";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { TextField } from "../../../components/ui/TextField";
import { listLoginStaff, login } from "./api";
import authStyles from "../../../components/shell/gateForm.module.css";
import {
  groupByRole,
  loginFormErrorsFrom,
  toLoginRequest,
  type LoginFormErrors,
} from "./loginFormData";
import { ROLE_LABELS } from "./roles";

/** {@link LoginPage}의 속성. */
export interface LoginPageProps {
  /** 왼쪽 패널에 보여 줄 기관 이름. 없으면 배움마루만 보여 준다. */
  organizationName?: string | null;
  /** 왼쪽 패널 맨 아래에 둘 버전 문구(예: "호스트 PC · 0.1.0"). */
  panelFooter?: string;
  /** "PIN을 잊었어요 (복구 코드)"를 눌렀다. */
  onForgotPin: () => void;
  /** 카드 아래쪽에 둘 보조 링크(예: 실행 모드 바꾸기). */
  footer?: ReactNode;
}

/**
 * 로그인: 이름을 고르고 PIN을 넣는다 (BR-K1, BR-K2).
 *
 * 이름은 역할별로 줄을 나눠 보여 준다. 임시 직원이 많아도 찾기 쉽게.
 * 변경 알림은 로그인한 화면만 받으므로, 로그인 화면을 띄울 때 설정 상태를 다시 받는다.
 */
export function LoginPage({
  organizationName,
  panelFooter,
  onForgotPin,
  footer,
}: LoginPageProps) {
  const queryClient = useQueryClient();
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: ["setupStatus"] });
  }, [queryClient]);

  const staffList = useQuery({
    queryKey: ["loginStaff"],
    queryFn: listLoginStaff,
  });
  const [staffId, setStaffId] = useState<number | null>(null);
  const [pin, setPin] = useState("");
  const [errors, setErrors] = useState<LoginFormErrors>(NO_FORM_ERRORS);
  const pinInput = useRef<HTMLInputElement>(null);

  const submit = useMutation({
    mutationFn: login,
    onError: (error) => {
      setErrors(loginFormErrorsFrom(error));
      // 틀린 PIN은 지우고 다시 넣게
      setPin("");
      pinInput.current?.focus();
      // 그사이 사용 중지되었거나 없어진 직원은 목록에서 빠지게
      if (
        error instanceof HostError &&
        (error.code === "STAFF_NOT_FOUND" ||
          error.code === "ACCOUNT_UNAVAILABLE")
      ) {
        void queryClient.invalidateQueries({ queryKey: ["loginStaff"] });
      }
    },
  });

  const choose = (id: number) => {
    setStaffId(id);
    setErrors(NO_FORM_ERRORS);
    pinInput.current?.focus();
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submit.isPending) {
      return;
    }
    const request = toLoginRequest(staffId, pin);
    if ("fields" in request) {
      setErrors(request);
      return;
    }
    submit.mutate(request);
  };

  const items = staffList.data?.items ?? [];
  const staffError = errors.fields.staffId;
  const pinError = errors.fields.pin;

  return (
    <SplitAuthLayout
      organizationName={organizationName}
      panelTitle="직원 로그인"
      panelDescription="자리를 비울 때는 화면을 잠가 회원 개인정보를 보호합니다."
      panelFooter={panelFooter}
      cardTitle="로그인"
      cardSubtitle="로그인할 직원을 선택해 주세요."
      cardFooter={
        <div className={authStyles.loginFooterLinks}>
          <button
            type="button"
            className={authStyles.textLink}
            disabled={submit.isPending}
            onClick={onForgotPin}
          >
            PIN을 잊었어요 (복구 코드)
          </button>
          {footer}
        </div>
      }
    >
      {staffList.isPending ? (
        <NoticeBanner message="직원 목록을 불러오는 중…" />
      ) : staffList.isError ? (
        <NoticeBanner
          tone="error"
          message={staffList.error.message}
          actionLabel="다시 해 보기"
          onAction={() => void staffList.refetch()}
        />
      ) : (
        <form className={authStyles.form} onSubmit={onSubmit} noValidate>
          {items.length === 0 ? (
            <NoticeBanner
              tone="error"
              message="로그인할 수 있는 직원이 없습니다. 모든 계정이 사용 중지되었거나 유효기간이 지났습니다."
            />
          ) : (
            <fieldset
              className={authStyles.fieldset}
              aria-invalid={staffError !== undefined || undefined}
              aria-describedby={staffError ? "login-staff-error" : undefined}
            >
              <legend className="visually-hidden">직원 선택</legend>
              <div className={authStyles.roleRows}>
                {groupByRole(items).map((group) => (
                  <div
                    key={group.role}
                    role="group"
                    aria-labelledby={`login-role-${group.role}`}
                    className={authStyles.roleRow}
                  >
                    <p
                      id={`login-role-${group.role}`}
                      className={authStyles.roleRowLabel}
                    >
                      {ROLE_LABELS[group.role]}
                    </p>
                    <div className={authStyles.roleChips}>
                      {group.items.map((item) => (
                        <label key={item.id} className={authStyles.staffChip}>
                          <input
                            type="radio"
                            name="staff"
                            value={item.id}
                            className={authStyles.staffChipInput}
                            checked={staffId === item.id}
                            onChange={() => choose(item.id)}
                          />
                          {item.name}
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              {staffError && (
                <p
                  id="login-staff-error"
                  className={authStyles.fieldError}
                  role="alert"
                >
                  {staffError}
                </p>
              )}
            </fieldset>
          )}

          <TextField
            id="login-pin"
            ref={pinInput}
            label="PIN"
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            enterKeyHint="done"
            maxLength={8}
            value={pin}
            error={pinError}
            onChange={(event) => {
              setPin(event.target.value);
              setErrors((current) => ({
                ...current,
                fields: { ...current.fields, pin: undefined },
              }));
            }}
          />

          {errors.form && <NoticeBanner tone="error" message={errors.form} />}

          <div className={authStyles.fullActions}>
            <Button
              type="submit"
              variant="primary"
              disabled={items.length === 0}
              busy={submit.isPending}
              busyLabel="확인하는 중…"
            >
              로그인
            </Button>
          </div>
        </form>
      )}
    </SplitAuthLayout>
  );
}
