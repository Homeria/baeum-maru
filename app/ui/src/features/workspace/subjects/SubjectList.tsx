import { useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import type { SubjectListResponse } from "../../../api/generated/SubjectListResponse";
import type { SubjectResponse } from "../../../api/generated/SubjectResponse";
import { Card } from "../../../components/surface/Card";
import {
  DataTable,
  type DataTableColumn,
} from "../../../components/surface/DataTable";
import listStyles from "../../../components/surface/ListCard.module.css";
import { Button } from "../../../components/ui/Button";

/** {@link SubjectList}의 속성. */
export interface SubjectListProps {
  subjects: UseQueryResult<SubjectListResponse>;
  /** 고치는 중인 과목. 그 줄을 강조한다. */
  selectedId: number | null;
  /** 과목을 등록하거나 고칠 수 있는지 여부. */
  canEdit: boolean;
  /** 최근 학기의 과목별 강좌 수. 학기가 없으면 열을 숨긴다. */
  termCourseSummary?: {
    termName: string;
    counts: ReadonlyMap<number, number>;
  };
  onSelect: (id: number) => void;
  onCreate: () => void;
}

/** 전체 폭 과목 표. 과목 이름·분류 검색과 최근 학기 강좌 수를 함께 보여 준다. */
export function SubjectList({
  subjects,
  selectedId,
  canEdit,
  termCourseSummary,
  onSelect,
  onCreate,
}: SubjectListProps) {
  const [query, setQuery] = useState("");
  const { data, isPending, isError, error, refetch } = subjects;
  const allRows = data?.items ?? [];
  const keyword = query.trim().toLowerCase();
  const rows = keyword
    ? allRows.filter(
        (subject) =>
          subject.name.toLowerCase().includes(keyword) ||
          (subject.category ?? "").toLowerCase().includes(keyword),
      )
    : allRows;

  const columns: DataTableColumn<SubjectResponse>[] = [
    {
      key: "name",
      header: "과목 이름",
      width: "36%",
      isRowHeader: true,
      render: (subject) => (
        <span className={listStyles.primaryCell}>{subject.name}</span>
      ),
    },
    {
      key: "category",
      header: "분류",
      width: "26%",
      render: (subject) => subject.category ?? "-",
    },
  ];

  if (termCourseSummary) {
    columns.push({
      key: "courseCount",
      header: `${termCourseSummary.termName} 강좌`,
      width: "24%",
      render: (subject) =>
        `${termCourseSummary.counts.get(subject.id) ?? 0}개 강좌`,
    });
  }

  if (canEdit) {
    columns.push({
      key: "actions",
      header: "",
      width: "104px",
      align: "right",
      isAction: true,
      render: (subject) => (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => onSelect(subject.id)}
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
          aria-label="과목 이름 검색"
          placeholder="과목 이름 검색"
          className={listStyles.searchInput}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className={listStyles.toolbarRight}>
          {data && <p className={listStyles.count}>총 {rows.length}개</p>}
          {canEdit && (
            <Button variant="primary" onClick={onCreate}>
              + 과목 추가
            </Button>
          )}
        </div>
      </div>

      <div className={listStyles.tableWrap}>
        <div className={listStyles.tableBox}>
          <DataTable
            caption="과목 목록"
            columns={columns}
            rows={rows}
            getRowKey={(subject) => subject.id}
            selectedKey={selectedId}
            onRowClick={canEdit ? (subject) => onSelect(subject.id) : undefined}
            loading={isPending}
            loadingText="과목 목록을 불러오는 중입니다…"
            error={isError ? error.message : null}
            onRetry={() => void refetch()}
            emptyMessage={
              keyword
                ? "검색 조건에 맞는 과목이 없습니다."
                : canEdit
                  ? "등록된 과목이 없습니다. 오른쪽 위의 + 과목 추가 버튼으로 등록해 주세요."
                  : "등록된 과목이 없습니다."
            }
          />
        </div>
      </div>
    </Card>
  );
}
