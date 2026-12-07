import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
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
import { searchMembers } from "../members";
import styles from "./MemberPicker.module.css";

const PAGE_SIZE = 10;
const DEBOUNCE_MS = 200;

/** {@link MemberPicker}의 속성. */
export interface MemberPickerProps {
  /** 현재 선택된 회원 id. */
  selectedId: number | null;
  /** 회원을 골랐을 때 호출된다. */
  onSelect: (member: MemberListItem) => void;
}

/** 신청 화면 왼쪽의 3열 회원 고르기 카드. */
export function MemberPicker({ selectedId, onSelect }: MemberPickerProps) {
  const [text, setText] = useState("");
  const [debounced, setDebounced] = useState("");

  useEffect(() => {
    const trimmed = text.trim();
    if (trimmed === "") {
      return;
    }
    const timer = window.setTimeout(() => setDebounced(trimmed), DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [text]);

  const query = text.trim() === "" ? "" : debounced;
  const [paging, setPaging] = useState({ query, page: 1 });
  const page = paging.query === query ? paging.page : 1;
  const goTo = (next: number) => setPaging({ query, page: next });

  const { data, isPending, isError, error, isPlaceholderData, refetch } =
    useQuery({
      queryKey: ["members", "search", { query, page, pageSize: PAGE_SIZE }],
      queryFn: () => searchMembers({ query, page, pageSize: PAGE_SIZE }),
      placeholderData: keepPreviousData,
    });

  const lastPage = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  const columns: DataTableColumn<MemberListItem>[] = [
    {
      key: "memberNo",
      header: "회원번호",
      width: "28%",
      render: (member) => (
        <span
          className={[
            styles.nowrapCell,
            selectedId === member.id
              ? styles.selectedText
              : listStyles.mutedCell,
          ].join(" ")}
        >
          {member.memberNo}
        </span>
      ),
    },
    {
      key: "name",
      header: "이름",
      width: "28%",
      isRowHeader: true,
      render: (member) => (
        <span
          className={[
            styles.nowrapCell,
            selectedId === member.id
              ? styles.selectedText
              : listStyles.primaryCell,
          ].join(" ")}
        >
          {member.name}
        </span>
      ),
    },
    {
      key: "phoneNumber",
      header: "연락처",
      width: "44%",
      render: (member) => (
        <span
          className={[
            styles.nowrapCell,
            selectedId === member.id ? styles.selectedText : "",
          ]
            .filter(Boolean)
            .join(" ")}
        >
          {formatPhoneNumber(member.phoneNumber)}
        </span>
      ),
    },
  ];

  return (
    <Card padding="none" className={styles.card}>
      <div className={styles.header}>
        <h2 className={styles.title}>1. 회원 고르기</h2>
        {data && <p className={styles.count}>총 {data.total}명</p>}
      </div>

      <div className={styles.searchWrap}>
        <search>
          <SearchInput
            label="회원 찾기"
            hideLabel
            value={text}
            onChange={setText}
            placeholder="이름·회원번호·연락처 검색"
          />
        </search>
      </div>

      <div className={styles.tableWrap} aria-busy={isPlaceholderData}>
        <div className={listStyles.tableBox}>
          <DataTable
            caption="신청할 회원 고르기"
            columns={columns}
            rows={data?.items ?? []}
            getRowKey={(member) => member.id}
            selectedKey={selectedId}
            onRowClick={onSelect}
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
