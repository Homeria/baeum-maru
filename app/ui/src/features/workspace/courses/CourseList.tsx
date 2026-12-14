import { useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import type { CourseListResponse } from "../../../api/generated/CourseListResponse";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { CourseStatusResponse } from "../../../api/generated/CourseStatusResponse";
import type { RoomResponse } from "../../../api/generated/RoomResponse";
import { Card } from "../../../components/surface/Card";
import {
  DataTable,
  type DataTableColumn,
} from "../../../components/surface/DataTable";
import listStyles from "../../../components/surface/ListCard.module.css";
import { Button } from "../../../components/ui/Button";
import { SearchInput } from "../../../components/ui/SearchInput";
import { courseInstructorLabel } from "../instructors";
import { courseName, roomLabel, scheduleSummary } from "./courseFormData";
import { isOverCapacity } from "./courseStatusData";
import { filterCourses } from "./courseTimetableData";
import styles from "./CourseList.module.css";

const PAGE_SIZE = 10;

/** {@link CourseList}의 속성. */
export interface CourseListProps {
  courses: UseQueryResult<CourseListResponse>;
  /** 강좌 id별 신청·선발 현황 맵. 아직 불러오는 중이면 비어 있다. */
  statuses: ReadonlyMap<number, CourseStatusResponse>;
  /** 강의실 필터에 넣을 전체 강의실 목록. */
  rooms: readonly RoomResponse[];
  /** 강의실 이름에 건물을 붙일지. 건물이 여럿일 때만. */
  showBuilding: boolean;
  /** 강사 id별 표시 이름 맵. 동명이인을 휴대전화 뒷자리로 구분할 때 쓴다. */
  instructorLabels?: ReadonlyMap<number, string>;
  /** 현재 고른 강의실 필터(`""`이면 전체). */
  roomFilter: string;
  onRoomFilterChange: (roomId: string) => void;
  /** 강사 미지정 강좌만 볼지 여부. */
  unassignedOnly: boolean;
  onUnassignedOnlyChange: (checked: boolean) => void;
  /** 고치는 중인 강좌. 그 줄을 강조한다. */
  selectedId: number | null;
  /** 강좌를 추가하거나 고칠 수 있는지 여부. */
  canEdit: boolean;
  onSelect: (id: number) => void;
  onCreate: () => void;
}

/**
 * 한 학기의 전체 폭 강좌 표.
 *
 * 검색어·강의실·강사 미지정 조건으로 걸러 보고, 강좌별 신청 인원과 정원 초과 여부를
 * 색과 숫자로 함께 보여 준다.
 */
export function CourseList({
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
}: CourseListProps) {
  const [query, setQuery] = useState("");
  const filterKey = `${query}|${roomFilter}|${String(unassignedOnly)}`;
  const [paging, setPaging] = useState({ key: filterKey, page: 1 });

  const { data, isPending, isError, error, refetch } = courses;
  const allRows = data?.items ?? [];
  const filteredRows = filterCourses(allRows, {
    query,
    roomId: roomFilter,
    unassignedOnly,
    instructorLabels,
  });

  const lastPage = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const rawPage = paging.key === filterKey ? paging.page : 1;
  const page = Math.min(rawPage, lastPage);
  const goTo = (next: number) => setPaging({ key: filterKey, page: next });
  const visibleRows = filteredRows.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE,
  );
  const hasFilter =
    query.trim().length > 0 || roomFilter !== "" || unassignedOnly;

  const columns: DataTableColumn<CourseResponse>[] = [
    {
      key: "number",
      header: "번호",
      width: "8%",
      render: (course) =>
        course.number === null ? (
          <span
            className={`${listStyles.mutedCell} ${styles.numberCell}`}
            aria-label="번호 없음"
          >
            -
          </span>
        ) : (
          <span className={styles.numberCell}>{course.number}</span>
        ),
    },
    {
      key: "name",
      header: "과목·수준·반",
      width: "22%",
      isRowHeader: true,
      render: (course) => (
        <span className={listStyles.primaryCell}>{courseName(course)}</span>
      ),
    },
    {
      key: "schedules",
      header: "수업 시간",
      width: "22%",
      render: (course) => {
        const summary = scheduleSummary(course.schedules, showBuilding);
        const lines = summary.times
          .split(", ")
          .filter((line) => line.length > 0);
        return (
          <div className={styles.scheduleLines}>
            {lines.map((line) => (
              <span key={line} className={styles.scheduleLine}>
                {line}
              </span>
            ))}
          </div>
        );
      },
    },
    {
      key: "room",
      header: "강의실",
      width: "13%",
      render: (course) => {
        const room = scheduleSummary(course.schedules, showBuilding).room;
        return (
          <span className={`${listStyles.mutedCell} ${styles.nowrapCell}`}>
            {room || "-"}
          </span>
        );
      },
    },
    {
      key: "instructor",
      header: "강사",
      width: "11%",
      render: (course) =>
        course.instructorId === null ? (
          <span
            className={styles.unassignedMark}
            aria-label="강사 미지정"
            title="강사 미지정"
          >
            -
          </span>
        ) : (
          <span className={styles.nowrapCell}>
            {courseInstructorLabel(course, instructorLabels)}
          </span>
        ),
    },
    {
      key: "ratio",
      header: "신청 / 정원",
      width: "13%",
      align: "right",
      render: (course) => {
        if (!course.takesApplications || course.capacity === null) {
          return (
            <span className={`${listStyles.mutedCell} ${styles.nowrapCell}`}>
              제한 없음
            </span>
          );
        }
        const status = statuses.get(course.id);
        if (!status) {
          return (
            <span className={`${listStyles.mutedCell} ${styles.nowrapCell}`}>
              - / {course.capacity}명
            </span>
          );
        }
        const over = isOverCapacity(status.applicationCount, course.capacity);
        return (
          <span
            className={[
              styles.ratioCell,
              over ? styles.overCapacity : styles.withinCapacity,
            ].join(" ")}
          >
            {status.applicationCount} / {course.capacity}명
          </span>
        );
      },
    },
  ];

  if (canEdit) {
    columns.push({
      key: "actions",
      header: "",
      width: "11%",
      align: "right",
      isAction: true,
      render: (course) => (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => onSelect(course.id)}
        >
          고치기
        </Button>
      ),
    });
  }

  return (
    <Card padding="none">
      <div className={listStyles.toolbar}>
        <search className={styles.filterGroup}>
          <SearchInput
            label="강좌 찾기"
            hideLabel
            value={query}
            onChange={setQuery}
            placeholder="강좌 이름·과목·강사 검색"
            className={styles.searchInput}
          />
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
        </search>

        {canEdit && (
          <Button variant="primary" onClick={onCreate}>
            + 강좌 추가
          </Button>
        )}
      </div>

      <div className={listStyles.tableWrap}>
        <div className={listStyles.tableBox}>
          <DataTable
            caption="강좌 목록"
            columns={columns}
            rows={visibleRows}
            getRowKey={(course) => course.id}
            selectedKey={selectedId}
            onRowClick={canEdit ? (course) => onSelect(course.id) : undefined}
            loading={isPending}
            loadingText="강좌 목록을 불러오는 중입니다…"
            error={isError ? error.message : null}
            onRetry={() => void refetch()}
            emptyMessage={
              hasFilter
                ? "조건에 맞는 강좌가 없습니다."
                : canEdit
                  ? "이 학기에 등록된 강좌가 없습니다. 오른쪽 위의 + 강좌 추가 버튼으로 추가해 주세요."
                  : "이 학기에 등록된 강좌가 없습니다."
            }
          />
        </div>
      </div>

      <div className={styles.footer}>
        <p className={styles.legend}>
          파랑: 정원 초과(추첨 예정) · 초록: 정원 내(전원 당첨) · 주황
          &lsquo;-&rsquo;: 강사 미지정
        </p>
        {filteredRows.length > 0 && (
          <div className={styles.pager}>
            <span className={styles.pageInfo}>
              {page} / {lastPage}쪽
            </span>
            {lastPage > 1 && (
              <div className={styles.pagerButtons}>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => goTo(page - 1)}
                  disabled={page <= 1}
                >
                  이전
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => goTo(page + 1)}
                  disabled={page >= lastPage}
                >
                  다음
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
