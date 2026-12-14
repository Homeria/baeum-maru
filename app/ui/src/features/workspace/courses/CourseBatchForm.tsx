import { useId, useRef, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { InstructorResponse } from "../../../api/generated/InstructorResponse";
import type { RoomResponse } from "../../../api/generated/RoomResponse";
import type { SubjectResponse } from "../../../api/generated/SubjectResponse";
import { ModalDialog } from "../../../components/overlay/ModalDialog";
import { Button } from "../../../components/ui/Button";
import { Checkbox } from "../../../components/ui/Checkbox";
import { SelectField } from "../../../components/ui/SelectField";
import { TextField } from "../../../components/ui/TextField";
import { duplicateInstructorNames, instructorLabel } from "../instructors";
import { createCoursesBatch } from "./api";
import {
  COURSE_BATCH_MAX,
  NO_BATCH_ERRORS,
  cloneNextBatchRow,
  courseBatchErrorsFrom,
  createInitialBatchRow,
  findBatchRoomConflicts,
  firstBatchErrorTarget,
  summarizeBatchErrors,
  toCourseBatchRequest,
  validateBatchClientSide,
  type BatchErrorTarget,
  type CourseBatchErrors,
  type CourseBatchField,
  type CourseBatchRowValues,
} from "./courseBatchData";
import {
  courseName,
  type ScheduleRowValues,
  type TimeRange,
} from "./courseFormData";
import { CourseScheduleFields } from "./CourseScheduleFields";
import styles from "./CourseBatchForm.module.css";

/** {@link CourseBatchForm}의 속성. */
export interface CourseBatchFormProps {
  /** 새 강좌를 넣을 학기 id. */
  termId: number;
  /** 대화상자 부제목에 보여 줄 학기 이름. */
  termName: string;
  /** 고를 수 있는 과목. */
  subjects: readonly SubjectResponse[];
  /** 고를 수 있는 강의실. */
  rooms: readonly RoomResponse[];
  /** 고를 수 있는 강사(BR-I3, 선택). */
  instructors: readonly InstructorResponse[];
  /** 같은 학기의 기존 강좌 목록. 강의실 시간 겹침 확인에 쓴다. */
  otherCourses: readonly CourseResponse[];
  /** 강의실 이름에 건물을 붙일지. */
  showBuilding: boolean;
  /** 이 학기 강좌들이 이미 쓰는 시간대. */
  usedTimes: readonly TimeRange[];
  /** 끝 시각 빠른 채우기 버튼에 띄울 수업 길이(분). */
  durationPresets?: readonly number[];
  /** 추가를 마친 뒤 대화상자를 닫으며 알림 문구를 넘긴다. */
  onSaved: (notice: string) => void;
  /** 저장하지 않고 대화상자를 닫는다. */
  onClose: () => void;
}

function schedulesEqual(
  a: readonly ScheduleRowValues[],
  b: readonly ScheduleRowValues[],
): boolean {
  if (a.length !== b.length) {
    return false;
  }
  return a.every(
    (row, index) =>
      row.weekdays.length === b[index].weekdays.length &&
      row.weekdays.every(
        (day, dayIndex) => day === b[index].weekdays[dayIndex],
      ) &&
      row.start === b[index].start &&
      row.end === b[index].end &&
      row.roomId === b[index].roomId,
  );
}

const INITIAL_ROW = createInitialBatchRow(1);

function isRowDirty(row: CourseBatchRowValues): boolean {
  return (
    row.number !== INITIAL_ROW.number ||
    row.level !== INITIAL_ROW.level ||
    row.section !== INITIAL_ROW.section ||
    row.takesApplications !== INITIAL_ROW.takesApplications ||
    row.capacity !== INITIAL_ROW.capacity ||
    row.instructorId !== INITIAL_ROW.instructorId ||
    !schedulesEqual(row.schedules, INITIAL_ROW.schedules)
  );
}

/**
 * 같은 과목의 강좌를 한 줄 또는 여러 줄로 한꺼번에 추가하는 모달 대화상자.
 *
 * 한 줄일 때도 배치 저장 주소를 호출해 모두 저장되거나 하나도 저장되지 않게 처리한다.
 * 직전 줄의 설정(수준·신청 받음·정원·강사·수업 시간)을 이어받고 강좌 번호를 +1 해 다음 반을 빠르게 입력한다.
 */
export function CourseBatchForm({
  termId,
  termName,
  subjects,
  rooms,
  instructors,
  otherCourses,
  showBuilding,
  usedTimes,
  durationPresets,
  onSaved,
  onClose,
}: CourseBatchFormProps) {
  const formId = useId();
  const baseId = useId();
  const queryClient = useQueryClient();

  const [subjectId, setSubjectId] = useState("");
  const [rows, setRows] = useState<CourseBatchRowValues[]>(() => [
    createInitialBatchRow(1),
  ]);
  const [errors, setErrors] = useState<CourseBatchErrors>(NO_BATCH_ERRORS);

  const subjectSelectRef = useRef<HTMLSelectElement>(null);
  const cardRefs = useRef<Map<number, HTMLElement>>(new Map());
  const fieldRefs = useRef<Map<string, HTMLElement>>(new Map());

  const duplicateNames = duplicateInstructorNames(instructors);
  const selectedSubject =
    subjects.find((subject) => String(subject.id) === subjectId) ?? null;
  const subjectName = selectedSubject?.name ?? "";

  const isDirty =
    subjectId !== "" || rows.length > 1 || isRowDirty(rows[0] ?? INITIAL_ROW);

  const registerCardRef = (rowKey: number) => (element: HTMLElement | null) => {
    if (element) {
      cardRefs.current.set(rowKey, element);
    } else {
      cardRefs.current.delete(rowKey);
    }
  };

  const registerFieldRef =
    (rowKey: number, field: CourseBatchField) =>
    (element: HTMLElement | null) => {
      const refKey = `${rowKey}:${field}`;
      if (element) {
        fieldRefs.current.set(refKey, element);
      } else {
        fieldRefs.current.delete(refKey);
      }
    };

  const focusErrorTarget = (
    target: BatchErrorTarget | null,
    currentRows: readonly CourseBatchRowValues[],
  ) => {
    if (!target) {
      return;
    }
    if (target.kind === "subjectId") {
      subjectSelectRef.current?.focus();
      return;
    }
    const targetRow = currentRows[target.index];
    if (!targetRow) {
      return;
    }
    cardRefs.current.get(targetRow.key)?.scrollIntoView?.({ block: "nearest" });
    fieldRefs.current.get(`${targetRow.key}:${target.field}`)?.focus();
  };

  const save = useMutation({
    mutationFn: (payload: {
      subjectId: string;
      rows: readonly CourseBatchRowValues[];
    }) =>
      createCoursesBatch(
        termId,
        toCourseBatchRequest(payload.subjectId, payload.rows),
      ),
    onSuccess: (_, payload) => {
      void queryClient.invalidateQueries({ queryKey: ["courses", termId] });
      void queryClient.invalidateQueries({
        queryKey: ["course-statuses", termId],
      });
      setErrors(NO_BATCH_ERRORS);
      const savedSubjectName =
        subjects.find((subject) => String(subject.id) === payload.subjectId)
          ?.name ?? "";
      if (payload.rows.length === 1) {
        const first = payload.rows[0];
        const title = courseName({
          subjectName: savedSubjectName,
          level: first.level.trim() || null,
          section: first.section.trim() || null,
        });
        onSaved(`추가했습니다: ${title}`);
      } else {
        onSaved(
          `${savedSubjectName} 강좌 ${payload.rows.length}개를 추가했습니다`,
        );
      }
    },
    onError: (error, payload) => {
      const next = courseBatchErrorsFrom(error, payload.rows.length);
      setErrors(next);
      focusErrorTarget(
        firstBatchErrorTarget(next, payload.rows.length),
        payload.rows,
      );
    },
  });

  const busy = save.isPending;

  const updateRow = (
    index: number,
    patch: Partial<CourseBatchRowValues>,
    clearedFields: readonly CourseBatchField[],
  ) => {
    setRows((current) =>
      current.map((row, rowIndex) =>
        rowIndex === index ? { ...row, ...patch } : row,
      ),
    );
    setErrors((current) => {
      const existing = current.rows[index];
      if (!existing && current.form === null) {
        return current;
      }
      const nextRows = { ...current.rows };
      if (existing) {
        const nextRowErrors = { ...existing };
        for (const field of clearedFields) {
          delete nextRowErrors[field];
        }
        if (Object.keys(nextRowErrors).length === 0) {
          delete nextRows[index];
        } else {
          nextRows[index] = nextRowErrors;
        }
      }
      return { ...current, rows: nextRows, form: null };
    });
  };

  const handleSubjectChange = (nextSubjectId: string) => {
    setSubjectId(nextSubjectId);
    setErrors((current) => ({
      ...current,
      subjectId: undefined,
      form: null,
    }));
  };

  const handleAddRow = () => {
    if (busy || rows.length >= COURSE_BATCH_MAX) {
      return;
    }
    const nextRows = cloneNextBatchRow(rows);
    const added = nextRows[nextRows.length - 1];
    setRows(nextRows);
    setErrors((current) => ({ ...current, form: null }));
    requestAnimationFrame(() => {
      cardRefs.current.get(added.key)?.scrollIntoView?.({ block: "nearest" });
      fieldRefs.current.get(`${added.key}:section`)?.focus();
    });
  };

  const handleRemoveRow = (index: number) => {
    if (busy || rows.length <= 1) {
      return;
    }
    setRows((current) => current.filter((_, rowIndex) => rowIndex !== index));
    setErrors((current) => {
      const nextRows: CourseBatchErrors["rows"] = {};
      for (const [keyText, rowErrors] of Object.entries(current.rows)) {
        const rowIndex = Number(keyText);
        if (rowIndex < index) {
          nextRows[rowIndex] = rowErrors;
        } else if (rowIndex > index) {
          nextRows[rowIndex - 1] = rowErrors;
        }
      }
      return { ...current, rows: nextRows, form: null };
    });
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) {
      return;
    }
    const clientErrors = validateBatchClientSide(rows);
    if (clientErrors) {
      setErrors(clientErrors);
      focusErrorTarget(firstBatchErrorTarget(clientErrors, rows.length), rows);
      return;
    }
    save.mutate({ subjectId, rows });
  };

  const errorSummary = summarizeBatchErrors(errors, rows.length);
  const firstTarget = firstBatchErrorTarget(errors, rows.length);
  const hasErrorBanner =
    errors.form !== null || errorSummary.totalFieldErrors > 0;

  const applicationCount = rows.filter((row) => row.takesApplications).length;
  const openCount = rows.length - applicationCount;
  const subjectPrefix = subjectName ? `${subjectName} · ` : "";

  let footerSummary: string;
  if (errorSummary.errorRowNumbers.length > 0) {
    footerSummary = `확인이 필요한 강좌 ${errorSummary.errorRowNumbers.length}개`;
  } else if (errors.subjectId) {
    footerSummary = "과목을 먼저 골라 주세요";
  } else if (rows.length === 1) {
    footerSummary = `${subjectPrefix}1개 강좌`;
  } else if (openCount > 0 && applicationCount > 0) {
    footerSummary = `${subjectPrefix}총 ${rows.length}개 강좌 (신청 받음 ${applicationCount} · 자유 수강 ${openCount})`;
  } else if (openCount === rows.length) {
    footerSummary = `${subjectPrefix}총 ${rows.length}개 강좌 (자유 수강 ${openCount})`;
  } else {
    footerSummary = `${subjectPrefix}총 ${rows.length}개 강좌`;
  }

  let errorSummaryMessage = errors.form ?? "";
  if (errorSummary.totalFieldErrors > 0) {
    const rowLabels = errorSummary.errorRowNumbers
      .map((number) => `${number}번째`)
      .join(", ");
    if (errors.subjectId && errorSummary.errorRowNumbers.length > 0) {
      errorSummaryMessage = `과목과 ${rowLabels} 강좌에 확인이 필요한 항목이 있습니다.`;
    } else if (errorSummary.errorRowNumbers.length > 0) {
      errorSummaryMessage = `${rowLabels} 강좌에 확인이 필요한 항목이 있습니다.`;
    } else {
      errorSummaryMessage = "공통 과목을 확인해 주세요.";
    }
  }

  return (
    <ModalDialog
      open
      size="xl"
      bodyLayout="fixed"
      title="새 강좌 추가"
      subtitle={`${termName} · 같은 과목의 여러 강좌를 한꺼번에 추가할 수 있습니다`}
      isDirty={isDirty}
      busy={busy}
      initialFocusRef={subjectSelectRef}
      onClose={onClose}
      cancelLabel="취소"
      footerLeft={
        <p
          className={[
            styles.footerSummary,
            hasErrorBanner ? styles.footerSummaryError : "",
          ]
            .filter(Boolean)
            .join(" ")}
        >
          {footerSummary}
        </p>
      }
      footer={
        <Button
          type="submit"
          form={formId}
          variant="primary"
          busy={save.isPending}
          busyLabel="추가하는 중…"
          disabled={subjects.length === 0}
        >
          {rows.length === 1
            ? "강좌 추가"
            : `강좌 ${rows.length}개 한꺼번에 추가`}
        </Button>
      }
    >
      <form id={formId} className={styles.form} onSubmit={submit} noValidate>
        <div className={styles.subjectBar}>
          <div className={styles.subjectSelectWrap}>
            <SelectField
              ref={subjectSelectRef}
              label="과목"
              required
              disabled={busy || subjects.length === 0}
              value={subjectId}
              error={errors.subjectId}
              onChange={(event) => handleSubjectChange(event.target.value)}
            >
              <option value="">과목을 고르세요</option>
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </SelectField>
            {subjects.length === 0 && (
              <p className={styles.subjectHint}>
                먼저 기초 정보 탭에서 과목을 등록해 주세요.
              </p>
            )}
          </div>

          <div className={styles.subjectSide}>
            {rows.length >= 2 ? (
              <div className={styles.batchHeaderActions}>
                <span className={styles.countBadge}>
                  총 {rows.length}개 강좌
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busy || rows.length >= COURSE_BATCH_MAX}
                  onClick={handleAddRow}
                >
                  + 같은 과목 강좌 추가
                </Button>
              </div>
            ) : (
              <p className={styles.subjectHelper}>
                과목을 고르고 수준·반·정원·수업 시간을 넣으세요. 같은 과목의
                다른 반도 바로 이어서 추가할 수 있습니다.
              </p>
            )}
          </div>
        </div>

        <div className={styles.scrollViewport}>
          <div className={styles.cardList}>
            {rows.map((row, index) => {
              const rowNumber = index + 1;
              const rowErrors = errors.rows[index] ?? {};
              const hasRowError = Object.keys(rowErrors).length > 0;
              const capacityId = `${baseId}-capacity-${row.key}`;
              const capacityErrorId = `${baseId}-capacity-err-${row.key}`;
              const preview = subjectName
                ? courseName({
                    subjectName,
                    level: row.level.trim() || null,
                    section: row.section.trim() || null,
                  })
                : "";
              const conflictCheck = findBatchRoomConflicts(
                index,
                rows,
                subjectName,
                otherCourses,
                rooms,
                showBuilding,
              );

              return (
                <section
                  key={row.key}
                  ref={registerCardRef(row.key)}
                  aria-label={`${rowNumber}번째 강좌`}
                  className={[
                    styles.rowCard,
                    hasRowError ? styles.rowCardError : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <div className={styles.cardHeader}>
                    <div className={styles.cardTitleGroup}>
                      <h2 className={styles.cardTitle}>{rowNumber}번째 강좌</h2>
                      {preview ? (
                        <span className={styles.previewPill}>
                          <span className={styles.previewLabel}>미리 보기</span>
                          <span className={styles.previewValue}>{preview}</span>
                        </span>
                      ) : (
                        <span className={styles.previewEmpty}>
                          과목을 고르면 강좌 이름이 미리 보입니다
                        </span>
                      )}
                    </div>

                    <div className={styles.cardActions}>
                      <Checkbox
                        ref={registerFieldRef(row.key, "takesApplications")}
                        label="신청 받음"
                        checked={row.takesApplications}
                        disabled={busy}
                        onChange={(event) =>
                          updateRow(
                            index,
                            { takesApplications: event.target.checked },
                            ["takesApplications", "capacity"],
                          )
                        }
                      />
                      {rows.length > 1 && (
                        <button
                          type="button"
                          className={styles.deleteRowButton}
                          aria-label={`${rowNumber}번째 강좌 삭제`}
                          disabled={busy}
                          onClick={() => handleRemoveRow(index)}
                        >
                          줄 삭제
                        </button>
                      )}
                    </div>
                  </div>

                  <div className={styles.metaGrid}>
                    <TextField
                      ref={registerFieldRef(row.key, "number")}
                      label="강좌 번호"
                      type="number"
                      min={1}
                      max={9999}
                      step={1}
                      inputMode="numeric"
                      placeholder="예: 101"
                      disabled={busy}
                      value={row.number}
                      error={rowErrors.number}
                      onChange={(event) =>
                        updateRow(index, { number: event.target.value }, [
                          "number",
                        ])
                      }
                    />

                    <TextField
                      ref={registerFieldRef(row.key, "level")}
                      label="수준"
                      placeholder="예: 초급"
                      disabled={busy}
                      value={row.level}
                      error={rowErrors.level}
                      onChange={(event) =>
                        updateRow(index, { level: event.target.value }, [
                          "level",
                          "section",
                        ])
                      }
                    />

                    <TextField
                      ref={registerFieldRef(row.key, "section")}
                      label="반"
                      placeholder="예: 1반"
                      disabled={busy}
                      value={row.section}
                      error={rowErrors.section}
                      onChange={(event) =>
                        updateRow(index, { section: event.target.value }, [
                          "section",
                        ])
                      }
                    />

                    <div className={styles.capacityField}>
                      <div className={styles.labelRow}>
                        <label
                          htmlFor={capacityId}
                          className={styles.fieldLabel}
                        >
                          정원
                        </label>
                        {row.takesApplications && (
                          <span
                            className={styles.requiredMark}
                            aria-hidden="true"
                          >
                            *
                          </span>
                        )}
                      </div>
                      {row.takesApplications ? (
                        <div className={styles.capacityWrap}>
                          <input
                            ref={registerFieldRef(row.key, "capacity")}
                            id={capacityId}
                            className={styles.capacityInput}
                            type="number"
                            min={1}
                            max={999}
                            step={1}
                            inputMode="numeric"
                            placeholder="예: 20"
                            disabled={busy}
                            value={row.capacity}
                            aria-invalid={rowErrors.capacity ? true : undefined}
                            aria-describedby={
                              rowErrors.capacity ? capacityErrorId : undefined
                            }
                            onChange={(event) =>
                              updateRow(
                                index,
                                { capacity: event.target.value },
                                ["capacity"],
                              )
                            }
                          />
                          <span
                            className={styles.unitSuffix}
                            aria-hidden="true"
                          >
                            명
                          </span>
                        </div>
                      ) : (
                        <input
                          id={capacityId}
                          type="text"
                          className={styles.lockedCapacityInput}
                          value="제한 없음"
                          disabled
                          readOnly
                        />
                      )}
                      {rowErrors.capacity && (
                        <p
                          id={capacityErrorId}
                          className={styles.fieldError}
                          role="alert"
                        >
                          {rowErrors.capacity}
                        </p>
                      )}
                    </div>

                    <SelectField
                      ref={registerFieldRef(row.key, "instructorId")}
                      label="강사"
                      disabled={busy}
                      value={row.instructorId}
                      error={rowErrors.instructorId}
                      onChange={(event) =>
                        updateRow(index, { instructorId: event.target.value }, [
                          "instructorId",
                        ])
                      }
                    >
                      <option value="">강사 없음</option>
                      {instructors.map((instructor) => (
                        <option key={instructor.id} value={instructor.id}>
                          {instructorLabel(instructor, duplicateNames)}
                        </option>
                      ))}
                    </SelectField>
                  </div>

                  <CourseScheduleFields
                    schedules={row.schedules}
                    rooms={rooms}
                    showBuilding={showBuilding}
                    usedTimes={usedTimes}
                    durationPresets={durationPresets}
                    conflictCheck={conflictCheck}
                    error={rowErrors.schedules}
                    disabled={busy}
                    onFirstInputRef={registerFieldRef(row.key, "schedules")}
                    onChangeSchedules={(schedules) =>
                      updateRow(index, { schedules }, ["schedules"])
                    }
                  />
                </section>
              );
            })}

            {rows.length < COURSE_BATCH_MAX ? (
              <button
                type="button"
                className={styles.addRowButton}
                disabled={busy}
                onClick={handleAddRow}
              >
                + 같은 과목 강좌 추가 (직전 설정 복사 · 번호 +1)
              </button>
            ) : (
              <p className={styles.limitNotice}>
                한 번에 최대 {COURSE_BATCH_MAX}개까지 추가할 수 있습니다.
              </p>
            )}
          </div>
        </div>

        {hasErrorBanner && (
          <div className={styles.errorSummaryBar} role="alert">
            <p className={styles.errorSummaryText}>{errorSummaryMessage}</p>
            {firstTarget && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => focusErrorTarget(firstTarget, rows)}
              >
                첫 오류로 이동
              </Button>
            )}
          </div>
        )}
      </form>
    </ModalDialog>
  );
}
