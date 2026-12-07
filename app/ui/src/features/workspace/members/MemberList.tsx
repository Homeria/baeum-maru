import { useState } from "react";
import type { Gender } from "../../../api/generated/Gender";
import type { MemberListItem } from "../../../api/generated/MemberListItem";
import { Card } from "../../../components/surface/Card";
import {
  DataTable,
  type DataTableColumn,
} from "../../../components/surface/DataTable";
import listStyles from "../../../components/surface/ListCard.module.css";
import { Button } from "../../../components/ui/Button";
import { SearchInput } from "../../../components/ui/SearchInput";
import { formatPhoneNumber } from "../../../lib/phone";
import { useMemberSearch } from "./useMemberSearch";
import { useSearchText } from "./useSearchText";
import styles from "./MemberList.module.css";

const PAGE_SIZE = 20;

const GENDER_LABEL: Record<Gender, string> = {
  male: "남",
  female: "여",
};

/** {@link MemberList}의 속성. */
export interface MemberListProps {
  /** 고치는 중이거나 선택된 회원. 그 줄을 강조한다. */
  selectedId: number | null;
  /** 회원을 추가하거나 고칠 수 있는지 여부. 참이면 추가·고치기 버튼을 보여 준다. */
  canEdit?: boolean;
  /** 회원을 고를 때 호출된다. 없으면 줄 클릭을 끈다. */
  onSelect?: (id: number, member: MemberListItem) => void;
  /** 새 회원 추가 버튼을 눌렀을 때 호출된다. */
  onCreate?: () => void;
}

/** 검색창과 전체 폭 회원 표. 이름, 회원번호, 연락처 일부로 찾는다. */
export function MemberList({
  selectedId,
  canEdit = false,
  onSelect,
  onCreate,
}: MemberListProps) {
  const { text, setText, query } = useSearchText();
  // 검색어가 바뀌면 첫 쪽부터
  const [paging, setPaging] = useState({ query, page: 1 });
  const page = paging.query === query ? paging.page : 1;
  const goTo = (next: number) => setPaging({ query, page: next });

  const { data, isPending, isError, error, isPlaceholderData, refetch } =
    useMemberSearch({ query, page, pageSize: PAGE_SIZE });

  const lastPage = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  const columns: DataTableColumn<MemberListItem>[] = [
    {
      key: "memberNo",
      header: "회원번호",
      width: "16%",
      render: (member) => (
        <span className={`${listStyles.mutedCell} ${styles.nowrapCell}`}>
          {member.memberNo}
        </span>
      ),
    },
    {
      key: "name",
      header: "이름",
      width: "18%",
      isRowHeader: true,
      render: (member) => (
        <span className={`${listStyles.primaryCell} ${styles.nowrapCell}`}>
          {member.name}
        </span>
      ),
    },
    {
      key: "phoneNumber",
      header: "연락처",
      width: "24%",
      render: (member) => (
        <span className={styles.nowrapCell}>
          {formatPhoneNumber(member.phoneNumber)}
        </span>
      ),
    },
    {
      key: "birthDate",
      header: "생년월일",
      width: "18%",
      render: (member) => (
        <span className={`${listStyles.mutedCell} ${styles.nowrapCell}`}>
          {member.birthDate ?? ""}
        </span>
      ),
    },
    {
      key: "gender",
      header: "성별",
      width: "10%",
      align: "center",
      render: (member) => (
        <span className={`${listStyles.mutedCell} ${styles.nowrapCell}`}>
          {member.gender ? GENDER_LABEL[member.gender] : ""}
        </span>
      ),
    },
  ];

  if (canEdit && onSelect) {
    columns.push({
      key: "actions",
      header: "",
      width: "14%",
      align: "right",
      isAction: true,
      render: (member) => (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => onSelect(member.id, member)}
        >
          고치기
        </Button>
      ),
    });
  }

  return (
    <Card padding="none">
      <div className={listStyles.toolbar}>
        <search className={styles.searchArea}>
          <SearchInput
            label="회원 찾기"
            hideLabel
            value={text}
            onChange={setText}
            placeholder="이름·회원번호·연락처 검색"
            className={styles.searchInput}
          />
        </search>
        <div className={listStyles.toolbarRight}>
          {data && <p className={listStyles.count}>총 {data.total}명</p>}
          {canEdit && onCreate && (
            <Button variant="primary" onClick={onCreate}>
              + 회원 추가
            </Button>
          )}
        </div>
      </div>

      <div className={listStyles.tableWrap} aria-busy={isPlaceholderData}>
        <div className={listStyles.tableBox}>
          <DataTable
            caption="회원 목록"
            columns={columns}
            rows={data?.items ?? []}
            getRowKey={(member) => member.id}
            selectedKey={selectedId}
            onRowClick={
              onSelect ? (member) => onSelect(member.id, member) : undefined
            }
            loading={isPending}
            loadingText="회원 목록을 불러오는 중입니다…"
            error={isError ? error.message : null}
            onRetry={() => void refetch()}
            emptyMessage={
              query ? "찾는 회원이 없습니다" : "등록된 회원이 없습니다"
            }
          />
        </div>
      </div>

      {data && data.total > 0 && (
        <div className={styles.footer}>
          <span className={styles.pageInfo}>
            {page} / {lastPage}쪽
          </span>
          <div className={styles.pagerButtons}>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => goTo(page - 1)}
              disabled={page <= 1}
            >
              이전
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => goTo(page + 1)}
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
