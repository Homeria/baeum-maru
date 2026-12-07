import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { TermResponse } from "../../../api/generated/TermResponse";
import { Card } from "../../../components/surface/Card";
import {
  DataTable,
  type DataTableColumn,
} from "../../../components/surface/DataTable";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import {
  StatusPill,
  type StatusPillTone,
} from "../../../components/ui/StatusPill";
import { useCan } from "../../gate/auth";
import { listTerms } from "./api";
import { TermDialog } from "./TermDialog";
import {
  TERM_STATUS_LABELS,
  defaultTermSettings,
  matchesTermFilter,
  termSettingsSummary,
  termShortPeriodLabel,
  termStatus,
  todayIsoDate,
  type TermFilter,
  type TermStatus,
} from "./termFormData";
import styles from "./TermsPage.module.css";

const STATUS_TONES: Record<TermStatus, StatusPillTone> = {
  upcoming: "primary",
  active: "ok",
  ended: "neutral",
};

/** {@link TermsPage}의 속성. */
export interface TermsPageProps {
  /** 새 학기 준비 마법사를 여는 동작. 넘기면 "+ 새 학기 준비"에서 마법사를 연다. */
  onStartSetup?: (terms: readonly TermResponse[]) => void;
  /** 테스트에서 날짜 기준 상태를 고정할 때 쓰는 오늘 날짜(`YYYY-MM-DD`). */
  today?: string;
}

/**
 * 학기 독립 탭. 전체 학기 목록을 상태별 필터와 함께 보고 학기 설정을 고치거나 새 학기를 준비한다.
 *
 * 학기를 바꿀 수 없는 역할(BR-K3)에게는 추가·고치기 버튼을 숨긴다.
 */
export function TermsPage({ onStartSetup, today }: TermsPageProps) {
  const terms = useQuery({ queryKey: ["terms"], queryFn: listTerms });
  const canEdit = useCan("editCourses");
  const [filter, setFilter] = useState<TermFilter>("all");
  const [dialog, setDialog] = useState<
    null | { mode: "create" } | { mode: "edit"; term: TermResponse }
  >(null);
  const [notice, setNotice] = useState<string | null>(null);

  const referenceToday = today ?? todayIsoDate();
  const allRows = terms.data?.items ?? [];
  const openCount = allRows.filter((term) =>
    matchesTermFilter(term, "open", referenceToday),
  ).length;
  const endedCount = allRows.filter((term) =>
    matchesTermFilter(term, "ended", referenceToday),
  ).length;
  const rows = allRows.filter((term) =>
    matchesTermFilter(term, filter, referenceToday),
  );

  const filterButtons: readonly { key: TermFilter; label: string }[] = [
    { key: "all", label: `전체 (${allRows.length})` },
    { key: "open", label: `예정·진행 중 (${openCount})` },
    { key: "ended", label: `종료 (${endedCount})` },
  ];

  const columns: DataTableColumn<TermResponse>[] = [
    {
      key: "name",
      header: "학기 이름",
      width: "19%",
      isRowHeader: true,
      render: (term) => <span className={styles.termName}>{term.name}</span>,
    },
    {
      key: "period",
      header: "운영 기간",
      width: "230px",
      render: (term) => (
        <span className={styles.nowrapCell}>{termShortPeriodLabel(term)}</span>
      ),
    },
    {
      key: "status",
      header: "상태",
      width: "112px",
      render: (term) => {
        const status = termStatus(term, referenceToday);
        return (
          <span className={styles.nowrapCell}>
            <StatusPill tone={STATUS_TONES[status]}>
              {TERM_STATUS_LABELS[status]}
            </StatusPill>
          </span>
        );
      },
    },
    {
      key: "courseCount",
      header: "강좌",
      width: "96px",
      render: (term) => (
        <span className={styles.nowrapCell}>{`${term.courseCount}개`}</span>
      ),
    },
    {
      key: "settings",
      header: "학기 설정",
      render: (term) => (
        <span className={styles.settingsCell}>{termSettingsSummary(term)}</span>
      ),
    },
  ];

  if (canEdit) {
    columns.push({
      key: "actions",
      header: "",
      width: "104px",
      align: "right",
      isAction: true,
      render: (term) => (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            setNotice(null);
            setDialog({ mode: "edit", term });
          }}
        >
          고치기
        </Button>
      ),
    });
  }

  return (
    <div className={styles.page}>
      {notice && <NoticeBanner message={notice} />}

      <Card padding="none">
        <div className={styles.toolbar}>
          <div
            role="group"
            aria-label="학기 상태 필터"
            className={styles.filters}
          >
            {filterButtons.map((item) => (
              <button
                key={item.key}
                type="button"
                aria-pressed={filter === item.key}
                className={styles.filterButton}
                onClick={() => setFilter(item.key)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className={styles.toolbarRight}>
            {terms.data && <p className={styles.count}>총 {rows.length}개</p>}
            {canEdit && (
              <Button
                variant="primary"
                onClick={() => {
                  setNotice(null);
                  if (onStartSetup) {
                    onStartSetup(allRows);
                    return;
                  }
                  setDialog({ mode: "create" });
                }}
              >
                + 새 학기 준비
              </Button>
            )}
          </div>
        </div>

        <div className={styles.tableWrap}>
          <div className={styles.tableBox}>
            <DataTable
              caption="학기 목록"
              columns={columns}
              rows={rows}
              getRowKey={(term) => term.id}
              selectedKey={dialog?.mode === "edit" ? dialog.term.id : null}
              onRowClick={
                canEdit
                  ? (term) => {
                      setNotice(null);
                      setDialog({ mode: "edit", term });
                    }
                  : undefined
              }
              loading={terms.isPending}
              loadingText="학기 목록을 불러오는 중입니다…"
              error={terms.isError ? terms.error.message : null}
              onRetry={() => void terms.refetch()}
              emptyMessage={
                allRows.length === 0
                  ? canEdit
                    ? "등록된 학기가 없습니다. 오른쪽 위의 + 새 학기 준비 버튼으로 첫 학기를 만들어 주세요."
                    : "등록된 학기가 없습니다."
                  : "고른 상태에 해당하는 학기가 없습니다."
              }
            />
          </div>
        </div>

        <p className={styles.footerHint}>
          새 학기 준비를 마치면 강좌 화면으로 이동해 가져온 강좌를 바로 확인할
          수 있습니다.
        </p>
      </Card>

      {canEdit && dialog !== null && (
        <TermDialog
          key={dialog.mode === "edit" ? dialog.term.id : "create"}
          editing={dialog.mode === "edit" ? dialog.term : undefined}
          defaultSettings={
            dialog.mode === "create" ? defaultTermSettings(allRows) : undefined
          }
          onSaved={(_id, nextNotice) => {
            setDialog(null);
            setNotice(nextNotice);
          }}
          onDeleted={(nextNotice) => {
            setDialog(null);
            setNotice(nextNotice);
          }}
          onCancel={() => setDialog(null)}
        />
      )}
    </div>
  );
}
