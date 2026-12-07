import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import authStyles from "../../../components/shell/gateForm.module.css";
import { approvalStatus } from "./approvalApi";

/** 승인 상태를 다시 묻는 간격. */
const CHECK_EVERY_MS = 3 * 1000;

/** 6자리 숫자 승인 번호를 3자리씩 띄어 읽기 쉽게 만든다. */
function formatApprovalCode(code: string): string {
  return /^\d{6}$/.test(code) ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}

/** 남은 초를 `M분 S초` 또는 `S초` 형태로 바꾼다. */
function formatRemainingSeconds(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return minutes > 0 ? `${minutes}분 ${rest}초` : `${rest}초`;
}

/** {@link WaitingApproval}의 속성. */
export interface WaitingApprovalProps {
  /** 이 PC가 받은 승인 번호. 앱이 기억하지 못했으면 `null`. */
  code: string | null;
  /** 허락·거절되었거나 5분이 지났다. */
  onChanged: () => void;
  /** 호스트 주소를 다시 입력하는 화면으로 돌아간다. */
  onEditAddress: () => void;
}

/** 승인 번호와 남은 시간을 보여 주고 관리자를 기다린다(BR-K15). 결과가 나오면 알린다. */
export function WaitingApproval({
  code,
  onChanged,
  onEditAddress,
}: WaitingApprovalProps) {
  const status = useQuery({
    queryKey: ["approvalStatus"],
    queryFn: approvalStatus,
    refetchInterval: CHECK_EVERY_MS,
    gcTime: 0,
  });
  const current = status.data?.status;
  const serverSeconds = status.data?.remainingSeconds ?? null;
  const serverUpdatedAt = status.dataUpdatedAt;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (current !== undefined && current !== "pending") {
      onChanged();
    }
  }, [current, onChanged]);

  useEffect(() => {
    if (serverSeconds === null || serverSeconds <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [serverSeconds]);

  const elapsedSeconds =
    serverUpdatedAt > 0
      ? Math.max(0, Math.floor((now - serverUpdatedAt) / 1000))
      : 0;
  const remaining =
    serverSeconds === null ? null : Math.max(0, serverSeconds - elapsedSeconds);

  return (
    <div className={authStyles.stack}>
      <div className={authStyles.approvalBox}>
        <p className={authStyles.approvalHint}>
          호스트 PC [기기·백업 &gt; 기기] 화면에 뜬 승인 번호와 아래 번호가
          같은지 확인해 주세요. 번호가 다르면 승인하지 말고 주소를 확인해
          주세요.
        </p>
        {code && (
          <p className={authStyles.approvalCode} aria-label="승인 번호">
            {formatApprovalCode(code)}
          </p>
        )}
        {remaining !== null && (
          <p className={authStyles.countdown}>
            남은 시간 {formatRemainingSeconds(remaining)} (5분 유효)
          </p>
        )}
      </div>

      <NoticeBanner message="승인을 기다리는 중…" />

      <div className={authStyles.actionsBetween}>
        <Button variant="secondary" onClick={onEditAddress}>
          주소 다시 넣기
        </Button>
        <Button
          variant="primary"
          busy={status.isFetching}
          busyLabel="확인하는 중…"
          onClick={() => void status.refetch()}
        >
          승인 상태 확인
        </Button>
      </div>
    </div>
  );
}
