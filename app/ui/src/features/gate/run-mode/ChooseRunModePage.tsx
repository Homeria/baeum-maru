import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { APP_VERSION } from "../../../api/client";
import { chooseRunMode } from "../../../api/runMode";
import { SplitAuthLayout } from "../../../components/shell/SplitAuthLayout";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import authStyles from "../../../components/shell/gateForm.module.css";
import { TakeOverPage } from "../handover";
import type { ChoosableRunMode } from "./ChangeRunModeDialog";
import runModeStyles from "./runMode.module.css";

/** 처음 켤 때 고르는 것. 넘겨받기는 실행 모드가 아니라 호스트로 시작하는 다른 길이다(BR-H3). */
type Choice = ChoosableRunMode | "take_over";

/** 고를 수 있는 것과 설명. */
const OPTIONS: readonly { mode: Choice; title: string; body: string }[] = [
  {
    mode: "host",
    title: "이 PC를 호스트로 시작하기",
    body: "회원·강좌·신청 데이터를 이 PC에 저장하고 다른 PC의 접속을 받습니다.",
  },
  {
    mode: "remote",
    title: "다른 PC의 호스트에 접속하기",
    body: "이미 켜져 있는 호스트 PC의 주소를 넣고 승인받아 함께 사용합니다.",
  },
  {
    mode: "take_over",
    title: "넘기기 파일로 새 호스트 시작하기",
    body: "기존 호스트 PC에서 내보낸 넘기기 파일을 불러와 데이터를 이어받습니다.",
  },
];

/**
 * 처음 켤 때 실행 모드를 고른다(ADR 0021).
 *
 * 고르면 앱이 기억하고 다시 켜진다. 다음부터는 묻지 않는다.
 */
export function ChooseRunModePage() {
  const [mode, setMode] = useState<Choice | null>(null);
  const [missing, setMissing] = useState(false);
  const [takingOver, setTakingOver] = useState(false);
  const submit = useMutation({ mutationFn: chooseRunMode });

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submit.isPending) {
      return;
    }
    if (mode === null) {
      setMissing(true);
      return;
    }
    if (mode === "take_over") {
      setTakingOver(true);
      return;
    }
    submit.mutate(mode);
  };

  if (takingOver) {
    return <TakeOverPage onBack={() => setTakingOver(false)} />;
  }

  return (
    <SplitAuthLayout
      panelTitle="실행 모드"
      panelDescription="기관에 호스트 PC는 한 대만 둡니다. 다른 PC는 접속 PC로 연결해 함께 씁니다."
      panelFooter={`배움마루 · ${APP_VERSION}`}
      cardTitle="실행 모드 고르기"
      cardSubtitle="처음 한 번만 고르면 다음에 켤 때 바로 이어집니다."
      cardWidth="lg"
    >
      <form className={authStyles.form} onSubmit={onSubmit} noValidate>
        <fieldset
          className={authStyles.fieldset}
          aria-invalid={missing || undefined}
          aria-describedby={missing ? "run-mode-error" : undefined}
        >
          <legend className="visually-hidden">실행 모드 고르기</legend>
          <div className={runModeStyles.options}>
            {OPTIONS.map((option) => (
              <label key={option.mode} className={runModeStyles.option}>
                <input
                  type="radio"
                  name="run-mode"
                  value={option.mode}
                  checked={mode === option.mode}
                  onChange={() => {
                    setMode(option.mode);
                    setMissing(false);
                  }}
                />
                <span className={runModeStyles.optionTitle}>
                  {option.title}
                </span>
                <span className={runModeStyles.optionBody}>{option.body}</span>
              </label>
            ))}
          </div>
          {missing && (
            <p
              id="run-mode-error"
              className={authStyles.fieldError}
              role="alert"
            >
              하나를 골라 주세요
            </p>
          )}
        </fieldset>

        {submit.isError && (
          <NoticeBanner tone="error" message={submit.error.message} />
        )}

        <div className={authStyles.actions}>
          <Button
            type="submit"
            variant="primary"
            busy={submit.isPending}
            busyLabel="준비하는 중…"
          >
            이렇게 시작
          </Button>
        </div>
      </form>
    </SplitAuthLayout>
  );
}
