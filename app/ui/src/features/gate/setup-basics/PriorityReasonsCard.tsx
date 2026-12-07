import { useRef, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { PriorityReasonResponse } from "../../../api/generated/PriorityReasonResponse";
import { NO_FORM_ERRORS } from "../../../api/formErrors";
import { Card } from "../../../components/surface/Card";
import {
  DataTable,
  type DataTableColumn,
} from "../../../components/surface/DataTable";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { StatusPill } from "../../../components/ui/StatusPill";
import { TextField } from "../../../components/ui/TextField";
import {
  createPriorityReason,
  deletePriorityReason,
  priorityReasonFormErrorsFrom,
  type PriorityReasonFormErrors,
} from "../../workspace/priority-reasons";
import styles from "./SetupBasicsPage.module.css";

/** {@link PriorityReasonsCard}의 속성. */
export interface PriorityReasonsCardProps {
  reasons: readonly PriorityReasonResponse[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

/** 처음 설정 5단계의 우선 배정 사유 등록 카드. */
export function PriorityReasonsCard({
  reasons,
  loading,
  error,
  onRetry,
}: PriorityReasonsCardProps) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [errors, setErrors] =
    useState<PriorityReasonFormErrors>(NO_FORM_ERRORS);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const nameInput = useRef<HTMLInputElement | null>(null);

  const add = useMutation({
    mutationFn: (reasonName: string) =>
      createPriorityReason({ name: reasonName, method: "guaranteed" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["priority-reasons"] });
      setErrors(NO_FORM_ERRORS);
      setName("");
      nameInput.current?.focus();
    },
    onError: (failure) => {
      setErrors(priorityReasonFormErrorsFrom(failure));
      nameInput.current?.focus();
    },
  });

  const remove = useMutation({
    mutationFn: deletePriorityReason,
    onMutate: (id) => {
      setDeletingId(id);
      setErrors(NO_FORM_ERRORS);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["priority-reasons"] });
    },
    onError: (failure) => setErrors(priorityReasonFormErrorsFrom(failure)),
    onSettled: () => setDeletingId(null),
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (add.isPending) {
      return;
    }
    add.mutate(name);
  };

  const columns: readonly DataTableColumn<PriorityReasonResponse>[] = [
    {
      key: "name",
      header: "사유 이름",
      isRowHeader: true,
      render: (reason) => reason.name,
    },
    {
      key: "method",
      header: "배정 방식",
      width: "26%",
      render: () => "자리 보장",
    },
    {
      key: "actions",
      header: "",
      align: "right",
      width: "96px",
      isAction: true,
      render: (reason) => (
        <Button
          size="sm"
          variant="danger"
          aria-label={`${reason.name} 삭제`}
          disabled={deletingId === reason.id}
          onClick={() => remove.mutate(reason.id)}
        >
          삭제
        </Button>
      ),
    },
  ];

  return (
    <Card
      className={styles.stepCard}
      title="우선 배정 사유 등록 (선택)"
      actions={<span className={styles.countBadge}>총 {reasons.length}개</span>}
    >
      <div className={styles.cardStack}>
        <form className={styles.reasonForm} onSubmit={submit} noValidate>
          <TextField
            id="setup-priority-reason-name"
            ref={nameInput}
            label="우선 배정 사유 이름"
            required
            placeholder="예: 지난 학기 반장, 신규 회원 우대 등"
            value={name}
            error={errors.fields.name}
            onChange={(event) => {
              setName(event.target.value);
              setErrors((current) => ({
                ...current,
                fields: { ...current.fields, name: undefined },
              }));
            }}
          />
          <div className={styles.addButtonWrap}>
            <Button
              type="submit"
              variant="primary"
              busy={add.isPending}
              busyLabel="추가하는 중…"
            >
              추가
            </Button>
          </div>
        </form>

        {errors.form && <NoticeBanner tone="error" message={errors.form} />}

        <div className={styles.tableScroll}>
          <DataTable
            caption="등록한 우선 배정 사유 목록"
            columns={columns}
            rows={reasons}
            getRowKey={(reason) => reason.id}
            loading={loading}
            loadingText="우선 배정 사유를 불러오는 중…"
            error={error}
            onRetry={onRetry}
            emptyMessage="아직 등록한 우선 배정 사유가 없습니다. 필요한 사유가 있으면 위에서 추가해 주세요."
          />
        </div>

        <div className={styles.privacyBox}>
          <p className={styles.privacyTitle}>개인정보 보호 안내</p>
          <p className={styles.privacyText}>
            사유 이름은 접수 화면에서만 고르며, 추첨·참관·선발 결과 화면에서는
            사유 이름 없이 <StatusPill tone="turn">우선</StatusPill> 배지로만
            표시됩니다.
          </p>
        </div>
      </div>
    </Card>
  );
}
