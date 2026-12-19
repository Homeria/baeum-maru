import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { DeviceResponse } from "../../../api/generated/DeviceResponse";
import { ModalDialog } from "../../../components/overlay/ModalDialog";
import { useToast } from "../../../components/overlay/useToast";
import { Card } from "../../../components/surface/Card";
import {
  DataTable,
  type DataTableColumn,
} from "../../../components/surface/DataTable";
import listStyles from "../../../components/surface/ListCard.module.css";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { formatLocalDateTime } from "../../../lib/dates";
import type { ToastMessage } from "../../../lib/toastMessage";
import { useIsHostPc } from "../../gate/run-mode";
import { hostAddress, listDevices, revokeDevice } from "./api";
import { DeviceRequestList } from "./DeviceRequestList";
import styles from "./devices.module.css";
import { useOpenRequestCount } from "./useOpenRequestCount";

/**
 * 기기 탭(BR-K15, BR-K16). 관리자에게만 보인다.
 *
 * 호스트 PC에서는 접속 주소와 기다리는 승인 요청을 보여 준다. 승인된 기기 목록과 승인 취소는
 * 어느 PC에서나 한다.
 */
export function DevicePanel() {
  const toast = useToast();
  const host = useIsHostPc();
  const openCount = useOpenRequestCount(host);
  const notifyDone = (notice: ToastMessage) => toast.ok(notice);

  return (
    <div className={styles.panel}>
      {host ? (
        <>
          <HostAddress />
          <DeviceRequestList openCount={openCount} onDone={notifyDone} />
        </>
      ) : (
        <NoticeBanner message="새 기기 승인은 호스트 PC에서 합니다." />
      )}
      <ApprovedDevices onDone={notifyDone} />
    </div>
  );
}

function HostAddress() {
  const { data, isPending } = useQuery({
    queryKey: ["hostAddress"],
    queryFn: hostAddress,
  });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) {
      return;
    }
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function handleCopy() {
    if (!data || !navigator.clipboard?.writeText) {
      return;
    }
    try {
      await navigator.clipboard.writeText(data);
      setCopied(true);
    } catch {
      // 클립보드 권한이 없으면 조용히 무시한다
    }
  }

  return (
    <Card>
      <div className={styles.addressCard}>
        <div className={styles.addressBlock}>
          <p className={styles.addressLabel}>이 PC (호스트) 접속 주소</p>
          {isPending ? (
            <p className={styles.muted}>찾는 중입니다…</p>
          ) : data ? (
            <>
              <p className={styles.address}>{data}</p>
              <p className={styles.muted}>
                같은 내부망의 다른 PC에서 위 주소로 연결을 요청할 수 있습니다.
              </p>
            </>
          ) : (
            <p className={styles.muted}>
              주소를 찾지 못했습니다. 이 PC가 공유기에 연결되어 있는지 확인해
              주세요.
            </p>
          )}
        </div>
        {data && (
          <Button variant="secondary" onClick={() => void handleCopy()}>
            {copied ? "복사됨" : "주소 복사"}
          </Button>
        )}
      </div>
    </Card>
  );
}

function ApprovedDevices({
  onDone,
}: {
  onDone: (notice: ToastMessage) => void;
}) {
  const queryClient = useQueryClient();
  const [revoking, setRevoking] = useState<DeviceResponse | null>(null);
  const cancelRevokeRef = useRef<HTMLButtonElement>(null);
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ["devices"],
    queryFn: listDevices,
  });
  const revoke = useMutation({
    mutationFn: (device: DeviceResponse) => revokeDevice(device.id),
    onSuccess: async (_, device) => {
      setRevoking(null);
      onDone({ title: "기기 승인 취소", detail: device.name });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["devices"] }),
        queryClient.invalidateQueries({ queryKey: ["accessLogs"] }),
      ]);
    },
  });

  const columns: DataTableColumn<DeviceResponse>[] = [
    {
      key: "name",
      header: "기기 이름",
      width: "32%",
      isRowHeader: true,
      render: (device) => (
        <span className={listStyles.primaryCell}>{device.name}</span>
      ),
    },
    {
      key: "approvedAt",
      header: "승인한 시각",
      width: "220px",
      render: (device) => (
        <span className={`${styles.nowrapCell} ${listStyles.mutedCell}`}>
          {formatLocalDateTime(device.approvedAt)}
        </span>
      ),
    },
    {
      key: "approvedBy",
      header: "승인한 사람",
      width: "22%",
      render: (device) => (
        <span className={styles.nowrapCell}>{device.approvedBy}</span>
      ),
    },
    {
      key: "actions",
      header: "",
      width: "130px",
      align: "right",
      isAction: true,
      render: (device) => (
        <Button size="sm" variant="danger" onClick={() => setRevoking(device)}>
          승인 취소
        </Button>
      ),
    },
  ];

  return (
    <>
      <Card padding="none">
        <div className={styles.devicesHeader}>
          <h2 className={styles.devicesTitle}>
            {data ? `승인된 기기 (${data.items.length}대)` : "승인된 기기"}
          </h2>
          <p className={styles.muted}>
            더 이상 쓰지 않는 PC는 &lsquo;승인 취소&rsquo;로 접속을 막으세요.
          </p>
        </div>

        <div className={listStyles.tableWrap}>
          <div className={listStyles.tableBox}>
            <DataTable
              caption="승인된 기기 목록"
              columns={columns}
              rows={data?.items ?? []}
              getRowKey={(device) => device.id}
              loading={isPending}
              loadingText="승인된 기기를 불러오는 중입니다…"
              error={isError ? error.message : null}
              onRetry={() => void refetch()}
              emptyMessage="승인된 기기가 없습니다. 지금은 이 PC에서만 씁니다."
            />
          </div>
        </div>
      </Card>

      <ModalDialog
        open={revoking !== null}
        size="sm"
        title={`${revoking?.name ?? ""}의 승인을 취소할까요?`}
        busy={revoke.isPending}
        initialFocusRef={cancelRevokeRef}
        onClose={() => setRevoking(null)}
        footer={
          <>
            <Button
              ref={cancelRevokeRef}
              variant="secondary"
              disabled={revoke.isPending}
              onClick={() => setRevoking(null)}
            >
              취소
            </Button>
            <Button
              variant="dangerSolid"
              busy={revoke.isPending}
              busyLabel="취소하는 중…"
              onClick={() => {
                if (revoking) {
                  revoke.mutate(revoking);
                }
              }}
            >
              승인 취소
            </Button>
          </>
        }
      >
        <div className={styles.dialogBody}>
          <NoticeBanner
            tone="error"
            message="그 기기는 바로 배움마루를 쓸 수 없게 됩니다. 다시 쓰려면 승인을 새로 받아야 합니다."
          />
          {revoke.isError && (
            <NoticeBanner tone="error" message={revoke.error.message} />
          )}
        </div>
      </ModalDialog>
    </>
  );
}
