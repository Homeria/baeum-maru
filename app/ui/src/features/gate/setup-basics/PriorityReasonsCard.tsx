import { useRef, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { PriorityReasonResponse } from "../../../api/generated/PriorityReasonResponse";
import { NO_FORM_ERRORS } from "../../../api/formErrors";
import { Card } from "../../../components/surface/Card";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { Checkbox } from "../../../components/ui/Checkbox";
import { StatusPill } from "../../../components/ui/StatusPill";
import { TextField } from "../../../components/ui/TextField";
import {
  createPriorityReason,
  deletePriorityReason,
  priorityReasonFormErrorsFrom,
  type PriorityReasonFormErrors,
} from "../../workspace/priority-reasons";
import styles from "./SetupBasicsPage.module.css";

// 민감정보에 해당하지 않는 기본 추천 사유만 둔다(BR-S3, BR-S15, docs/privacy-notice.md 제23조)
const PRESET_PRIORITY_REASON = "지난 학기 반장";

/** {@link PriorityReasonsCard}의 속성. */
export interface PriorityReasonsCardProps {
  reasons: readonly PriorityReasonResponse[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

/** 처음 설정 3단계의 우선 배정 사유 카드. */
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
  const [togglingPreset, setTogglingPreset] = useState(false);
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

  const togglePreset = useMutation({
    mutationFn: async ({
      existing,
      checked,
    }: {
      existing: PriorityReasonResponse | undefined;
      checked: boolean;
    }) => {
      if (checked && !existing) {
        await createPriorityReason({
          name: PRESET_PRIORITY_REASON,
          method: "guaranteed",
        });
      } else if (!checked && existing) {
        await deletePriorityReason(existing.id);
      }
    },
    onMutate: () => {
      setTogglingPreset(true);
      setErrors(NO_FORM_ERRORS);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["priority-reasons"] });
    },
    onError: (failure) => setErrors(priorityReasonFormErrorsFrom(failure)),
    onSettled: () => setTogglingPreset(false),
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

  const presetExisting = reasons.find(
    (reason) => reason.name === PRESET_PRIORITY_REASON,
  );
  const presetChecked = presetExisting !== undefined;
  const customReasons = reasons.filter(
    (reason) => reason.name !== PRESET_PRIORITY_REASON,
  );

  return (
    <Card
      title="우선 배정 사유"
      actions={
        <span className={styles.countBadge}>{reasons.length}개 선택됨</span>
      }
    >
      <div className={styles.cardStack}>
        <form className={styles.reasonForm} onSubmit={submit} noValidate>
          <TextField
            id="setup-priority-reason-name"
            ref={nameInput}
            label="사유 이름"
            placeholder="예: 다자녀, 봉사자"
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
              busyLabel="더하는 중…"
            >
              더하기
            </Button>
          </div>
        </form>

        {errors.form && <NoticeBanner tone="error" message={errors.form} />}

        {error ? (
          <NoticeBanner
            tone="error"
            message={error}
            actionLabel="다시 해 보기"
            onAction={onRetry}
          />
        ) : loading ? (
          <NoticeBanner message="우선 배정 사유를 불러오는 중…" />
        ) : (
          <>
            <div
              className={[
                styles.presetRow,
                presetChecked ? styles.presetRowChecked : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <Checkbox
                label={PRESET_PRIORITY_REASON}
                checked={presetChecked}
                disabled={togglingPreset}
                onChange={(event) =>
                  togglePreset.mutate({
                    existing: presetExisting,
                    checked: event.target.checked,
                  })
                }
              />
              <StatusPill tone={presetChecked ? "primary" : "neutral"}>
                자리 보장
              </StatusPill>
            </div>

            {customReasons.length > 0 && (
              <ul
                className={styles.customReasonList}
                aria-label="직접 추가한 우선 배정 사유"
              >
                {customReasons.map((reason) => (
                  <li key={reason.id} className={styles.customReasonRow}>
                    <div className={styles.customReasonMain}>
                      <span className={styles.customReasonName}>
                        {reason.name}
                      </span>
                      <StatusPill tone="primary">자리 보장</StatusPill>
                    </div>
                    <Button
                      size="sm"
                      variant="danger"
                      aria-label={`${reason.name} 빼기`}
                      disabled={deletingId === reason.id}
                      onClick={() => remove.mutate(reason.id)}
                    >
                      빼기
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}

        <p className={styles.reasonHint}>
          추첨 없이 자리를 보장할 대상을 고르거나 위에서 직접 추가하세요. 민감한
          사유(보훈·장애 등)는 기관 개인정보 안내·동의 절차를 확인한 뒤 직접
          추가하세요.
        </p>
      </div>
    </Card>
  );
}
