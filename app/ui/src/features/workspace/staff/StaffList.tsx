import { useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import type { StaffListResponse } from "../../../api/generated/StaffListResponse";
import type { StaffResponse } from "../../../api/generated/StaffResponse";
import { Card } from "../../../components/surface/Card";
import {
  DataTable,
  type DataTableColumn,
} from "../../../components/surface/DataTable";
import listStyles from "../../../components/surface/ListCard.module.css";
import { Button } from "../../../components/ui/Button";
import {
  StatusPill,
  type StatusPillTone,
} from "../../../components/ui/StatusPill";
import { formatRelativeDateTime, todayText } from "../../../lib/dates";
import { ROLE_LABELS, useSession } from "../../gate/auth";
import { staffStatusLabel } from "./staffFormData";
import styles from "./StaffPage.module.css";

/** {@link StaffList}의 속성. */
export interface StaffListProps {
  staff: UseQueryResult<StaffListResponse>;
  /** 고치는 중인 직원. 그 줄을 강조한다. */
  selectedId: number | null;
  onSelect: (id: number) => void;
  onCreate: () => void;
}

function statusTone(staff: StaffResponse, today: string): StatusPillTone {
  if (staff.disabled) {
    return "neutral";
  }
  if (staff.validUntil !== null && staff.validUntil < today) {
    return "neutral";
  }
  if (staff.locked) {
    return "bad";
  }
  return "ok";
}

function lastAccessLabel(staff: StaffResponse, isMe: boolean): string {
  if (staff.lastLoginAt === null) {
    return isMe ? "방금 전 (나)" : "-";
  }
  const base = formatRelativeDateTime(staff.lastLoginAt);
  return isMe ? `${base} (나)` : base;
}

/** 전체 폭 직원 표. 이름 검색과 상태 배지, 마지막 접속 시각을 함께 보여 준다. */
export function StaffList({
  staff,
  selectedId,
  onSelect,
  onCreate,
}: StaffListProps) {
  const [query, setQuery] = useState("");
  const session = useSession();
  const { data, isPending, isError, error, refetch } = staff;
  const allRows = data?.items ?? [];
  const keyword = query.trim().toLowerCase();
  const rows = keyword
    ? allRows.filter(
        (item) =>
          item.name.toLowerCase().includes(keyword) ||
          ROLE_LABELS[item.role].toLowerCase().includes(keyword),
      )
    : allRows;
  const today = todayText();
  const currentStaffId = session?.staff.id ?? null;

  const columns: DataTableColumn<StaffResponse>[] = [
    {
      key: "name",
      header: "이름",
      width: "26%",
      isRowHeader: true,
      render: (item) => (
        <span
          className={[
            styles.nowrapCell,
            item.disabled ? styles.disabledText : listStyles.primaryCell,
          ].join(" ")}
        >
          {item.name}
        </span>
      ),
    },
    {
      key: "role",
      header: "역할",
      width: "20%",
      render: (item) => (
        <span
          className={[
            styles.nowrapCell,
            item.disabled ? styles.disabledText : "",
          ]
            .filter(Boolean)
            .join(" ")}
        >
          {ROLE_LABELS[item.role]}
        </span>
      ),
    },
    {
      key: "status",
      header: "상태",
      width: "18%",
      render: (item) => (
        <span className={styles.nowrapCell}>
          <StatusPill tone={statusTone(item, today)}>
            {staffStatusLabel(item, today)}
          </StatusPill>
        </span>
      ),
    },
    {
      key: "lastLoginAt",
      header: "마지막 접속",
      width: "24%",
      render: (item) => (
        <span className={`${styles.nowrapCell} ${listStyles.mutedCell}`}>
          {lastAccessLabel(item, item.id === currentStaffId)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "",
      width: "104px",
      align: "right",
      isAction: true,
      render: (item) => (
        <Button size="sm" variant="secondary" onClick={() => onSelect(item.id)}>
          고치기
        </Button>
      ),
    },
  ];

  return (
    <Card padding="none">
      <div className={listStyles.toolbar}>
        <input
          type="search"
          aria-label="직원 이름 검색"
          placeholder="직원 이름 검색"
          className={listStyles.searchInput}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className={listStyles.toolbarRight}>
          {data && <p className={listStyles.count}>총 {rows.length}명</p>}
          <Button variant="primary" onClick={onCreate}>
            + 직원 추가
          </Button>
        </div>
      </div>

      <div className={listStyles.tableWrap}>
        <div className={listStyles.tableBox}>
          <DataTable
            caption="직원 목록"
            columns={columns}
            rows={rows}
            getRowKey={(item) => item.id}
            selectedKey={selectedId}
            onRowClick={(item) => onSelect(item.id)}
            loading={isPending}
            loadingText="직원 목록을 불러오는 중입니다…"
            error={isError ? error.message : null}
            onRetry={() => void refetch()}
            emptyMessage={
              keyword
                ? "검색 조건에 맞는 직원이 없습니다."
                : "등록된 직원이 없습니다."
            }
          />
        </div>
      </div>
    </Card>
  );
}
