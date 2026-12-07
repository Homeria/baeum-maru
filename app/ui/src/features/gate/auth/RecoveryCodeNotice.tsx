import { useState } from "react";
import { APP_VERSION } from "../../../api/client";
import {
  SplitAuthLayout,
  type SplitAuthStep,
} from "../../../components/shell/SplitAuthLayout";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { Checkbox } from "../../../components/ui/Checkbox";
import { formatKoreanDate } from "../../../lib/dates";
import authStyles from "../../../components/shell/gateForm.module.css";

const SETUP_RECOVERY_STEPS: readonly SplitAuthStep[] = [
  { label: "기관·관리자 등록", status: "done" },
  { label: "복구 코드 보관", status: "current" },
  { label: "강의실 등록", status: "upcoming" },
  { label: "과목 등록", status: "upcoming" },
  { label: "우선 배정 사유 등록", status: "upcoming" },
];

const PIN_RECOVERY_STEPS: readonly SplitAuthStep[] = [
  { label: "복구 코드로 PIN 다시 정하기", status: "done" },
  { label: "새 복구 코드 보관", status: "current" },
];

/** {@link RecoveryCodeNotice}의 속성. */
export interface RecoveryCodeNoticeProps {
  /** 4자씩 끊은 복구 코드. 예: `K7QF-M2XA-9TRE-HW4C` */
  code: string;
  /** 처음 설정 중인지, PIN 복구 중인지. 기본값은 `"setup"`. */
  mode?: "setup" | "recovery";
  /** 직원이 적어 두었다고 확인했다. */
  onDone: () => void;
}

/**
 * 복구 코드를 한 번 보여 주고 인쇄·복사해 두라고 안내한다 (BR-K11, BR-K12).
 *
 * 코드는 다시 볼 수 없어서, 보관했다고 확인해야 다음으로 넘어간다.
 */
export function RecoveryCodeNotice({
  code,
  mode = "setup",
  onDone,
}: RecoveryCodeNoticeProps) {
  const [kept, setKept] = useState(false);
  const [copyMessage, setCopyMessage] = useState<{
    tone: "neutral" | "error";
    text: string;
  } | null>(null);
  const issuedOn = formatKoreanDate();
  const isSetup = mode === "setup";

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopyMessage({ tone: "neutral", text: "복구 코드를 복사했습니다." });
    } catch {
      setCopyMessage({
        tone: "error",
        text: "복사하지 못했습니다. 직접 적어 두거나 인쇄해 주세요.",
      });
    }
  };

  return (
    <SplitAuthLayout
      panelTitle={isSetup ? "초기 설정 (2 / 5)" : "PIN 복구"}
      panelDescription="PIN을 잊었을 때 쓸 복구 코드를 안전한 곳에 보관합니다."
      steps={isSetup ? SETUP_RECOVERY_STEPS : PIN_RECOVERY_STEPS}
      panelFooter={isSetup ? `호스트 PC · ${APP_VERSION}` : undefined}
      cardTitle="복구 코드를 보관해 주세요"
      cardSubtitle="관리자가 PIN을 잊었을 때 이 코드로 다시 정할 수 있습니다."
    >
      <section className={`${authStyles.stack} ${authStyles.sheet}`}>
        <div className={authStyles.codeBox}>
          <p className={authStyles.codeLabel}>
            일회용 복구 코드 (다시 볼 수 없음)
          </p>
          <p className={authStyles.codeValue} aria-label={`복구 코드 ${code}`}>
            {code}
          </p>
        </div>

        <p className={`${authStyles.hint} ${authStyles.printOnly}`}>
          만든 날: {issuedOn}. 한 번 쓰면 새 코드가 나오고 이 코드는 못 씁니다.
        </p>
        <ol className={`${authStyles.steps} ${authStyles.printOnly}`}>
          <li>로그인 화면에서 &quot;PIN을 잊었어요&quot;를 누릅니다.</li>
          <li>관리자 이름을 고르고 이 코드와 새 PIN을 넣습니다.</li>
        </ol>

        <div className={`${authStyles.stack} ${authStyles.noPrint}`}>
          <div className={authStyles.confirmBox}>
            <Checkbox
              label="복구 코드를 안전한 곳에 보관했습니다"
              checked={kept}
              onChange={(event) => setKept(event.target.checked)}
            />
          </div>

          {copyMessage && (
            <NoticeBanner tone={copyMessage.tone} message={copyMessage.text} />
          )}

          <div className={authStyles.actionsBetween}>
            <div className={authStyles.actionGroup}>
              <Button variant="secondary" onClick={() => void copyCode()}>
                복구 코드 복사
              </Button>
              <Button variant="secondary" onClick={() => window.print()}>
                인쇄
              </Button>
            </div>
            <Button variant="primary" disabled={!kept} onClick={onDone}>
              다음으로
            </Button>
          </div>
        </div>
      </section>
    </SplitAuthLayout>
  );
}
