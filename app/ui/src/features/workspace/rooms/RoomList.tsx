import { useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import type { RoomListResponse } from "../../../api/generated/RoomListResponse";
import type { RoomResponse } from "../../../api/generated/RoomResponse";
import { Card } from "../../../components/surface/Card";
import {
  DataTable,
  type DataTableColumn,
} from "../../../components/surface/DataTable";
import listStyles from "../../../components/surface/ListCard.module.css";
import { Button } from "../../../components/ui/Button";
import { floorLabel } from "./floor";

/** {@link RoomList}의 속성. */
export interface RoomListProps {
  rooms: UseQueryResult<RoomListResponse>;
  /** 고치는 중인 강의실. 그 줄을 강조한다. */
  selectedId: number | null;
  /** 강의실을 등록하거나 고칠 수 있는지 여부. */
  canEdit: boolean;
  /** 최근 학기의 강의실별 강좌 수. 학기가 없으면 열을 숨긴다. */
  termCourseSummary?: {
    termName: string;
    counts: ReadonlyMap<number, number>;
  };
  onSelect: (id: number) => void;
  onCreate: () => void;
}

/** 전체 폭 강의실 표. 강의실·건물 검색과 최근 학기 강좌 수를 함께 보여 준다. */
export function RoomList({
  rooms,
  selectedId,
  canEdit,
  termCourseSummary,
  onSelect,
  onCreate,
}: RoomListProps) {
  const [query, setQuery] = useState("");
  const { data, isPending, isError, error, refetch } = rooms;
  const allRows = data?.items ?? [];
  const keyword = query.trim().toLowerCase();
  const rows = keyword
    ? allRows.filter(
        (room) =>
          room.name.toLowerCase().includes(keyword) ||
          room.building.toLowerCase().includes(keyword) ||
          floorLabel(room.floor).toLowerCase().includes(keyword),
      )
    : allRows;

  const columns: DataTableColumn<RoomResponse>[] = [
    {
      key: "name",
      header: "강의실 이름",
      width: "28%",
      isRowHeader: true,
      render: (room) => (
        <span className={listStyles.primaryCell}>{room.name}</span>
      ),
    },
    {
      key: "building",
      header: "건물",
      width: "22%",
      render: (room) => room.building,
    },
    {
      key: "floor",
      header: "층",
      width: "14%",
      render: (room) =>
        room.floor === null ? (
          <span className={listStyles.mutedCell}>-</span>
        ) : (
          floorLabel(room.floor)
        ),
    },
  ];

  if (termCourseSummary) {
    columns.push({
      key: "courseCount",
      header: `${termCourseSummary.termName} 강좌`,
      width: "22%",
      render: (room) => `${termCourseSummary.counts.get(room.id) ?? 0}개 강좌`,
    });
  }

  if (canEdit) {
    columns.push({
      key: "actions",
      header: "",
      width: "104px",
      align: "right",
      isAction: true,
      render: (room) => (
        <Button size="sm" variant="secondary" onClick={() => onSelect(room.id)}>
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
          aria-label="강의실·건물 검색"
          placeholder="강의실·건물 검색"
          className={listStyles.searchInput}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className={listStyles.toolbarRight}>
          {data && <p className={listStyles.count}>총 {rows.length}개</p>}
          {canEdit && (
            <Button variant="primary" onClick={onCreate}>
              + 강의실 추가
            </Button>
          )}
        </div>
      </div>

      <div className={listStyles.tableWrap}>
        <div className={listStyles.tableBox}>
          <DataTable
            caption="강의실 목록"
            columns={columns}
            rows={rows}
            getRowKey={(room) => room.id}
            selectedKey={selectedId}
            onRowClick={canEdit ? (room) => onSelect(room.id) : undefined}
            loading={isPending}
            loadingText="강의실 목록을 불러오는 중입니다…"
            error={isError ? error.message : null}
            onRetry={() => void refetch()}
            emptyMessage={
              keyword
                ? "검색 조건에 맞는 강의실이 없습니다."
                : canEdit
                  ? "등록된 강의실이 없습니다. 오른쪽 위의 + 강의실 추가 버튼으로 등록해 주세요."
                  : "등록된 강의실이 없습니다."
            }
          />
        </div>
      </div>

      <p className={listStyles.footerHint}>
        건물이 하나뿐인 기관은 강좌·시간표 화면에서 건물 이름을 자동으로
        감춥니다.
      </p>
    </Card>
  );
}
