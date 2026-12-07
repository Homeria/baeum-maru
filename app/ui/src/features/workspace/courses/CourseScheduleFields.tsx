import { useId } from "react";
import type { RoomResponse } from "../../../api/generated/RoomResponse";
import { Button } from "../../../components/ui/Button";
import {
  WEEKDAYS,
  addScheduleRow,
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
  conflictCheck: RoomScheduleCheck;
  error?: string;
  disabled?: boolean;
  onFirstInputRef: (element: HTMLElement | null) => void;
  onChangeSchedules: (schedules: ScheduleRowValues[]) => void;
}

/** 강좌 추가·고치기 대화상자의 수업 시간 묶음. 요일 토글, 시각, 강의실과 겹침 확인을 함께 보여 준다. */
export function CourseScheduleFields({
  schedules,
  rooms,
  showBuilding,
  usedTimes,
  conflictCheck,
  error,
  disabled = false,
  onFirstInputRef,
  onChangeSchedules,
}: CourseScheduleFieldsProps) {
  const labelId = useId();
  const errorId = useId();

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

      <div className={styles.rows}>
        {schedules.map((row, index) => {
          const number = index + 1;
          return (
            <div key={row.key} className={styles.slotCard}>
              <div className={styles.slotTop}>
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
                <div className={styles.timePair}>
                  <input
                    className={styles.control}
                    type="time"
                    aria-label={`${number}번째 시작 시각`}
                    disabled={disabled}
                    value={row.start}
                    onChange={(event) =>
                      changeRow(row.key, { start: event.target.value })
                    }
                  />
                  <span className={styles.tilde} aria-hidden="true">
                    ~
                  </span>
                  <input
                    className={styles.control}
                    type="time"
                    aria-label={`${number}번째 종료 시각`}
                    disabled={disabled}
                    value={row.end}
                    onChange={(event) =>
                      changeRow(row.key, { end: event.target.value })
                    }
                  />
                </div>

                {usedTimes.length > 0 && (
                  <select
                    className={styles.control}
                    aria-label={`${number}번째 시간대 고르기`}
                    disabled={disabled}
                    value={
                      usedTimes.some(
                        (time) => timeRangeLabel(time) === timeRangeLabel(row),
                      )
                        ? timeRangeLabel(row)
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
                      쓴 시간대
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
                )}

                <select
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
                      강의실: {roomLabel(room, showBuilding)}
                    </option>
                  ))}
                </select>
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
