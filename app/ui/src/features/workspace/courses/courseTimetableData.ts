import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { CourseStatusResponse } from "../../../api/generated/CourseStatusResponse";
import { courseInstructorLabel } from "../instructors";
import { courseName, roomLabel } from "./courseFormData";
import { isOverCapacity } from "./courseStatusData";

/** 시간표 세로 축의 한 구간(기본 2시간 단위). */
export interface TimetableBand {
  /** 구간 시작 분(자정 기준). */
  startMinutes: number;
  /** 구간 끝 분(자정 기준, 미포함). */
  endMinutes: number;
  /** 왼쪽 시각 축에 표시할 문자열(예: `09:00`). */
  label: string;
}

/** 시간표 한 칸에 들어가는 강좌 카드 데이터. */
export interface TimetableCardItem {
  key: string;
  courseId: number;
  weekday: number;
  startMinutes: number;
  timeLabel: string;
  title: string;
  roomAndInstructor: string;
  ratioLabel: string;
  unassigned: boolean;
  overCapacity: boolean;
  hasStatus: boolean;
}

/** 주간 시간표 렌더링용 격자 모델. */
export interface TimetableGrid {
  /** 표시할 요일 번호 목록(기본 1~6 월~토, 일요일 수업이 있으면 7 포함). */
  weekdays: readonly number[];
  /** 시간대 구간 행 목록. */
  bands: readonly TimetableBand[];
  /** `band.label` -> `weekday` -> 해당 칸의 카드 목록. */
  cells: ReadonlyMap<string, ReadonlyMap<number, TimetableCardItem[]>>;
}

const DEFAULT_START_HOUR = 9;
const DEFAULT_END_HOUR = 17;
const BAND_HOURS = 2;

/** `HH:MM` 문자열을 자정 기준 분으로 바꾼다. 형식이 맞지 않으면 `null`. */
export function parseTimeMinutes(time: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) {
    return null;
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) {
    return null;
  }
  return hour * 60 + minute;
}

function formatHour(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}

/** 강좌 목록이 공통 조건(강의실·강사 미지정·검색어)에 맞는지 걸러낸다. */
export function filterCourses(
  courses: readonly CourseResponse[],
  options: {
    query?: string;
    roomId?: string;
    unassignedOnly?: boolean;
    instructorLabels?: ReadonlyMap<number, string>;
  },
): CourseResponse[] {
  const needle = options.query?.trim().toLowerCase() ?? "";
  const targetRoomId = options.roomId ? Number(options.roomId) : null;

  return courses.filter((course) => {
    if (options.unassignedOnly && course.instructorId !== null) {
      return false;
    }
    if (
      targetRoomId !== null &&
      !course.schedules.some((schedule) => schedule.room?.id === targetRoomId)
    ) {
      return false;
    }
    if (needle.length > 0) {
      const fullName = courseName(course).toLowerCase();
      const subject = course.subjectName.toLowerCase();
      const instructor = courseInstructorLabel(
        course,
        options.instructorLabels,
      ).toLowerCase();
      if (
        !fullName.includes(needle) &&
        !subject.includes(needle) &&
        !instructor.includes(needle)
      ) {
        return false;
      }
    }
    return true;
  });
}

/** 강좌 목록과 신청 현황으로 주간 시간표 격자를 만든다. */
export function buildTimetableGrid(
  courses: readonly CourseResponse[],
  statuses: ReadonlyMap<number, CourseStatusResponse>,
  showBuilding: boolean,
  instructorLabels?: ReadonlyMap<number, string>,
): TimetableGrid {
  const hasSunday = courses.some((course) =>
    course.schedules.some((schedule) => schedule.weekday === 7),
  );
  const weekdays = hasSunday ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5, 6];

  let minHour = DEFAULT_START_HOUR;
  let maxEndHour = DEFAULT_END_HOUR;

  for (const course of courses) {
    for (const schedule of course.schedules) {
      const startMin = parseTimeMinutes(schedule.start);
      if (startMin === null) {
        continue;
      }
      const startHour = Math.floor(startMin / 60);
      if (startHour < minHour) {
        // 2시간 간격 기준에 맞춰 시작 시각을 내림
        minHour = Math.max(
          0,
          startHour -
            ((DEFAULT_START_HOUR - startHour) % BAND_HOURS === 0 ? 0 : 1),
        );
      }
      if (startHour >= maxEndHour) {
        maxEndHour = startHour + BAND_HOURS;
      }
    }
  }

  const bands: TimetableBand[] = [];
  for (let hour = minHour; hour < maxEndHour; hour += BAND_HOURS) {
    bands.push({
      startMinutes: hour * 60,
      endMinutes: (hour + BAND_HOURS) * 60,
      label: formatHour(hour),
    });
  }

  const cells = new Map<string, Map<number, TimetableCardItem[]>>();
  for (const band of bands) {
    const byDay = new Map<number, TimetableCardItem[]>();
    for (const day of weekdays) {
      byDay.set(day, []);
    }
    cells.set(band.label, byDay);
  }

  for (const course of courses) {
    const capacity = course.takesApplications ? course.capacity : null;
    const status = capacity === null ? undefined : statuses.get(course.id);
    const hasStatus = status !== undefined;
    const count = status?.applicationCount ?? null;
    const overCapacity =
      capacity !== null && count !== null && isOverCapacity(count, capacity);
    const unassigned = course.instructorId === null;
    const instructorText = unassigned
      ? "강사 -"
      : courseInstructorLabel(course, instructorLabels);
    const title = courseName(course);
    const ratioLabel =
      capacity === null
        ? "제한 없음"
        : `${count === null ? "-" : count} / ${capacity}명`;

    course.schedules.forEach((schedule, index) => {
      const startMinutes = parseTimeMinutes(schedule.start);
      if (startMinutes === null) {
        return;
      }
      const band =
        bands.find(
          (candidate) =>
            startMinutes >= candidate.startMinutes &&
            startMinutes < candidate.endMinutes,
        ) ?? bands[bands.length - 1];
      if (!band) {
        return;
      }
      const dayBucket = cells.get(band.label)?.get(schedule.weekday);
      if (!dayBucket) {
        return;
      }
      const roomText = schedule.room
        ? roomLabel(schedule.room, showBuilding)
        : "강의실 없음";
      dayBucket.push({
        key: `${course.id}-${schedule.weekday}-${schedule.start}-${index}`,
        courseId: course.id,
        weekday: schedule.weekday,
        startMinutes,
        timeLabel: `${schedule.start}~${schedule.end}`,
        title,
        roomAndInstructor: `${roomText} · ${instructorText}`,
        ratioLabel,
        unassigned,
        overCapacity,
        hasStatus,
      });
    });
  }

  for (const byDay of cells.values()) {
    for (const items of byDay.values()) {
      items.sort(
        (a, b) =>
          a.startMinutes - b.startMinutes ||
          a.title.localeCompare(b.title, "ko"),
      );
    }
  }

  return { weekdays, bands, cells };
}
