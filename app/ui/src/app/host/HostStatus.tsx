import { APP_VERSION } from "../../api/client";
import { useIsHostPc } from "../../features/gate/run-mode";
import type { ChangeConnection } from "../changes/useChangeNotices";
import styles from "./HostStatus.module.css";
import { useHostVersion } from "./useHostVersion";

/** {@link HostStatus}의 속성. */
export interface HostStatusProps {
  /** 변경 알림 연결 상태. 끊겼으면 바로 연결 끊김을 보여 준다. */
  connection?: ChangeConnection;
}

/** 사이드바 상단: 호스트 연결 상태와 버전 한 줄 표시. */
export function HostStatus({ connection = "open" }: HostStatusProps) {
  const isHost = useIsHostPc();
  const { data, isPending, isError } = useHostVersion();

  let dotClass: string;
  let label: string;

  if (connection === "lost" || isError) {
    dotClass = styles.dotBad;
    label = "호스트 연결 끊김";
  } else if (isPending) {
    dotClass = styles.dotMuted;
    label = "호스트 확인 중";
  } else if (!data.compatible) {
    dotClass = styles.dotBad;
    label = `버전 불일치 · 앱 ${APP_VERSION} / 호스트 ${data.hostVersion}`;
  } else {
    dotClass = styles.dotOk;
    label = `${isHost ? "호스트 PC" : "호스트에 연결됨"} · ${data.hostVersion}`;
  }

  return (
    <div className={styles.status}>
      <span className={[styles.dot, dotClass].join(" ")} aria-hidden="true" />
      <span className={styles.label}>{label}</span>
    </div>
  );
}
