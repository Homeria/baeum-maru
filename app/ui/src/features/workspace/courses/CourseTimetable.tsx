import type { UseQueryResult } from "@tanstack/react-query";
import type { CourseListResponse } from "../../../api/generated/CourseListResponse";
import type { CourseStatusResponse } from "../../../api/generated/CourseStatusResponse";
import type { RoomResponse } from "../../../api/generated/RoomResponse";
import { Card } from "../../../components/surface/Card";
import listStyles from "../../../components/surface/ListCard.module.css";
import { NoticeBanner } from "../../../components/surface/NoticeBanner";
import { Button } from "../../../components/ui/Button";
import { roomLabel, weekdayLabel } from "./courseFormData";
import {
  buildTimetableGrid,
  filterCourses,
  type TimetableCardItem,
} from "./courseTimetableData";
import styles from "./CourseTimetable.module.css";

/** {@link CourseTimetable}의 속성. */
export interface CourseTimetableProps {
  courses: UseQueryResult<CourseListResponse>;
  /** 강좌 id별 신청·선발 현황 맵. */
  statuses: ReadonlyMap<number, CourseStatusResponse>;
  /** 강의실 필터에 넣을 전체 강의실 목록. */
  rooms: readonly RoomResponse[];
  /** 강의실 이름에 건물을 붙일지. */
  showBuilding: boolean;
  /** 강사 id별 표시 이름 맵. */
  instructorLabels?: ReadonlyMap<number, string>;
  /** 현재 고른 강의실 필터(`""`이면 전체). */
  roomFilter: string;
  onRoomFilterChange: (roomId: string) => void;
  /** 강사 미지정 강좌만 볼지 여부. */
  unassignedOnly: boolean;
  onUnassignedOnlyChange: (checked: boolean) => void;
  /** 고치는 중인 강좌 id. */
  selectedId: number | null;
  /** 강좌를 추가하거나 고칠 수 있는지 여부. */
  canEdit: boolean;
  onSelect: (id: number) => void;
  onCreate: () => void;
}

function TimetableCard({
  item,
  selected,
  canEdit,
  onSelect,
}: {
  item: TimetableCardItem;
  selected: boolean;
  canEdit: boolean;
  onSelect: (id: number) => void;
}) {
  const toneClass = item.hasStatus
    ? item.overCapacity
      ? styles.cardOver
      : styles.cardWithin
    : styles.cardNeutral;
  const className = [
    styles.card,
    toneClass,
    selected ? styles.cardSelected : "",
    canEdit ? styles.cardInteractive : "",
  ]
    .filter(Boolean)
    .join(" ");

  const body = (
    <>
      <span
        className={[
          styles.cardTime,
          item.hasStatus
            ? item.overCapacity
              ? styles.timeOver
              : styles.timeWithin
            : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {item.timeLabel}
      </span>
      <span className={styles.cardTitle}>{item.title}</span>
      <span
        className={[
          styles.cardMeta,
          item.unassigned ? styles.metaUnassigned : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {item.roomAndInstructor}
      </span>
      <span
        className={[
          styles.cardRatio,
          item.unassigned ? styles.metaUnassigned : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {item.ratioLabel}
      </span>
    </>
  );

  if (canEdit) {
    return (
      <button
        type="button"
        className={className}
        onClick={() => onSelect(item.courseId)}
      >
        {body}
      </button>
    );
  }

  return <div className={className}>{body}</div>;
}

/** 한 학기 강좌를 요일·시간대 격자로 보여 주는 주간 시간표. */
export function CourseTimetable({
  courses,
  statuses,
  rooms,
  showBuilding,
  instructorLabels,
  roomFilter,
  onRoomFilterChange,
  unassignedOnly,
  onUnassignedOnlyChange,
  selectedId,
  canEdit,
  onSelect,
  onCreate,
}: CourseTimetableProps) {
  const { data, isPending, isError, error, refetch } = courses;
  const allRows = data?.items ?? [];
  const filteredRows = filterCourses(allRows, {
    roomId: roomFilter,
    unassignedOnly,
    instructorLabels,
  });
  const grid = buildTimetableGrid(
    filteredRows,
    statuses,
    showBuilding,
    instructorLabels,
  );
  const hasFilter = roomFilter !== "" || unassignedOnly;

  return (
    <Card padding="none">
      <div className={listStyles.toolbar}>
        <search className={styles.filterGroup}>
          <select
            aria-label="강의실 필터"
            className={styles.filterSelect}
            value={roomFilter}
            onChange={(event) => onRoomFilterChange(event.target.value)}
          >
            <option value="">강의실: 전체</option>
            {rooms.map((room) => (
              <option key={room.id} value={room.id}>
                강의실: {roomLabel(room, showBuilding)}
              </option>
            ))}
          </select>
          <label className={styles.checkboxBox}>
            <input
              type="checkbox"
              checked={unassignedOnly}
              onChange={(event) => onUnassignedOnlyChange(event.target.checked)}
            />
            <span>강사 미지정만</span>
          </label>
          <p className={styles.legend}>
            파랑: 정원 초과(추첨 예정) · 초록: 정원 내(전원 당첨) · 주황
            &lsquo;-&rsquo;: 강사 미지정
          </p>
        </search>

        {canEdit && (
          <Button variant="primary" onClick={onCreate}>
            + 강좌 추가
          </Button>
        )}
      </div>

      <div className={styles.body}>
        {isPending ? (
          <NoticeBanner message="주간 시간표를 불러오는 중입니다…" />
        ) : isError ? (
          <NoticeBanner
            tone="error"
            message={error.message}
            actionLabel="다시 해 보기"
            onAction={() => void refetch()}
          />
        ) : filteredRows.length === 0 ? (
          <p className={styles.empty}>
            {hasFilter
              ? "조건에 맞는 강좌가 없습니다."
              : canEdit
                ? "이 학기에 등록된 강좌가 없습니다. 오른쪽 위의 + 강좌 추가 버튼으로 추가해 주세요."
                : "이 학기에 등록된 강좌가 없습니다."}
          </p>
        ) : (
          <div className={styles.gridWrap}>
            <table className={styles.table}>
              <caption className="visually-hidden">주간 시간표</caption>
              <thead>
                <tr>
                  <th scope="col" className={styles.timeHeader}>
                    시각
                  </th>
                  {grid.weekdays.map((day) => (
                    <th key={day} scope="col" className={styles.dayHeader}>
                      {weekdayLabel(day)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {grid.bands.map((band) => {
                  const rowMap = grid.cells.get(band.label);
                  return (
                    <tr key={band.label}>
                      <th scope="row" className={styles.timeCell}>
                        {band.label}
                      </th>
                      {grid.weekdays.map((day) => {
                        const items = rowMap?.get(day) ?? [];
                        return (
                          <td key={day} className={styles.dayCell}>
                            {items.length > 0 && (
                              <div className={styles.cardStack}>
                                {items.map((item) => (
                                  <TimetableCard
                                    key={item.key}
                                    item={item}
                                    selected={selectedId === item.courseId}
                                    canEdit={canEdit}
                                    onSelect={onSelect}
                                  />
                                ))}
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Card>
  );
}
