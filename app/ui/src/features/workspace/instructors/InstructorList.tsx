import type { UseQueryResult } from "@tanstack/react-query";
import type { InstructorListResponse } from "../../../api/generated/InstructorListResponse";
import type { InstructorResponse } from "../../../api/generated/InstructorResponse";
import { Card } from "../../../components/surface/Card";
import {
  DataTable,
  type DataTableColumn,
} from "../../../components/surface/DataTable";
import { Button } from "../../../components/ui/Button";
import { formatPhoneNumber } from "../members/formatPhoneNumber";
import {
  duplicateInstructorNames,
  instructorLabel,
} from "./instructorFormData";
import styles from "./InstructorsPage.module.css";

/** {@link InstructorList}의 속성. */
export interface InstructorListProps {
  instructors: UseQueryResult<InstructorListResponse>;
  /** 고치는 중인 강사. 그 줄을 강조한다. */
  selectedId: number | null;
  /** 강사를 등록하거나 고칠 수 있는지 여부(BR-K3). */
  canEdit: boolean;
  onSelect: (id: number) => void;
  onCreate: () => void;
}

/** 전체 폭 강사 표. 이름이 같은 강사는 휴대전화 뒷자리로 구분해 보여 준다(BR-I1). */
export function InstructorList({
  instructors,
  selectedId,
  canEdit,
  onSelect,
  onCreate,
}: InstructorListProps) {
  const { data, isPending, isError, error, refetch } = instructors;
  const rows = data?.items ?? [];
  const duplicates = duplicateInstructorNames(rows);

  const columns: DataTableColumn<InstructorResponse>[] = [
    {
      key: "name",
      header: "이름",
      isRowHeader: true,
      render: (instructor) => instructorLabel(instructor, duplicates),
    },
    {
      key: "phone",
      header: "휴대전화",
      width: "160px",
      render: (instructor) => formatPhoneNumber(instructor.phone),
    },
    {
      key: "memo",
      header: "메모",
      render: (instructor) =>
        instructor.memo ? (
          <span className={styles.memoCell}>{instructor.memo}</span>
        ) : (
          ""
        ),
    },
  ];

  if (canEdit) {
    columns.push({
      key: "actions",
      header: "",
      width: "96px",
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
      <div className={styles.toolbar}>
        <div className={styles.headingGroup}>
          <h2 className={styles.title}>강사 목록</h2>
          {data && <p className={styles.count}>모두 {rows.length}명</p>}
        </div>
        {canEdit && (
          <Button variant="primary" onClick={onCreate}>
            강사 등록
          </Button>
        )}
      </div>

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
          canEdit
            ? "등록된 강사가 없습니다. 오른쪽 위의 강사 등록 버튼으로 등록해 주세요."
            : "등록된 강사가 없습니다."
        }
      />
    </Card>
  );
}
