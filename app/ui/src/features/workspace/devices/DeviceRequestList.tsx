import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { DeviceRequestResponse } from "../../../api/generated/DeviceRequestResponse";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { StatusPill } from "../../../components/ui/StatusPill";
import { TextField } from "../../../components/ui/TextField";
import type { ToastMessage } from "../../../lib/toastMessage";
import { approveDevice, listDeviceRequests, rejectDevice } from "./api";
import styles from "./devices.module.css";

function formatApprovalCode(code: string): string {
  const digits = code.replace(/\s+/g, "");
  if (digits.length === 6) {
    return `${digits.slice(0, 3)} ${digits.slice(3)}`;
  }
  return code;
}

/** {@link DeviceRequestList}의 속성. */
export interface DeviceRequestListProps {
  /** 앱이 알려 준 기다리는 요청 수. 바뀌면 목록을 다시 받는다. */
  openCount: number;
  /** 승인하거나 거절했다. */
  onDone: (notice: ToastMessage) => void;
}

/**
 * 기다리는 승인 요청(BR-K15). 관리자가 호스트 PC에서 본다.
 *
 * 요청이 있으면 눈에 띄는 승인 대기 배너로 띄워, 승인 번호를 견준 뒤 PIN으로 승인한다.
 */
export function DeviceRequestList({
  openCount,
  onDone,
}: DeviceRequestListProps) {
  const { data, isPending, isError, error, refetch } = useQuery({
    // 앱이 알려 준 수가 바뀌면 새로 받는다
    queryKey: ["deviceRequests", openCount],
    queryFn: listDeviceRequests,
  });

  if (isPending) {
    return <NoticeBanner message="승인 요청을 불러오는 중입니다…" />;
  }
  if (isError) {
    return (
      <NoticeBanner
        tone="error"
        message={error.message}
        actionLabel="다시 해 보기"
        onAction={() => void refetch()}
      />
    );
  }
  if (data.items.length === 0) {
    return null;
  }
  const totalCount = data.items.length;
  return (
    <ul className={styles.requests} aria-label="승인을 기다리는 기기">
      {data.items.map((request) => (
        <DeviceRequestItem
          key={request.id}
          request={request}
          totalCount={totalCount}
          onDone={onDone}
        />
      ))}
    </ul>
  );
}

function DeviceRequestItem({
  request,
  totalCount,
  onDone,
}: {
  request: DeviceRequestResponse;
  totalCount: number;
  onDone: (notice: ToastMessage) => void;
}) {
  const queryClient = useQueryClient();
  const [pin, setPin] = useState("");

  const refresh = async () => {
    await Promise.all(
      ["deviceRequests", "openDeviceRequestCount", "devices", "accessLogs"].map(
        (key) => queryClient.invalidateQueries({ queryKey: [key] }),
      ),
    );
  };

  const approve = useMutation({
    mutationFn: () => approveDevice(request.id, pin),
    onSuccess: async () => {
      onDone({ title: "기기 승인", detail: request.name });
      await refresh();
    },
    // 틀린 PIN은 지우고 다시 넣게
    onError: () => setPin(""),
  });
  const reject = useMutation({
    mutationFn: () => rejectDevice(request.id),
    onSuccess: async () => {
      onDone({ title: "기기 거절", detail: request.name });
      await refresh();
    },
  });
  const busy = approve.isPending || reject.isPending;
  const failure = approve.error ?? reject.error;

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!busy && pin !== "") {
      approve.mutate();
    }
  };

  return (
    <li className={styles.requestBanner}>
      <div className={styles.requestLeft}>
        <div className={styles.requestTop}>
          <StatusPill tone="turn">{`승인 대기 ${totalCount}대`}</StatusPill>
          <p className={styles.requestName}>{request.name}</p>
        </div>
        <div className={styles.codeRow}>
          <span className={styles.muted}>
            상대 화면의 승인 번호와 같은지 확인하세요. 다르면 거절해 주세요.
          </span>
          <p className={styles.code} aria-label="승인 번호">
            {formatApprovalCode(request.code)}
          </p>
        </div>
      </div>

      <form className={styles.approve} onSubmit={onSubmit} noValidate>
        <TextField
          label="관리자 PIN"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={8}
          value={pin}
          onChange={(event) => setPin(event.target.value)}
          className={styles.pinField}
        />
        <Button
          variant="danger"
          disabled={busy}
          onClick={() => reject.mutate()}
        >
          거절
        </Button>
        <Button
          type="submit"
          variant="primary"
          busy={approve.isPending}
          busyLabel="승인하는 중…"
          disabled={reject.isPending || pin === ""}
        >
          기기 승인
        </Button>
      </form>
      {failure && (
        <div className={styles.requestError}>
          <NoticeBanner tone="error" message={failure.message} />
        </div>
      )}
    </li>
  );
}
