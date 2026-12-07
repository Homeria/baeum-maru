import { useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import type { InstructorListResponse } from "../../../api/generated/InstructorListResponse";
import type { InstructorResponse } from "../../../api/generated/InstructorResponse";
import { Card } from "../../../components/surface/Card";
import {
  DataTable,
  type DataTableColumn,
} from "../../../components/surface/DataTable";
import listStyles from "../../../components/surface/ListCard.module.css";
import { Button } from "../../../components/ui/Button";
import { formatPhoneNumber } from "../../../lib/phone";
import {
  duplicateInstructorNames,
  instructorLabel,
} from "./instructorFormData";

/** {@link InstructorList}의 속성. */
export interface InstructorListProps {
  instructors: UseQueryResult<InstructorListResponse>;
  /** 고치는 중인 강사. 그 줄을 강조한다. */
  selectedId: number | null;
  /** 강사를 등록하거나 고칠 수 있는지 여부(BR-K3). */
  canEdit: boolean;
  /** 최근 학기의 강사별 강좌 수. 학기가 없으면 열을 숨긴다. */
  termCourseSummary?: {
    termName: string;
    counts: ReadonlyMap<number, number>;
  };
  onSelect: (id: number) => void;
  onCreate: () => void;
}

/** 전체 폭 강사 표. 이름이 같은 강사는 휴대전화 뒷자리로 구분해 보여 준다(BR-I1). */
export function InstructorList({
  instructors,
  selectedId,
  canEdit,
  termCourseSummary,
  onSelect,
  onCreate,
}: InstructorListProps) {
  const [query, setQuery] = useState("");
  const { data, isPending, isError, error, refetch } = instructors;
  const allRows = data?.items ?? [];
  const duplicates = duplicateInstructorNames(allRows);
  const keyword = query.trim().toLowerCase();
  const digitsKeyword = keyword.replace(/\D/g, "");
  const rows = keyword
    ? allRows.filter((instructor) => {
        const formattedPhone = formatPhoneNumber(instructor.phone);
        const matchesName = instructor.name.toLowerCase().includes(keyword);
        const matchesPhone =
          formattedPhone.includes(keyword) ||
          (digitsKeyword.length > 0 &&
            instructor.phone.includes(digitsKeyword));
        return matchesName || matchesPhone;
      })
    : allRows;

  const columns: DataTableColumn<InstructorResponse>[] = [
    {
      key: "name",
      header: "강사 이름",
      width: "30%",
      isRowHeader: true,
      render: (instructor) => (
        <span className={listStyles.primaryCell}>
          {instructorLabel(instructor, duplicates)}
        </span>
      ),
    },
    {
      key: "phone",
      header: "휴대전화",
      width: "28%",
      render: (instructor) => formatPhoneNumber(instructor.phone),
    },
  ];

  if (termCourseSummary) {
    columns.push({
      key: "courseCount",
      header: `${termCourseSummary.termName} 강좌`,
      width: "26%",
      render: (instructor) =>
        `${termCourseSummary.counts.get(instructor.id) ?? 0}개 강좌`,
    });
  }

  if (canEdit) {
    columns.push({
      key: "actions",
      header: "",
      width: "104px",
      align: "right",
      isAction: true,
      render: (instructor) => (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => onSelect(instructor.id)}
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
          aria-label="강사 이름·휴대전화 검색"
          placeholder="강사 이름·휴대전화 검색"
          className={listStyles.searchInput}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className={listStyles.toolbarRight}>
          {data && <p className={listStyles.count}>총 {rows.length}명</p>}
          {canEdit && (
            <Button variant="primary" onClick={onCreate}>
              + 강사 추가
            </Button>
          )}
        </div>
      </div>

      <div className={listStyles.tableWrap}>
        <div className={listStyles.tableBox}>
          <DataTable
            caption="강사 목록"
            columns={columns}
            rows={rows}
            getRowKey={(instructor) => instructor.id}
            selectedKey={selectedId}
            onRowClick={
              canEdit ? (instructor) => onSelect(instructor.id) : undefined
            }
            loading={isPending}
            loadingText="강사 목록을 불러오는 중입니다…"
            error={isError ? error.message : null}
            onRetry={() => void refetch()}
            emptyMessage={
              keyword
                ? "검색 조건에 맞는 강사가 없습니다."
                : canEdit
                  ? "등록된 강사가 없습니다. 오른쪽 위의 + 강사 추가 버튼으로 등록해 주세요."
                  : "등록된 강사가 없습니다."
            }
          />
        </div>
      </div>
    </Card>
  );
}
