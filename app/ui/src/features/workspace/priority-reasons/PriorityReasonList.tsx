import { useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import type { PriorityReasonListResponse } from "../../../api/generated/PriorityReasonListResponse";
import type { PriorityReasonResponse } from "../../../api/generated/PriorityReasonResponse";
import { Card } from "../../../components/surface/Card";
import {
  DataTable,
  type DataTableColumn,
} from "../../../components/surface/DataTable";
import listStyles from "../../../components/surface/ListCard.module.css";
import { Button } from "../../../components/ui/Button";
import { StatusPill } from "../../../components/ui/StatusPill";
import { priorityMethodLabel } from "./priorityReasonFormData";

/** {@link PriorityReasonList}의 속성. */
export interface PriorityReasonListProps {
  reasons: UseQueryResult<PriorityReasonListResponse>;
  /** 고치는 중인 사유. 그 줄을 강조한다. */
  selectedId: number | null;
  /** 우선 배정 사유를 등록하거나 고칠 수 있는지 여부(관리자 전용). */
  canManage: boolean;
  onSelect?: (id: number) => void;
  onCreate?: () => void;
}

/** 전체 폭 우선 배정 사유 표. 이름 검색과 쓰인 신청 수, 개인정보 보호 안내를 함께 보여 준다. */
export function PriorityReasonList({
  reasons,
  selectedId,
  canManage,
  onSelect,
  onCreate,
}: PriorityReasonListProps) {
  const [query, setQuery] = useState("");
  const { data, isPending, isError, error, refetch } = reasons;
  const allRows = data?.items ?? [];
  const keyword = query.trim().toLowerCase();
  const rows = keyword
    ? allRows.filter((reason) => reason.name.toLowerCase().includes(keyword))
    : allRows;

  const columns: DataTableColumn<PriorityReasonResponse>[] = [
    {
      key: "name",
      header: "사유 이름",
      width: "40%",
      isRowHeader: true,
      render: (reason) => (
        <span className={listStyles.primaryCell}>{reason.name}</span>
      ),
    },
    {
      key: "method",
      header: "배정 방식",
      width: "24%",
      render: (reason) => (
        <StatusPill tone="turn">
          {priorityMethodLabel(reason.method)}
        </StatusPill>
      ),
    },
    {
      key: "usageCount",
      header: "쓰인 신청",
      width: "20%",
      render: (reason) =>
        reason.usageCount > 0 ? (
          `${reason.usageCount}건`
        ) : (
          <span className={listStyles.mutedCell}>없음</span>
        ),
    },
  ];

  if (canManage && onSelect) {
    columns.push({
      key: "actions",
      header: "",
      width: "104px",
      align: "right",
      isAction: true,
      render: (reason) => (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => onSelect(reason.id)}
        >
          고치기
        </Button>
      ),
    });
  }

  return (
    <Card padding="none">
      <div className={listStyles.toolbar}>
        <input
          type="search"
          aria-label="사유 이름 검색"
          placeholder="사유 이름 검색"
          className={listStyles.searchInput}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className={listStyles.toolbarRight}>
          {data && <p className={listStyles.count}>총 {rows.length}개</p>}
          {canManage && onCreate && (
            <Button variant="primary" onClick={onCreate}>
              + 사유 추가
            </Button>
          )}
        </div>
      </div>

      <div className={listStyles.tableWrap}>
        <div className={listStyles.tableBox}>
          <DataTable
            caption="우선 배정 사유 목록"
            columns={columns}
            rows={rows}
            getRowKey={(reason) => reason.id}
            selectedKey={selectedId}
            onRowClick={
              canManage && onSelect
                ? (reason) => onSelect(reason.id)
                : undefined
            }
            loading={isPending}
            loadingText="우선 배정 사유를 불러오는 중입니다…"
            error={isError ? error.message : null}
            onRetry={() => void refetch()}
            emptyMessage={
              keyword
                ? "검색 조건에 맞는 사유가 없습니다."
                : "등록된 사유가 없습니다. 사유가 없으면 신청 탭에 우선 배정 칸이 보이지 않고, 모든 신청을 추첨합니다."
            }
          />
        </div>
      </div>

      <div className={listStyles.noticeBox}>
        <p className={listStyles.noticeTitle}>개인정보 보호 및 삭제 안내</p>
        <p className={listStyles.noticeLine}>
          사유 이름은 접수 화면에서만 고르며, 추첨·참관·선발 결과 화면에서는
          사유 이름 없이 <StatusPill tone="turn">우선</StatusPill> 배지로만
          표시됩니다.
        </p>
        <p className={listStyles.noticeLine}>
          신청에 한 번이라도 붙었던 사유는 지울 수 없습니다.
        </p>
      </div>
    </Card>
  );
}
