import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { pickBackupFile } from "../../../api/appCommands";
import type { BackupResponse } from "../../../api/generated/BackupResponse";
import type { RestorePreviewResponse } from "../../../api/generated/RestorePreviewResponse";
import { pickFolder } from "../../../api/pickFolder";
import { useToast } from "../../../components/overlay/useToast";
import { Card } from "../../../components/surface/Card";
import {
  DataTable,
  type DataTableColumn,
} from "../../../components/surface/DataTable";
import listStyles from "../../../components/surface/ListCard.module.css";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { StatusPill } from "../../../components/ui/StatusPill";
import { formatHostDateTime } from "../../../lib/dates";
import { HandoverDialog } from "../../gate/handover";
import {
  createBackup,
  listBackups,
  previewRestore,
  setSecondLocation,
  type RestoreSource,
} from "./api";
import {
  BACKUP_KIND_LABELS,
  backupCreatedToast,
  formatSize,
  kindText,
  restoreOutcomeText,
  secondLocationToast,
  secondLocationWarning,
} from "./backupData";
import styles from "./BackupPanel.module.css";
import { RestoreDialog } from "./RestoreDialog";

const QUERY_KEY = ["backups"] as const;
const BACKUP_CREATE_ERROR_KEY = "backup:create";
const BACKUP_SECOND_ERROR_KEY = "backup:second-location";
const BACKUP_PREVIEW_ERROR_KEY = "backup:preview";

/**
 * 백업 탭(ADR 0011). 관리자에게만 보인다.
 *
 * 백업 목록·지금 백업·복원, 두 번째 위치 카드, 분리된 위험 영역(호스트 넘기기, BR-H1)으로 나눈다.
 */
export function BackupPanel() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [restoring, setRestoring] = useState<{
    source: RestoreSource;
    preview: RestorePreviewResponse;
  } | null>(null);
  const [handingOver, setHandingOver] = useState(false);
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: listBackups,
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: QUERY_KEY });

  const backupNow = useMutation({
    mutationFn: createBackup,
    onMutate: () => {
      toast.dismissByKey(BACKUP_CREATE_ERROR_KEY);
    },
    onSuccess: async (created) => {
      toast.ok(backupCreatedToast(created.takenAt));
      await refresh();
    },
    onError: (failure) => {
      toast.error(
        { title: "백업 실패", detail: failure.message },
        { dedupeKey: BACKUP_CREATE_ERROR_KEY },
      );
    },
  });

  const changeSecond = useMutation({
    mutationFn: async (turnOn: boolean) => {
      if (!turnOn) {
        return setSecondLocation(null);
      }
      const path = await pickFolder();
      // 폴더 고르기 창을 닫았으면 바꾸지 않는다
      return path === null ? null : setSecondLocation(path);
    },
    onMutate: () => {
      toast.dismissByKey(BACKUP_SECOND_ERROR_KEY);
    },
    onSuccess: async (changed) => {
      if (changed === null) {
        return;
      }
      toast.ok(secondLocationToast(changed.path !== null));
      await refresh();
    },
    onError: (failure) => {
      toast.error(
        { title: "두 번째 위치 변경 실패", detail: failure.message },
        { dedupeKey: BACKUP_SECOND_ERROR_KEY },
      );
    },
  });

  const preview = useMutation({
    mutationFn: async (source: RestoreSource | "pick") => {
      if (source !== "pick") {
        return { source, preview: await previewRestore(source) };
      }
      const path = await pickBackupFile();
      // 파일 고르기 창을 닫았으면 하지 않는다
      if (path === null) {
        return null;
      }
      const picked: RestoreSource = { path };
      return { source: picked, preview: await previewRestore(picked) };
    },
    onMutate: () => {
      toast.dismissByKey(BACKUP_PREVIEW_ERROR_KEY);
    },
    onSuccess: (found) => {
      if (found !== null) {
        setRestoring(found);
      }
    },
    onError: (failure) => {
      toast.error(
        { title: "백업 확인 실패", detail: failure.message },
        { dedupeKey: BACKUP_PREVIEW_ERROR_KEY },
      );
    },
  });

  if (isPending) {
    return <NoticeBanner message="백업 목록을 불러오는 중입니다…" />;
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

  const second = data.secondLocation;
  const secondWarning = secondLocationWarning(second, new Date());
  // 두 번째 위치를 바꿀 수 있는 PC가 호스트다. 복원도 호스트에서만 한다
  const onHost = second.changeable;
  const busy =
    backupNow.isPending || changeSecond.isPending || preview.isPending;

  const latestBackup = data.items[0] ?? null;

  const columns: DataTableColumn<BackupResponse>[] = [
    {
      key: "takenAt",
      header: "만든 시각",
      width: "30%",
      isRowHeader: true,
      render: (item) => (
        <span className={`${styles.nowrapCell} ${listStyles.primaryCell}`}>
          {formatHostDateTime(item.takenAt)}
        </span>
      ),
    },
    {
      key: "kind",
      header: "종류",
      width: "30%",
      render: (item) => (
        <span
          className={
            item.kind === "manual" ? styles.manualKind : listStyles.mutedCell
          }
        >
          {kindText(item)}
        </span>
      ),
    },
    {
      key: "size",
      header: "크기",
      width: "16%",
      render: (item) => (
        <span className={styles.nowrapCell}>{formatSize(item.size)}</span>
      ),
    },
  ];

  if (onHost) {
    columns.push({
      key: "actions",
      header: "",
      width: "176px",
      align: "right",
      isAction: true,
      render: (item) => (
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          aria-label={`${formatHostDateTime(item.takenAt)} ${kindText(item)} 백업으로 복원`}
          onClick={() => {
            preview.mutate({ fileName: item.fileName });
          }}
        >
          이 백업으로 복원
        </Button>
      ),
    });
  }

  return (
    <div className={styles.panel}>
      {data.lastRestore !== null && (
        <NoticeBanner
          tone={data.lastRestore.restored ? "neutral" : "error"}
          message={restoreOutcomeText(data.lastRestore)}
        />
      )}
      {data.lastFailure !== null && (
        <NoticeBanner
          tone="error"
          message={`${formatHostDateTime(data.lastFailure.at)} ${BACKUP_KIND_LABELS[data.lastFailure.kind]} 백업에 실패했습니다. 디스크 공간이 남아 있는지 확인해 주세요.`}
        />
      )}
      {secondWarning !== null && (
        <NoticeBanner tone="error" message={secondWarning} />
      )}

      <Card padding="none">
        <div className={styles.toolbar}>
          <div className={styles.headingGroup}>
            <h2 className={styles.title}>백업 목록</h2>
            {data.lastFailure !== null ? (
              <p className={styles.statusBad}>
                최근 {BACKUP_KIND_LABELS[data.lastFailure.kind]} 백업에
                실패했습니다.
              </p>
            ) : latestBackup !== null ? (
              <p className={styles.statusOk}>
                {`자동 백업 정상 · 최근 백업: ${formatHostDateTime(latestBackup.takenAt)} (${formatSize(latestBackup.size)})`}
              </p>
            ) : (
              <p className={styles.muted}>저장된 백업이 아직 없습니다.</p>
            )}
          </div>
          <div className={styles.actions}>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => void refetch()}
            >
              새로고침
            </Button>
            {onHost && (
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  preview.mutate("pick");
                }}
              >
                파일에서 복원
              </Button>
            )}
            <Button
              variant="primary"
              busy={backupNow.isPending}
              busyLabel="백업하는 중…"
              disabled={changeSecond.isPending || preview.isPending}
              onClick={() => {
                backupNow.mutate();
              }}
            >
              지금 백업 만들기
            </Button>
          </div>
        </div>

        <div className={listStyles.tableWrap}>
          <div className={listStyles.tableBox}>
            <DataTable
              caption="백업 목록"
              columns={columns}
              rows={data.items}
              getRowKey={(item) => item.fileName}
              emptyMessage="저장된 백업이 없습니다."
            />
          </div>
        </div>
      </Card>

      <div className={styles.bottomGrid}>
        <Card>
          <div className={styles.bottomCardHeader}>
            <h2 className={styles.bottomCardTitle}>
              두 번째 위치 (외장 드라이브)
            </h2>
            {second.changeable && (
              <div className={styles.actions}>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => changeSecond.mutate(true)}
                >
                  {second.path === null ? "폴더 고르기" : "위치 바꾸기"}
                </Button>
                {second.path !== null && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => changeSecond.mutate(false)}
                  >
                    끄기
                  </Button>
                )}
              </div>
            )}
          </div>
          <div className={styles.secondBody}>
            {second.path !== null ? (
              <>
                <p className={styles.path}>{second.path}</p>
                <div className={styles.secondStatus}>
                  <StatusPill tone={second.reachable ? "ok" : "bad"}>
                    {second.reachable ? "연결됨" : "폴더를 찾을 수 없음"}
                  </StatusPill>
                  <p className={styles.muted}>
                    마지막 복사:{" "}
                    {second.lastCopiedAt === null
                      ? "없음"
                      : formatHostDateTime(second.lastCopiedAt)}
                  </p>
                </div>
                <p className={styles.muted}>
                  자동 백업 시 외장 드라이브에도 함께 저장합니다.
                </p>
              </>
            ) : (
              <>
                <div className={styles.secondStatus}>
                  <StatusPill tone="neutral">꺼져 있음</StatusPill>
                </div>
                <p className={styles.muted}>
                  하루 한 번 백업을 외장 드라이브나 다른 디스크의 폴더에도 한 부
                  더 둡니다.
                </p>
              </>
            )}
            {!second.changeable && (
              <p className={styles.muted}>
                두 번째 위치는 호스트 PC에서만 바꿀 수 있습니다.
              </p>
            )}
          </div>
        </Card>

        <Card>
          <div className={styles.bottomCardHeader}>
            <h2 className={styles.bottomCardTitle}>호스트 넘기기</h2>
            {onHost && (
              <Button
                size="sm"
                variant="danger"
                disabled={busy}
                onClick={() => {
                  setHandingOver(true);
                }}
              >
                호스트 넘기기
              </Button>
            )}
          </div>
          <div className={styles.secondBody}>
            <p className={styles.muted}>
              주 PC를 교체할 때 승인된 다른 기기로 데이터와 호스트 역할을
              안전하게 옮깁니다. 옮긴 뒤 이 PC는 접속 PC로 바뀝니다.
            </p>
            {!onHost && (
              <p className={styles.muted}>
                복원과 호스트 넘기기는 호스트 PC에서만 할 수 있습니다.
              </p>
            )}
          </div>
        </Card>
      </div>

      {handingOver && <HandoverDialog onCancel={() => setHandingOver(false)} />}
      {restoring !== null && (
        <RestoreDialog
          source={restoring.source}
          preview={restoring.preview}
          onCancel={() => setRestoring(null)}
        />
      )}
    </div>
  );
}
