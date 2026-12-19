import { useId, useRef, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { InstructorResponse } from "../../../api/generated/InstructorResponse";
import type { RoomResponse } from "../../../api/generated/RoomResponse";
import type { SubjectResponse } from "../../../api/generated/SubjectResponse";
import { NO_FORM_ERRORS } from "../../../api/formErrors";
import { ModalDialog } from "../../../components/overlay/ModalDialog";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { Checkbox } from "../../../components/ui/Checkbox";
import { SelectField } from "../../../components/ui/SelectField";
import { TextField } from "../../../components/ui/TextField";
import type { ToastMessage } from "../../../lib/toastMessage";
import { duplicateInstructorNames, instructorLabel } from "../instructors";
import { createCourse, deleteCourse, updateCourse } from "./api";
import {
  EMPTY_COURSE_FORM,
  courseAddedToast,
  courseDeletedToast,
  courseFormErrorsFrom,
  courseFormValuesFrom,
  courseName,
  courseUpdatedToast,
  findRoomScheduleConflicts,
  firstErrorField,
  toCourseRequest,
  type CourseField,
  type CourseFormErrors,
  type CourseFormValues,
  type ScheduleRowValues,
  type TimeRange,
} from "./courseFormData";
import styles from "./CourseForm.module.css";
import { CourseScheduleFields } from "./CourseScheduleFields";

/** {@link CourseForm}의 속성. */
export interface CourseFormProps {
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
  /** 같은 학기의 다른 강좌 목록. 강의실 시간 겹침 확인에 쓴다. */
  otherCourses: readonly CourseResponse[];
  /** 강의실 이름에 건물을 붙일지. */
  showBuilding: boolean;
  /** 이 학기 강좌들이 이미 쓰는 시간대. 줄마다 골라 시각을 채운다. 비었으면 고르는 칸을 숨긴다. */
  usedTimes: readonly TimeRange[];
  /** 끝 시각 빠른 채우기 버튼에 띄울 수업 길이(분). */
  durationPresets?: readonly number[];
  /** 고칠 강좌. 없으면 새 강좌 추가. */
  editing?: CourseResponse;
  /** 저장이나 추가를 마친 뒤 대화상자를 닫으며 알림 문구를 넘긴다. */
  onSaved: (notice: ToastMessage) => void;
  /** 강좌를 삭제한 뒤 대화상자를 닫으며 알림 문구를 넘긴다. */
  onDeleted?: (notice: ToastMessage) => void;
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

/**
 * 강좌 추가와 고치기를 맡는 모달 대화상자.
 *
 * 수업 시간은 요일 묶음, 시작·종료 시각, 강의실(선택) 단위로 입력하고
 * 같은 학기의 다른 강좌와 강의실 시간이 겹치는지 바로 확인한다.
 */
export function CourseForm({
  termId,
  termName,
  subjects,
  rooms,
  instructors,
  otherCourses,
  showBuilding,
  usedTimes,
  durationPresets,
  editing,
  onSaved,
  onDeleted,
  onClose,
}: CourseFormProps) {
  const formId = useId();
  const capacityId = useId();
  const capacityErrorId = useId();
  const queryClient = useQueryClient();
  const [initialValues] = useState<CourseFormValues>(() =>
    editing ? courseFormValuesFrom(editing) : EMPTY_COURSE_FORM,
  );
  const [values, setValues] = useState<CourseFormValues>(() => initialValues);
  const [errors, setErrors] = useState<CourseFormErrors>(NO_FORM_ERRORS);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const subjectSelectRef = useRef<HTMLSelectElement>(null);
  const cancelDeleteRef = useRef<HTMLButtonElement>(null);
  // 수업 시간 칸은 첫 묶음의 첫 요일 체크박스에 커서를 둔다
  const inputs = useRef<Partial<Record<CourseField, HTMLElement | null>>>({});
  const duplicateNames = duplicateInstructorNames(instructors);

  const isDirty =
    values.number !== initialValues.number ||
    values.subjectId !== initialValues.subjectId ||
    values.level !== initialValues.level ||
    values.section !== initialValues.section ||
    values.takesApplications !== initialValues.takesApplications ||
    ((values.takesApplications || initialValues.takesApplications) &&
      values.capacity !== initialValues.capacity) ||
    values.instructorId !== initialValues.instructorId ||
    !schedulesEqual(values.schedules, initialValues.schedules);

  const conflictCheck = findRoomScheduleConflicts(
    values.schedules,
    otherCourses,
    rooms,
    showBuilding,
  );

  const showErrors = (error: unknown) => {
    const next = courseFormErrorsFrom(error);
    setErrors(next);
    const field = firstErrorField(next.fields);
    if (field) {
      inputs.current[field]?.focus();
    }
  };

  /** 저장한 강좌의 이름. 추가는 응답에 이름이 없어 고른 과목에서 만든다. */
  const nameOf = (nextValues: CourseFormValues) =>
    courseName({
      subjectName:
        subjects.find((subject) => String(subject.id) === nextValues.subjectId)
          ?.name ?? "",
      level: nextValues.level.trim(),
      section: nextValues.section.trim(),
    });

  const save = useMutation({
    mutationFn: (nextValues: CourseFormValues) => {
      const request = toCourseRequest(nextValues);
      return editing
        ? updateCourse(editing.id, request).then(() => undefined)
        : createCourse(termId, request).then(() => undefined);
    },
    onSuccess: (_, nextValues) => {
      void queryClient.invalidateQueries({ queryKey: ["courses", termId] });
      void queryClient.invalidateQueries({
        queryKey: ["course-statuses", termId],
      });
      setErrors(NO_FORM_ERRORS);
      if (editing) {
        const subjectNameById = new Map(
          subjects.map((subject) => [String(subject.id), subject.name]),
        );
        const instructorLabelById = new Map(
          instructors.map((instructor) => [
            String(instructor.id),
            instructorLabel(instructor, duplicateNames),
          ]),
        );
        onSaved(
          courseUpdatedToast(initialValues, nextValues, {
            subjectNameById,
            instructorLabelById,
          }),
        );
      } else {
        const subjectName =
          subjects.find(
            (subject) => String(subject.id) === nextValues.subjectId,
          )?.name ?? "";
        onSaved(courseAddedToast(subjectName, nextValues));
      }
    },
    onError: showErrors,
  });

  const remove = useMutation({
    mutationFn: deleteCourse,
    onSuccess: () => {
      setConfirmingDelete(false);
      void queryClient.invalidateQueries({ queryKey: ["courses", termId] });
      void queryClient.invalidateQueries({
        queryKey: ["course-statuses", termId],
      });
      if (editing) {
        (onDeleted ?? onSaved)(courseDeletedToast(editing));
      }
    },
    onError: (error) => {
      setConfirmingDelete(false);
      showErrors(error);
    },
  });

  const busy = save.isPending || remove.isPending;
  const previewName = nameOf(values);

  const change = (patch: Partial<CourseFormValues>, field: CourseField) => {
    setValues((current) => ({ ...current, ...patch }));
    setErrors((current) => ({
      ...current,
      fields: { ...current.fields, [field]: undefined },
      form: null,
    }));
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) {
      return;
    }
    const trimmedNumber = values.number.trim();
    if (trimmedNumber !== "" && !/^-?\d+$/.test(trimmedNumber)) {
      setErrors((current) => ({
        ...current,
        fields: {
          ...current.fields,
          number: "강좌 번호는 1부터 9999까지입니다",
        },
      }));
      inputs.current.number?.focus();
      return;
    }
    if (values.schedules.some((row) => row.weekdays.length === 0)) {
      setErrors((current) => ({
        ...current,
        fields: {
          ...current.fields,
          schedules: "수업 시간마다 요일을 하나 이상 골라 주세요",
        },
      }));
      inputs.current.schedules?.focus();
      return;
    }
    save.mutate(values);
  };

  return (
    <ModalDialog
      open
      size="md"
      title={editing ? "강좌 고치기" : "새 강좌 추가"}
      subtitle={editing ? `${termName} · ${courseName(editing)}` : termName}
      isDirty={isDirty}
      busy={busy}
      initialFocusRef={subjectSelectRef}
      onClose={onClose}
      cancelLabel="취소"
      footerLeft={
        editing ? (
          <Button
            variant="danger"
            disabled={busy}
            onClick={() => setConfirmingDelete(true)}
          >
            강좌 삭제
          </Button>
        ) : undefined
      }
      footer={
        <Button
          type="submit"
          form={formId}
          variant="primary"
          busy={save.isPending}
          busyLabel={editing ? "저장하는 중…" : "추가하는 중…"}
          disabled={remove.isPending}
        >
          {editing ? "강좌 저장" : "강좌 추가"}
        </Button>
      }
    >
      <form id={formId} className={styles.form} onSubmit={submit} noValidate>
        <div className={styles.twoCol}>
          <div>
            <SelectField
              ref={(element) => {
                inputs.current.subjectId = element;
                subjectSelectRef.current = element;
              }}
              label="과목"
              required
              disabled={busy}
              value={values.subjectId}
              onChange={(event) =>
                change({ subjectId: event.target.value }, "subjectId")
              }
              error={errors.fields.subjectId}
            >
              <option value="">고르세요</option>
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </SelectField>
            {subjects.length === 0 && (
              <p className={styles.empty}>
                과목이 없습니다. 기초 정보 탭에서 과목을 먼저 등록해 주세요.
              </p>
            )}
          </div>

          <TextField
            ref={(element) => {
              inputs.current.number = element;
            }}
            label="강좌 번호"
            type="number"
            inputMode="numeric"
            min={1}
            max={9999}
            step={1}
            autoComplete="off"
            placeholder="예: 101 (선택)"
            disabled={busy}
            value={values.number}
            onChange={(event) =>
              change({ number: event.target.value }, "number")
            }
            error={errors.fields.number}
          />
        </div>

        <div className={styles.twoCol}>
          <TextField
            ref={(element) => {
              inputs.current.level = element;
            }}
            label="수준"
            autoComplete="off"
            placeholder="예: 초급, 중급"
            disabled={busy}
            value={values.level}
            onChange={(event) => change({ level: event.target.value }, "level")}
            error={errors.fields.level}
          />

          <TextField
            ref={(element) => {
              inputs.current.section = element;
            }}
            label="반"
            autoComplete="off"
            placeholder="예: A반, 1반"
            disabled={busy}
            value={values.section}
            onChange={(event) =>
              change({ section: event.target.value }, "section")
            }
            error={errors.fields.section}
          />
        </div>

        <div className={styles.namePreview} aria-live="polite">
          <span className={styles.namePreviewLabel}>목록에 보일 강좌 이름</span>
          <span
            className={
              previewName ? styles.namePreviewValue : styles.namePreviewEmpty
            }
          >
            {previewName || "과목을 고르면 강좌 이름이 미리 보입니다"}
          </span>
        </div>

        <Checkbox
          ref={(element) => {
            inputs.current.takesApplications = element;
          }}
          label="신청 받음"
          description="끄면 정원 없이 누구나 듣는 자유 수강 강좌가 됩니다"
          disabled={busy}
          checked={values.takesApplications}
          onChange={(event) => {
            const takesApplications = event.target.checked;
            setValues((current) => ({ ...current, takesApplications }));
            setErrors((current) => ({
              ...current,
              fields: {
                ...current.fields,
                takesApplications: undefined,
                capacity: takesApplications
                  ? current.fields.capacity
                  : undefined,
              },
              form: null,
            }));
          }}
        />

        <div className={values.takesApplications ? styles.twoCol : undefined}>
          {values.takesApplications && (
            <div className={styles.capacityField}>
              <div className={styles.labelRow}>
                <label htmlFor={capacityId} className={styles.fieldLabel}>
                  정원
                </label>
                <span className={styles.requiredMark} aria-hidden="true">
                  *
                </span>
              </div>
              <div className={styles.capacityWrap}>
                <input
                  ref={(element) => {
                    inputs.current.capacity = element;
                  }}
                  id={capacityId}
                  className={styles.capacityInput}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={200}
                  required
                  disabled={busy}
                  placeholder="예: 20"
                  value={values.capacity}
                  aria-invalid={errors.fields.capacity ? true : undefined}
                  aria-describedby={
                    errors.fields.capacity ? capacityErrorId : undefined
                  }
                  onChange={(event) =>
                    change({ capacity: event.target.value }, "capacity")
                  }
                />
                <span className={styles.unitSuffix} aria-hidden="true">
                  명
                </span>
              </div>
              {errors.fields.capacity && (
                <p
                  id={capacityErrorId}
                  className={styles.fieldError}
                  role="alert"
                >
                  {errors.fields.capacity}
                </p>
              )}
            </div>
          )}

          <div>
            <SelectField
              ref={(element) => {
                inputs.current.instructorId = element;
              }}
              label="강사"
              disabled={busy}
              value={values.instructorId}
              onChange={(event) =>
                change({ instructorId: event.target.value }, "instructorId")
              }
              error={errors.fields.instructorId}
            >
              <option value="">강사 없음</option>
              {instructors.map((instructor) => (
                <option key={instructor.id} value={instructor.id}>
                  {instructorLabel(instructor, duplicateNames)}
                </option>
              ))}
            </SelectField>
            {instructors.length === 0 && (
              <p className={styles.empty}>
                등록된 강사가 없습니다. 강사 없이 추가하거나 기초 정보 탭에서
                강사를 먼저 등록할 수 있습니다.
              </p>
            )}
          </div>
        </div>

        <CourseScheduleFields
          schedules={values.schedules}
          rooms={rooms}
          showBuilding={showBuilding}
          usedTimes={usedTimes}
          durationPresets={durationPresets}
          conflictCheck={conflictCheck}
          error={errors.fields.schedules}
          disabled={busy}
          onFirstInputRef={(element) => {
            inputs.current.schedules = element;
          }}
          onChangeSchedules={(schedules) => change({ schedules }, "schedules")}
        />

        {errors.form && <NoticeBanner tone="error" message={errors.form} />}
      </form>

      <ModalDialog
        open={Boolean(editing && confirmingDelete)}
        size="sm"
        title={`${editing ? courseName(editing) : ""} 강좌를 삭제할까요?`}
        busy={remove.isPending}
        initialFocusRef={cancelDeleteRef}
        onClose={() => setConfirmingDelete(false)}
        footer={
          <>
            <Button
              ref={cancelDeleteRef}
              variant="secondary"
              disabled={remove.isPending}
              onClick={() => setConfirmingDelete(false)}
            >
              취소
            </Button>
            <Button
              variant="dangerSolid"
              busy={remove.isPending}
              busyLabel="삭제하는 중…"
              onClick={() => {
                if (editing) {
                  remove.mutate(editing.id);
                }
              }}
            >
              강좌 삭제
            </Button>
          </>
        }
      >
        <p className={styles.confirmText}>
          삭제하면 되돌릴 수 없습니다. 계속할까요?
        </p>
      </ModalDialog>
    </ModalDialog>
  );
}
