import type { RoomResponse } from "../../../api/generated/RoomResponse";
import { Button } from "../../../components/ui/Button";
import { StatusPill } from "../../../components/ui/StatusPill";
import {
  WEEKDAYS,
  addScheduleRow,
  roomLabel,
  timeRangeLabel,
  type ScheduleRowValues,
  type TimeRange,
} from "./courseFormData";
import styles from "./CourseForm.module.css";

export interface CourseScheduleFieldsProps {
  schedules: readonly ScheduleRowValues[];
  rooms: readonly RoomResponse[];
  showBuilding: boolean;
  usedTimes: readonly TimeRange[];
  error?: string;
  onFirstInputRef: (element: HTMLElement | null) => void;
  onChangeSchedules: (schedules: ScheduleRowValues[]) => void;
}

/** 강좌 편집 서랍의 수업 시간 줄 묶음. 줄마다 요일, 시각, 강의실을 입력한다. */
export function CourseScheduleFields({
  schedules,
  rooms,
  showBuilding,
  usedTimes,
  error,
  onFirstInputRef,
  onChangeSchedules,
}: CourseScheduleFieldsProps) {
  const changeRow = (key: number, patch: Partial<ScheduleRowValues>) =>
    onChangeSchedules(
      schedules.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );

  return (
    <fieldset
      className={styles.fieldset}
      aria-describedby={error ? "course-schedules-error" : undefined}
    >
      <legend className={styles.legendRow}>
        수업 시간
        <StatusPill tone="bad">필수</StatusPill>
      </legend>
      <div className={styles.rows}>
        {schedules.map((row, index) => {
          const number = index + 1;
          return (
            <div key={row.key} className={styles.row}>
              <span className={styles.rowNumber}>{number}</span>
              <select
                ref={(element) => {
                  if (index === 0) {
                    onFirstInputRef(element);
                  }
                }}
                className={styles.control}
                aria-label={`${number}번째 요일`}
                value={row.weekday}
                onChange={(event) =>
                  changeRow(row.key, { weekday: event.target.value })
                }
              >
                {WEEKDAYS.map((label, day) => (
                  <option key={label} value={day + 1}>
                    {label}
                  </option>
                ))}
              </select>
              {usedTimes.length > 0 && (
                <select
                  className={styles.control}
                  aria-label={`${number}번째 시간대 고르기`}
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
              <input
                className={styles.control}
                type="time"
                aria-label={`${number}번째 시작 시각`}
                value={row.start}
                onChange={(event) =>
                  changeRow(row.key, { start: event.target.value })
                }
              />
              <span>~</span>
              <input
                className={styles.control}
                type="time"
                aria-label={`${number}번째 종료 시각`}
                value={row.end}
                onChange={(event) =>
                  changeRow(row.key, { end: event.target.value })
                }
              />
              <select
                className={`${styles.control} ${styles.room}`}
                aria-label={`${number}번째 강의실`}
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
              <Button
                size="sm"
                variant="secondary"
                aria-label={`${number}번째 수업 시간 빼기`}
                // 수업 시간은 한 줄 이상이라 마지막 줄은 뺄 수 없음 (BR-T4)
                disabled={schedules.length === 1}
                onClick={() =>
                  onChangeSchedules(
                    schedules.filter((other) => other.key !== row.key),
                  )
                }
              >
                빼기
              </Button>
            </div>
          );
        })}
      </div>
      <Button
        size="sm"
        variant="secondary"
        className={styles.addButton}
        onClick={() => onChangeSchedules(addScheduleRow(schedules))}
      >
        수업 시간 더하기
      </Button>
      {error && (
        <ul id="course-schedules-error" className={styles.errors} role="alert">
          {error.split("\n").map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
