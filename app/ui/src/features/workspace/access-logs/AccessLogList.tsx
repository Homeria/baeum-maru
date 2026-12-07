import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { AccessLogResponse } from "../../../api/generated/AccessLogResponse";
import { Card } from "../../../components/surface/Card";
import {
  DataTable,
  type DataTableColumn,
} from "../../../components/surface/DataTable";
import listStyles from "../../../components/surface/ListCard.module.css";
import { Button } from "../../../components/ui/Button";
import { StatusPill } from "../../../components/ui/StatusPill";
import { formatLocalDateTime } from "../../../lib/dates";
import { ACCESS_EVENT_LABELS, accessEventTone } from "./accessLogData";
import { listAccessLogs } from "./api";
import styles from "./AccessLogList.module.css";

const PAGE_SIZE = 50;

/** 접속 기록(BR-K13). 최근 것부터 한 쪽에 50줄. 고치거나 지울 수 없다. */
export function AccessLogList() {
  const [page, setPage] = useState(1);
  const { data, isPending, isError, error, isPlaceholderData, refetch } =
    useQuery({
      queryKey: ["accessLogs", page],
      queryFn: () => listAccessLogs(page, PAGE_SIZE),
      placeholderData: keepPreviousData,
    });

  const lastPage = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  const columns: DataTableColumn<AccessLogResponse>[] = [
    {
      key: "occurredAt",
      header: "시각",
      width: "215px",
      isRowHeader: true,
      render: (item) => (
        <span className={`${styles.nowrapCell} ${listStyles.mutedCell}`}>
          {formatLocalDateTime(item.occurredAt)}
        </span>
      ),
    },
    {
      key: "staffName",
      header: "직원",
      width: "22%",
      render: (item) => (
        <span
          className={[
            styles.nowrapCell,
            item.staffName ? listStyles.primaryCell : listStyles.mutedCell,
          ].join(" ")}
        >
          {item.staffName ?? "(고른 직원 없음)"}
        </span>
      ),
    },
    {
      key: "event",
      header: "종류",
      width: "200px",
      render: (item) => (
        <span className={styles.nowrapCell}>
          <StatusPill tone={accessEventTone(item.event)}>
            {ACCESS_EVENT_LABELS[item.event]}
          </StatusPill>
        </span>
      ),
    },
    {
      key: "deviceName",
      header: "기기",
      render: (item) => item.deviceName ?? "호스트 PC",
    },
  ];

  return (
    <Card padding="none">
      <div className={listStyles.toolbar}>
        <p className={styles.toolbarHint}>
          최근 기록부터 한 쪽에 {PAGE_SIZE}건씩 표시합니다.
        </p>
        <div className={listStyles.toolbarRight}>
          {data && <p className={listStyles.count}>총 {data.total}건</p>}
          <Button size="sm" variant="secondary" onClick={() => void refetch()}>
            새로고침
          </Button>
        </div>
      </div>

      <div className={listStyles.tableWrap} aria-busy={isPlaceholderData}>
        <div className={listStyles.tableBox}>
          <DataTable
            caption="접속 기록 목록"
            columns={columns}
            rows={data?.items ?? []}
            getRowKey={(item) => item.id}
            loading={isPending}
            loadingText="접속 기록을 불러오는 중입니다…"
            error={isError ? error.message : null}
            onRetry={() => void refetch()}
            emptyMessage="접속 기록이 없습니다."
          />
        </div>
      </div>

      {data && data.total > 0 && (
        <div className={styles.footer}>
          <span className={styles.pageInfo}>
            {`${page} / ${lastPage}쪽 (최근 기록부터 표시)`}
          </span>
          <div className={styles.pagerButtons}>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setPage(page - 1)}
              disabled={page <= 1}
            >
              이전
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setPage(page + 1)}
              disabled={page >= lastPage}
            >
              다음
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
