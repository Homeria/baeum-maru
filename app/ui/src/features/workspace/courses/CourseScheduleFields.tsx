import { useId } from "react";
import type { RoomResponse } from "../../../api/generated/RoomResponse";
import { Button } from "../../../components/ui/Button";
import {
  DEFAULT_COURSE_DURATIONS,
  START_TIME_OPTIONS,
  WEEKDAYS,
  addMinutesToTime,
  addScheduleRow,
  formatDurationMinutes,
  normalizeTimeInput,
  roomLabel,
  timeRangeLabel,
  toggleScheduleWeekday,
  weekdayLabel,
  type RoomScheduleCheck,
  type ScheduleRowValues,
  type TimeRange,
} from "./courseFormData";
import styles from "./CourseForm.module.css";

/** {@link CourseScheduleFields}의 속성. */
export interface CourseScheduleFieldsProps {
  schedules: readonly ScheduleRowValues[];
  rooms: readonly RoomResponse[];
  showBuilding: boolean;
  usedTimes: readonly TimeRange[];
  /** 끝 시각 빠른 채우기 버튼에 띄울 수업 길이 목록(분). 없으면 기본 5개. */
  durationPresets?: readonly number[];
  conflictCheck: RoomScheduleCheck;
  error?: string;
  disabled?: boolean;
  onFirstInputRef: (element: HTMLElement | null) => void;
  onChangeSchedules: (schedules: ScheduleRowValues[]) => void;
}

/** 강좌 추가·고치기 대화상자의 수업 시간 묶음. 요일 토글, 24시간 시각 입력, 빠른 길이 채우기, 강의실과 겹침 확인을 함께 보여 준다. */
export function CourseScheduleFields({
  schedules,
  rooms,
  showBuilding,
  usedTimes,
  durationPresets = DEFAULT_COURSE_DURATIONS,
  conflictCheck,
  error,
  disabled = false,
  onFirstInputRef,
  onChangeSchedules,
}: CourseScheduleFieldsProps) {
  const baseId = useId();
  const labelId = `${baseId}-label`;
  const errorId = `${baseId}-error`;
  const startOptionsId = `${baseId}-start-options`;

  const changeRow = (key: number, patch: Partial<ScheduleRowValues>) =>
    onChangeSchedules(
      schedules.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );

  return (
    <div
      role="group"
      aria-labelledby={labelId}
      aria-describedby={error ? errorId : undefined}
      className={styles.schedulePanel}
    >
      <div className={styles.scheduleHeader}>
        <div className={styles.labelRow}>
          <p id={labelId} className={styles.groupLabel}>
            수업 시간
          </p>
          <span className={styles.requiredMark} aria-hidden="true">
            *
          </span>
        </div>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={disabled}
          onClick={() => onChangeSchedules(addScheduleRow(schedules))}
        >
          + 시간 추가
        </Button>
      </div>

      <datalist id={startOptionsId}>
        {START_TIME_OPTIONS.map((option) => (
          <option key={option} value={option} />
        ))}
      </datalist>

      <div className={styles.rows}>
        {schedules.map((row, index) => {
          const number = index + 1;
          const startId = `${baseId}-start-${row.key}`;
          const endId = `${baseId}-end-${row.key}`;
          const roomId = `${baseId}-room-${row.key}`;
          const usedTimeId = `${baseId}-used-${row.key}`;
          const normalizedStart = normalizeTimeInput(row.start);
          const normalizedEnd = normalizeTimeInput(row.end);
          const normalizedRangeLabel = timeRangeLabel({
            start: normalizedStart,
            end: normalizedEnd,
          });

          return (
            <div key={row.key} className={styles.slotCard}>
              <div className={styles.slotTop}>
                <div className={styles.weekdayGroup}>
                  <span className={styles.slotFieldLabel}>요일</span>
                  <div
                    className={styles.dayChips}
                    role="group"
                    aria-label={`${number}번째 요일 선택`}
                  >
                    {WEEKDAYS.map((label, dayIndex) => {
                      const day = dayIndex + 1;
                      const checked = row.weekdays.includes(day);
                      return (
                        <label
                          key={label}
                          className={[
                            styles.dayChip,
                            checked ? styles.dayChipSelected : "",
                            disabled ? styles.dayChipDisabled : "",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          <input
                            ref={
                              index === 0 && dayIndex === 0
                                ? onFirstInputRef
                                : undefined
                            }
                            type="checkbox"
                            className={styles.dayInput}
                            aria-label={`${number}번째 ${label}요일`}
                            checked={checked}
                            disabled={disabled}
                            onChange={() =>
                              changeRow(row.key, {
                                weekdays: toggleScheduleWeekday(
                                  row.weekdays,
                                  day,
                                ),
                              })
                            }
                          />
                          {label}
                        </label>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  className={styles.deleteSlotButton}
                  aria-label={`${number}번째 수업 시간 삭제`}
                  // 수업 시간은 한 줄 이상이라 마지막 묶음은 삭제할 수 없음 (BR-T4)
                  disabled={disabled || schedules.length === 1}
                  onClick={() =>
                    onChangeSchedules(
                      schedules.filter((other) => other.key !== row.key),
                    )
                  }
                >
                  삭제
                </button>
              </div>

              <div className={styles.slotBottom}>
                <div className={styles.timeRangeGroup}>
                  <div className={styles.slotField}>
                    <label htmlFor={startId} className={styles.slotFieldLabel}>
                      시작 시각
                      <span className={styles.requiredMark} aria-hidden="true">
                        {" "}
                        *
                      </span>
                    </label>
                    <input
                      id={startId}
                      className={`${styles.control} ${styles.timeInput}`}
                      type="text"
                      inputMode="numeric"
                      list={startOptionsId}
                      placeholder="예: 10:00"
                      aria-label={`${number}번째 시작 시각`}
                      disabled={disabled}
                      value={row.start}
                      onChange={(event) =>
                        changeRow(row.key, { start: event.target.value })
                      }
                      onBlur={(event) => {
                        const next = normalizeTimeInput(event.target.value);
                        if (next !== row.start) {
                          changeRow(row.key, { start: next });
                        }
                      }}
                    />
                  </div>

                  <span className={styles.tilde} aria-hidden="true">
                    ~
                  </span>

                  <div className={styles.slotField}>
                    <label htmlFor={endId} className={styles.slotFieldLabel}>
                      종료 시각
                      <span className={styles.requiredMark} aria-hidden="true">
                        {" "}
                        *
                      </span>
                    </label>
                    <input
                      id={endId}
                      className={`${styles.control} ${styles.timeInput}`}
                      type="text"
                      inputMode="numeric"
                      placeholder="예: 11:00"
                      aria-label={`${number}번째 종료 시각`}
                      disabled={disabled}
                      value={row.end}
                      onChange={(event) =>
                        changeRow(row.key, { end: event.target.value })
                      }
                      onBlur={(event) => {
                        const next = normalizeTimeInput(event.target.value);
                        if (next !== row.end) {
                          changeRow(row.key, { end: next });
                        }
                      }}
                    />
                  </div>
                </div>

                <div className={`${styles.slotField} ${styles.roomField}`}>
                  <label htmlFor={roomId} className={styles.slotFieldLabel}>
                    강의실 (선택)
                  </label>
                  <select
                    id={roomId}
                    className={`${styles.control} ${styles.room}`}
                    aria-label={`${number}번째 강의실`}
                    disabled={disabled}
                    value={row.roomId}
                    onChange={(event) =>
                      changeRow(row.key, { roomId: event.target.value })
                    }
                  >
                    <option value="">강의실 없음</option>
                    {rooms.map((room) => (
                      <option key={room.id} value={room.id}>
                        {roomLabel(room, showBuilding)}
                      </option>
                    ))}
                  </select>
                </div>

                {usedTimes.length > 0 && (
                  <div className={styles.slotField}>
                    <label
                      htmlFor={usedTimeId}
                      className={styles.slotFieldLabel}
                    >
                      쓴 시간대
                    </label>
                    <select
                      id={usedTimeId}
                      className={styles.control}
                      aria-label={`${number}번째 시간대 고르기`}
                      disabled={disabled}
                      value={
                        usedTimes.some(
                          (time) =>
                            timeRangeLabel(time) === normalizedRangeLabel,
                        )
                          ? normalizedRangeLabel
                          : ""
                      }
                      onChange={(event) => {
                        const range = usedTimes.find(
                          (time) => timeRangeLabel(time) === event.target.value,
                        );
                        if (range) {
                          changeRow(row.key, {
                            start: range.start,
                            end: range.end,
                          });
                        }
                      }}
                    >
                      <option value="" hidden>
                        시간대 고르기
                      </option>
                      {usedTimes.map((time) => (
                        <option
                          key={timeRangeLabel(time)}
                          value={timeRangeLabel(time)}
                        >
                          {timeRangeLabel(time)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className={styles.durationRow}>
                <span className={styles.durationLabel}>
                  끝 시각 빠르게 채우기
                </span>
                <div className={styles.durationButtons}>
                  {durationPresets.map((minutes) => {
                    const computedEnd = addMinutesToTime(
                      normalizedStart,
                      minutes,
                    );
                    const isSelected =
                      computedEnd !== null && normalizedEnd === computedEnd;
                    const label = formatDurationMinutes(minutes);
                    return (
                      <button
                        key={minutes}
                        type="button"
                        className={[
                          styles.durationChip,
                          isSelected ? styles.durationChipSelected : "",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        disabled={disabled || computedEnd === null}
                        aria-pressed={isSelected}
                        onClick={() => {
                          if (computedEnd !== null) {
                            changeRow(row.key, {
                              start: normalizedStart,
                              end: computedEnd,
                            });
                          }
                        }}
                      >
                        {computedEnd
                          ? `+${label} (${computedEnd})`
                          : `+${label}`}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {conflictCheck.kind === "ok" && (
        <p className={styles.conflictOk} role="status">
          강의실 시간 확인: {conflictCheck.roomNames.join(", ")}에 겹치는 다른
          강좌가 없습니다.
        </p>
      )}
      {conflictCheck.kind === "conflict" && (
        <p className={styles.conflictWarn} role="status">
          {(() => {
            const first = conflictCheck.conflicts[0];
            const extra =
              conflictCheck.conflicts.length > 1
                ? ` 외 ${conflictCheck.conflicts.length - 1}건`
                : "";
            return `강의실 시간 확인: ${first.roomName}에 겹치는 강좌가 있습니다 (${first.courseTitle} ${weekdayLabel(first.weekday)} ${first.start}~${first.end}${extra}).`;
          })()}
        </p>
      )}

      {error && (
        <ul id={errorId} className={styles.errors} role="alert">
          {error.split("\n").map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
