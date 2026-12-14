import { useRef, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { SubjectResponse } from "../../../api/generated/SubjectResponse";
import { NO_FORM_ERRORS } from "../../../api/formErrors";
import { Card } from "../../../components/surface/Card";
import {
  DataTable,
  type DataTableColumn,
} from "../../../components/surface/DataTable";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { TextField } from "../../../components/ui/TextField";
import {
  categoryNames,
  createSubject,
  deleteSubject,
  firstErrorField,
  subjectFormErrorsFrom,
  subjectNameLevelSectionHint,
  toSubjectRequest,
  type SubjectField,
  type SubjectFormErrors,
} from "../../workspace/subjects";
import styles from "./SetupBasicsPage.module.css";

const SUBJECT_CATEGORY_LIST_ID = "setup-basics-categories";

/** {@link SubjectsCard}의 속성. */
export interface SubjectsCardProps {
  subjects: readonly SubjectResponse[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

/** 처음 설정 3단계의 과목 카드. 분류를 유지한 채 과목을 연속으로 등록한다. */
export function SubjectsCard({
  subjects,
  loading,
  error,
  onRetry,
}: SubjectsCardProps) {
  const queryClient = useQueryClient();
  const [category, setCategory] = useState("");
  const [name, setName] = useState("");
  const [errors, setErrors] = useState<SubjectFormErrors>(NO_FORM_ERRORS);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const inputs = useRef<Partial<Record<SubjectField, HTMLInputElement | null>>>(
    {},
  );

  const showErrors = (failure: unknown) => {
    const next = subjectFormErrorsFrom(failure);
    setErrors(next);
    const field = firstErrorField(next.fields);
    if (field) {
      inputs.current[field]?.focus();
    }
  };

  const add = useMutation({
    mutationFn: () => createSubject(toSubjectRequest({ category, name })),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["subjects"] });
      setErrors(NO_FORM_ERRORS);
      // 분류는 유지하고 과목 이름만 비워 같은 분류의 과목을 연속 입력하기 쉽게 한다
      setName("");
      inputs.current.name?.focus();
    },
    onError: showErrors,
  });

  const remove = useMutation({
    mutationFn: deleteSubject,
    onMutate: (id) => {
      setDeletingId(id);
      setErrors(NO_FORM_ERRORS);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["subjects"] });
    },
    onError: showErrors,
    onSettled: () => setDeletingId(null),
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (add.isPending) {
      return;
    }
    add.mutate();
  };

  const columns: readonly DataTableColumn<SubjectResponse>[] = [
    {
      key: "category",
      header: "분류",
      width: "34%",
      render: (subject) => subject.category ?? "-",
    },
    {
      key: "name",
      header: "과목 이름",
      isRowHeader: true,
      render: (subject) => subject.name,
    },
    {
      key: "actions",
      header: "",
      align: "right",
      width: "96px",
      isAction: true,
      render: (subject) => (
        <Button
          size="sm"
          variant="danger"
          aria-label={`${subject.name} 삭제`}
          disabled={deletingId === subject.id}
          onClick={() => remove.mutate(subject.id)}
        >
          삭제
        </Button>
      ),
    },
  ];

  const categories = categoryNames(subjects);
  const levelSectionHint = subjectNameLevelSectionHint(name);

  return (
    <Card
      className={styles.stepCard}
      title="과목 등록 (선택)"
      actions={
        <span className={styles.countBadge}>총 {subjects.length}개</span>
      }
    >
      <div className={styles.cardStack}>
        <div className={styles.guideBox}>
          <p className={styles.guideTitle}>
            과목 이름만 적어 주세요. 수준(초급·중급)과 반(1반·2반)은 나중에
            강좌를 열 때 따로 적습니다.
          </p>
          <p className={styles.guideText}>
            예: &lsquo;에어로빅 1반&rsquo; 대신 &lsquo;에어로빅&rsquo;으로
            등록해야 같은 과목 중복 신청 막기(BR-A2)가 정확히 동작합니다.
          </p>
        </div>

        <form className={styles.subjectForm} onSubmit={submit} noValidate>
          <TextField
            id="setup-subject-category"
            ref={(element) => {
              inputs.current.category = element;
            }}
            label="분류"
            list={SUBJECT_CATEGORY_LIST_ID}
            placeholder="예: 취미여가"
            value={category}
            error={errors.fields.category}
            onChange={(event) => {
              setCategory(event.target.value);
              setErrors((current) => ({
                ...current,
                fields: { ...current.fields, category: undefined },
              }));
            }}
          />
          <datalist id={SUBJECT_CATEGORY_LIST_ID}>
            {categories.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>

          <TextField
            id="setup-subject-name"
            ref={(element) => {
              inputs.current.name = element;
            }}
            label="과목 이름"
            required
            placeholder="예: 에어로빅, 스마트폰"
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

        {levelSectionHint && (
          <p role="status" className={styles.softWarning}>
            {levelSectionHint}
          </p>
        )}

        {errors.form && <NoticeBanner tone="error" message={errors.form} />}

        <div className={styles.tableScroll}>
          <DataTable
            caption="등록한 과목 목록"
            columns={columns}
            rows={subjects}
            getRowKey={(subject) => subject.id}
            loading={loading}
            loadingText="과목을 불러오는 중…"
            error={error}
            onRetry={onRetry}
            emptyMessage="아직 등록한 과목이 없습니다. 위에서 과목 이름을 넣어 추가해 주세요."
          />
        </div>
      </div>
    </Card>
  );
}
