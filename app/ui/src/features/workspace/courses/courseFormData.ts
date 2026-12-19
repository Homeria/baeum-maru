import { HostError } from "../../../api/client";
import type { CourseRequest } from "../../../api/generated/CourseRequest";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { RoomResponse } from "../../../api/generated/RoomResponse";
import type { ScheduleResponse } from "../../../api/generated/ScheduleResponse";
import {
  firstErrorField as firstOf,
  formErrorsFrom,
  type FormErrors,
} from "../../../api/formErrors";
import {
  buildEditToast,
  joinToastParts,
  opaqueDiff,
  valueDiff,
  type EditFieldChange,
  type ToastMessage,
} from "../../../lib/toastMessage";

/** 요일 이름. 번호(1=월 … 7=일)에서 1을 뺀 자리. */
export const WEEKDAYS = ["월", "화", "수", "목", "금", "토", "일"] as const;

/** 요일 번호(1~7)의 이름. */
export function weekdayLabel(weekday: number): string {
  return WEEKDAYS[weekday - 1] ?? "?";
}

/** 입력 칸 이름. 호스트 오류의 `field`와 같다. */
export type CourseField = keyof CourseRequest;

/**
 * 수업 시간 묶음 한 줄의 입력 값.
 *
 * 같은 시각·강의실을 쓰는 여러 요일(예: 월·수)을 한 묶음으로 편집하고,
 * 저장할 때 요일별 일정으로 펼쳐 호스트에 보낸다.
 */
export interface ScheduleRowValues {
  key: number;
  /** 선택된 요일 번호 목록(1=월 … 7=일, 오름차순). */
  weekdays: number[];
  /** HH:MM, 비웠으면 `""` */
  start: string;
  end: string;
  /** 강의실 id, 고르지 않았으면 `""` */
  roomId: string;
}

/** 입력 칸에 들어 있는 값 그대로. 고르지 않았거나 비웠으면 `""`. */
export interface CourseFormValues {
  number: string;
  subjectId: string;
  level: string;
  section: string;
  /** BR-T9: 거짓이면 자유 수강 강좌(정원 없음). */
  takesApplications: boolean;
  capacity: string;
  instructorId: string;
  schedules: ScheduleRowValues[];
}

const EMPTY_ROW: Omit<ScheduleRowValues, "key"> = {
  weekdays: [1],
  start: "",
  end: "",
  roomId: "",
};

export const EMPTY_COURSE_FORM: CourseFormValues = {
  number: "",
  subjectId: "",
  level: "",
  section: "",
  takesApplications: true,
  capacity: "",
  instructorId: "",
  schedules: [{ key: 1, ...EMPTY_ROW }],
};

/** 화면에 보이는 칸 순서. 오류가 나면 이 순서로 첫 칸에 커서를 둔다. */
export const COURSE_FIELDS: readonly CourseField[] = [
  "subjectId",
  "number",
  "level",
  "section",
  "takesApplications",
  "capacity",
  "instructorId",
  "schedules",
];

/** 수업 시간 묶음에서 요일 하나를 켜거나 끈다. 결과는 오름차순. */
export function toggleScheduleWeekday(
  weekdays: readonly number[],
  day: number,
): number[] {
  if (weekdays.includes(day)) {
    return weekdays.filter((item) => item !== day);
  }
  return [...weekdays, day].sort((a, b) => a - b);
}

/**
 * 수업 시간 묶음을 하나 더한다. 앞 묶음의 시각과 강의실을 이어받고 아직 쓰지 않은 다음 요일을 고른다.
 */
export function addScheduleRow(
  rows: readonly ScheduleRowValues[],
): ScheduleRowValues[] {
  const key = Math.max(0, ...rows.map((row) => row.key)) + 1;
  const last = rows.at(-1);
  if (!last) {
    return [...rows, { key, ...EMPTY_ROW }];
  }
  const used = new Set(rows.flatMap((row) => row.weekdays));
  const anchor = last.weekdays.at(-1) ?? 1;
  let nextDay = (anchor % 7) + 1;
  for (let step = 0; step < 7; step += 1) {
    const candidate = ((anchor + step) % 7) + 1;
    if (!used.has(candidate)) {
      nextDay = candidate;
      break;
    }
  }
  return [
    ...rows,
    {
      key,
      weekdays: [nextDay],
      start: last.start,
      end: last.end,
      roomId: last.roomId,
    },
  ];
}

/**
 * 고칠 강좌로 입력 칸을 채운다.
 *
 * 시각과 강의실이 같은 요일은 하나의 묶음으로 합쳐 편집하기 쉽게 만든다.
 */
export function courseFormValuesFrom(course: CourseResponse): CourseFormValues {
  const groups = new Map<string, ScheduleRowValues>();
  let nextKey = 1;

  for (const schedule of course.schedules) {
    const roomId = schedule.room ? String(schedule.room.id) : "";
    const groupKey = `${schedule.start}|${schedule.end}|${roomId}`;
    const existing = groups.get(groupKey);
    if (existing) {
      if (!existing.weekdays.includes(schedule.weekday)) {
        existing.weekdays = [...existing.weekdays, schedule.weekday].sort(
          (a, b) => a - b,
        );
      }
    } else {
      groups.set(groupKey, {
        key: nextKey,
        weekdays: [schedule.weekday],
        start: schedule.start,
        end: schedule.end,
        roomId,
      });
      nextKey += 1;
    }
  }

  const schedules =
    groups.size > 0 ? [...groups.values()] : [{ key: 1, ...EMPTY_ROW }];

  return {
    number: course.number === null ? "" : String(course.number),
    subjectId: String(course.subjectId),
    level: course.level ?? "",
    section: course.section ?? "",
    takesApplications: course.takesApplications,
    capacity: course.capacity === null ? "" : String(course.capacity),
    instructorId:
      course.instructorId === null ? "" : String(course.instructorId),
    schedules,
  };
}

/** 입력 칸 값을 요청 본문으로. 묶음의 요일마다 일정 한 줄로 펼쳐 보낸다. 확인은 호스트가 한다. */
export function toCourseRequest(values: CourseFormValues): CourseRequest {
  const schedules = values.schedules.flatMap((row) =>
    [...row.weekdays]
      .sort((a, b) => a - b)
      .map((weekday) => ({
        weekday,
        start: normalizeTimeInput(row.start),
        end: normalizeTimeInput(row.end),
        roomId: row.roomId === "" ? null : Number(row.roomId),
      })),
  );
  const trimmedNumber = values.number.trim();

  return {
    number: trimmedNumber === "" ? null : Number(trimmedNumber),
    subjectId: values.subjectId === "" ? null : Number(values.subjectId),
    level: values.level,
    section: values.section,
    takesApplications: values.takesApplications,
    capacity: values.takesApplications
      ? values.capacity === ""
        ? null
        : Number(values.capacity)
      : null,
    instructorId:
      values.instructorId === "" ? null : Number(values.instructorId),
    schedules,
  };
}

/** 강좌 이름. 예: `요가 초급 1반`. 삭제 확인과 알림에 쓴다. */
export function courseName(
  course: Pick<CourseResponse, "subjectName" | "level" | "section">,
): string {
  return [course.subjectName, course.level, course.section]
    .filter((part) => part !== null && part !== "")
    .join(" ");
}

/** 강의실 이름. 건물이 여럿일 때만 건물을 붙인다. 예: `본관 201호` */
export function roomLabel(
  room: { building: string; name: string },
  showBuilding: boolean,
): string {
  return showBuilding ? `${room.building} ${room.name}` : room.name;
}

/** 목록 한 줄에 보여 줄 수업 시간과 강의실. */
export interface ScheduleSummary {
  /** 예: `월·수 10:00~11:00, 금 14:00~15:00` */
  times: string;
  /** 모든 줄이 같은 강의실이면 그 이름, 강의실이 없으면 `""`. 줄마다 다르면 `times`에 붙인다. */
  room: string;
}

/**
 * 수업 시간을 짧게 줄인다. 시각이 같은 요일은 `월·수`처럼 묶는다.
 *
 * 줄은 호스트가 요일, 시작 시각 순서로 준다. 묶음 순서는 처음 나온 순서를 따른다.
 */
export function scheduleSummary(
  schedules: readonly ScheduleResponse[],
  showBuilding: boolean,
): ScheduleSummary {
  const firstRoomId = schedules[0]?.room?.id ?? null;
  const sameRoom = schedules.every(
    (schedule) => (schedule.room?.id ?? null) === firstRoomId,
  );
  const placeOf = (schedule: ScheduleResponse) =>
    schedule.room ? roomLabel(schedule.room, showBuilding) : "강의실 없음";

  const groups = new Map<string, { days: string[]; text: string }>();
  for (const schedule of schedules) {
    const time = `${schedule.start}~${schedule.end}`;
    const text = sameRoom ? time : `${time} ${placeOf(schedule)}`;
    const group = groups.get(text) ?? { days: [], text };
    group.days.push(weekdayLabel(schedule.weekday));
    groups.set(text, group);
  }
  const times = [...groups.values()]
    .map((group) => `${group.days.join("·")} ${group.text}`)
    .join(", ");

  const first = schedules[0]?.room;
  const room = !sameRoom
    ? "요일마다 다름"
    : first
      ? roomLabel(first, showBuilding)
      : "";
  return { times, room };
}

/** 수업 시간대. 예: `{ start: "10:00", end: "11:00" }` */
export interface TimeRange {
  start: string;
  end: string;
}

/** 시간대를 고르는 칸의 값. 예: `10:00~11:00` */
export function timeRangeLabel(range: TimeRange): string {
  return `${range.start}~${range.end}`;
}

/** 기본 빠른 수업 길이 선택지(분): 50분, 1시간, 1시간 30분, 1시간 50분, 2시간. */
export const DEFAULT_COURSE_DURATIONS = [50, 60, 90, 110, 120] as const;

/** 시작 시각 선택 목록(08:00~21:00, 30분 간격). */
export const START_TIME_OPTIONS: readonly string[] = Array.from(
  { length: 27 },
  (_, index) => {
    const total = 8 * 60 + index * 30;
    const hour = String(Math.floor(total / 60)).padStart(2, "0");
    const minute = String(total % 60).padStart(2, "0");
    return `${hour}:${minute}`;
  },
);

/**
 * 24시간 시각 입력을 `HH:MM`으로 정리한다.
 *
 * `9`→`09:00`, `900`→`09:00`, `1430`→`14:30`, `9:30`→`09:30`처럼 간편 입력을 받아 주고,
 * 시각으로 해석할 수 없는 글자는 그대로 돌려보내 사용자가 고칠 수 있게 한다.
 */
export function normalizeTimeInput(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return "";
  }

  let hour: number | null = null;
  let minute: number | null = null;

  const sepMatch = /^(\d{1,2})\s*[:.\s]\s*(\d{1,2})$/.exec(trimmed);
  if (sepMatch) {
    hour = Number(sepMatch[1]);
    minute = Number(sepMatch[2]);
  } else if (/^\d{1,4}$/.test(trimmed)) {
    if (trimmed.length <= 2) {
      hour = Number(trimmed);
      minute = 0;
    } else if (trimmed.length === 3) {
      hour = Number(trimmed.slice(0, 1));
      minute = Number(trimmed.slice(1));
    } else {
      hour = Number(trimmed.slice(0, 2));
      minute = Number(trimmed.slice(2));
    }
  }

  if (
    hour === null ||
    minute === null ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return trimmed;
  }

  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** 시작 시각에 수업 길이(분)를 더한 종료 시각(`HH:MM`). 24:00 이상이거나 시작 시각이 잘못됐으면 `null`. */
export function addMinutesToTime(
  start: string,
  minutes: number,
): string | null {
  const startMin = toMinutes(normalizeTimeInput(start));
  if (startMin === null || minutes <= 0) {
    return null;
  }
  const endMin = startMin + minutes;
  if (endMin >= 24 * 60) {
    return null;
  }
  const hour = String(Math.floor(endMin / 60)).padStart(2, "0");
  const minute = String(endMin % 60).padStart(2, "0");
  return `${hour}:${minute}`;
}

/** 수업 길이(분)를 한국어 문구로 바꾼다. 예: `90` → `1시간 30분`. */
export function formatDurationMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0) {
    return `${mins}분`;
  }
  if (mins === 0) {
    return `${hours}시간`;
  }
  return `${hours}시간 ${mins}분`;
}

/**
 * 학기 강좌에서 자주 쓰는 수업 길이(분)를 뽑고, 부족한 자리는 기본값으로 채운다.
 *
 * 강좌마다 실제로 쓴 길이를 많이 쓴 순서대로 고른 뒤, 화면에서 찾기 쉽게 짧은 순서로 정렬해 돌려준다.
 */
export function suggestedCourseDurations(
  courses: readonly Pick<CourseResponse, "schedules">[],
  maxCount = DEFAULT_COURSE_DURATIONS.length,
): number[] {
  const counts = new Map<number, number>();
  for (const course of courses) {
    const seenInCourse = new Set<number>();
    for (const schedule of course.schedules) {
      const startMin = toMinutes(schedule.start);
      const endMin = toMinutes(schedule.end);
      if (startMin === null || endMin === null || endMin <= startMin) {
        continue;
      }
      seenInCourse.add(endMin - startMin);
    }
    for (const duration of seenInCourse) {
      counts.set(duration, (counts.get(duration) ?? 0) + 1);
    }
  }

  const picked = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, maxCount)
    .map(([duration]) => duration);

  for (const fallback of DEFAULT_COURSE_DURATIONS) {
    if (picked.length >= maxCount) {
      break;
    }
    if (!picked.includes(fallback)) {
      picked.push(fallback);
    }
  }

  return picked.sort((a, b) => a - b);
}

/**
 * 학기 강좌들이 이미 쓰는 시간대. 겹치지 않게, 시작 시각 순서(같으면 종료 시각 순서).
 *
 * 기관마다 수업 시각이 대개 정해져 있어 새 강좌도 그중에서 고르는 일이 많다.
 */
export function usedTimeRanges(
  courses: readonly Pick<CourseResponse, "schedules">[],
): TimeRange[] {
  const ranges = new Map<string, TimeRange>();
  for (const course of courses) {
    for (const { start, end } of course.schedules) {
      ranges.set(timeRangeLabel({ start, end }), { start, end });
    }
  }
  // HH:MM은 글자 순서가 시각 순서와 같음
  return [...ranges.values()].sort(
    (a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end),
  );
}

/** 강의실 시간 겹침 한 건. */
export interface RoomScheduleConflict {
  roomName: string;
  courseTitle: string;
  weekday: number;
  start: string;
  end: string;
}

/** 강의실 시간 확인 결과. */
export type RoomScheduleCheck =
  | { kind: "idle" }
  | { kind: "ok"; roomNames: string[] }
  | { kind: "conflict"; conflicts: RoomScheduleConflict[] };

function toMinutes(time: string): number | null {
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

/**
 * 현재 편집 중인 수업 시간이 같은 학기의 다른 강좌와 같은 강의실·시간에 겹치는지 미리 확인한다.
 *
 * 저장 시 최종 검증은 호스트가 수행하며, 이 결과는 입력 중 즉시 안내하는 용도다.
 */
export function findRoomScheduleConflicts(
  rows: readonly ScheduleRowValues[],
  otherCourses: readonly CourseResponse[],
  rooms: readonly RoomResponse[],
  showBuilding: boolean,
): RoomScheduleCheck {
  const roomNameById = new Map(
    rooms.map((room) => [room.id, roomLabel(room, showBuilding)]),
  );

  const activeSlots: {
    rowKey: number;
    weekday: number;
    startMin: number;
    endMin: number;
    roomId: number;
    roomName: string;
  }[] = [];

  for (const row of rows) {
    if (row.roomId === "" || row.weekdays.length === 0) {
      continue;
    }
    const startMin = toMinutes(normalizeTimeInput(row.start));
    const endMin = toMinutes(normalizeTimeInput(row.end));
    if (startMin === null || endMin === null || startMin >= endMin) {
      continue;
    }
    const roomId = Number(row.roomId);
    const roomName = roomNameById.get(roomId);
    if (!roomName) {
      continue;
    }
    for (const weekday of row.weekdays) {
      activeSlots.push({
        rowKey: row.key,
        weekday,
        startMin,
        endMin,
        roomId,
        roomName,
      });
    }
  }

  if (activeSlots.length === 0) {
    return { kind: "idle" };
  }

  const conflicts: RoomScheduleConflict[] = [];
  const seen = new Set<string>();

  for (const slot of activeSlots) {
    for (const other of otherCourses) {
      for (const otherSchedule of other.schedules) {
        if (
          otherSchedule.room?.id !== slot.roomId ||
          otherSchedule.weekday !== slot.weekday
        ) {
          continue;
        }
        const otherStart = toMinutes(otherSchedule.start);
        const otherEnd = toMinutes(otherSchedule.end);
        if (otherStart === null || otherEnd === null) {
          continue;
        }
        if (slot.startMin < otherEnd && otherStart < slot.endMin) {
          const title = courseName(other);
          const dedupeKey = `${slot.roomId}-${other.id}-${slot.weekday}-${otherSchedule.start}-${otherSchedule.end}`;
          if (!seen.has(dedupeKey)) {
            seen.add(dedupeKey);
            conflicts.push({
              roomName: slot.roomName,
              courseTitle: title,
              weekday: slot.weekday,
              start: otherSchedule.start,
              end: otherSchedule.end,
            });
          }
        }
      }
    }
  }

  if (conflicts.length > 0) {
    return { kind: "conflict", conflicts };
  }

  const roomNames = [...new Set(activeSlots.map((slot) => slot.roomName))];
  return { kind: "ok", roomNames };
}

export type CourseFormErrors = FormErrors<CourseField>;

/**
 * 저장·삭제 실패를 칸에 나눠 붙인다.
 *
 * 수업 시간 오류는 줄마다 여러 개일 수 있어 모두 줄을 바꿔 이어 붙인다. 문장에 줄 번호가 있다.
 * 강좌 번호 겹침(BR-T8)은 번호 칸에, 같은 강좌 겹침(BR-T3)은 과목·수준·반 세 칸에 걸쳐 있어 전체 문구로.
 */
export function courseFormErrorsFrom(error: unknown): CourseFormErrors {
  const errors = formErrorsFrom(error, COURSE_FIELDS, {
    DUPLICATE_COURSE_NUMBER: "number",
  });
  if (error instanceof HostError && error.code === "INVALID_INPUT") {
    const messages = error.fields
      .filter((field) => field.field === "schedules")
      .map((field) => field.message);
    if (messages.length > 0) {
      errors.fields.schedules = messages.join("\n");
    }
  }
  return errors;
}

/** 오류가 난 칸 중 화면에서 가장 위에 있는 칸. */
export function firstErrorField(
  fields: Partial<Record<CourseField, string>>,
): CourseField | null {
  return firstOf(fields, COURSE_FIELDS);
}

/** 입력 중인 수업 시간 묶음을 `월·수 10:00~11:00` 모양으로 요약한다. */
export function scheduleRowsSummary(
  rows: readonly ScheduleRowValues[],
): string {
  const groups = new Map<string, number[]>();
  for (const row of rows) {
    const start = normalizeTimeInput(row.start);
    const end = normalizeTimeInput(row.end);
    if (start === "" || end === "" || row.weekdays.length === 0) {
      continue;
    }
    const time = `${start}~${end}`;
    const days = groups.get(time) ?? [];
    for (const day of row.weekdays) {
      if (!days.includes(day)) {
        days.push(day);
      }
    }
    groups.set(time, days);
  }
  return [...groups.entries()]
    .map(
      ([time, days]) =>
        `${[...days]
          .sort((a, b) => a - b)
          .map(weekdayLabel)
          .join("·")} ${time}`,
    )
    .join(", ");
}

function canonicalScheduleKey(rows: readonly ScheduleRowValues[]): string {
  const slots: string[] = [];
  for (const row of rows) {
    const start = normalizeTimeInput(row.start);
    const end = normalizeTimeInput(row.end);
    const roomId = row.roomId.trim();
    for (const weekday of row.weekdays) {
      slots.push(`${weekday}|${start}|${end}|${roomId}`);
    }
  }
  return slots.sort().join(";");
}

function normalizedIntegerText(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return "";
  }
  return /^\d+$/.test(trimmed) ? String(Number(trimmed)) : trimmed;
}

function courseCapacityToastText(
  takesApplications: boolean,
  capacity: string,
): string {
  if (!takesApplications) {
    return "자유 수강";
  }
  const normalized = normalizedIntegerText(capacity);
  return normalized === "" ? "" : `정원 ${normalized}명`;
}

function courseEnrollmentDiffText(
  takesApplications: boolean,
  capacity: string,
): string {
  if (!takesApplications) {
    return "자유 수강";
  }
  const normalized = normalizedIntegerText(capacity);
  return normalized === "" ? "" : `${normalized}명`;
}

/** 강좌 1개 추가 완료 토스트 문구. */
export function courseAddedToast(
  subjectName: string,
  values: Pick<
    CourseFormValues,
    "level" | "section" | "takesApplications" | "capacity" | "schedules"
  >,
): ToastMessage {
  const titleName = courseName({
    subjectName: subjectName.trim(),
    level: values.level.trim() || null,
    section: values.section.trim() || null,
  });
  return {
    title: "강좌 추가",
    detail: joinToastParts([
      titleName,
      scheduleRowsSummary(values.schedules),
      courseCapacityToastText(values.takesApplications, values.capacity),
    ]),
  };
}

function instructorToastDiff(
  beforeId: string,
  afterId: string,
  instructorLabelById: ReadonlyMap<string, string>,
): EditFieldChange | null {
  const prevId = beforeId.trim();
  const nextId = afterId.trim();
  if (prevId === nextId) {
    return null;
  }
  const prevLabel =
    prevId === "" ? "" : (instructorLabelById.get(prevId) ?? "");
  const nextLabel =
    nextId === "" ? "" : (instructorLabelById.get(nextId) ?? "");
  if (prevLabel === nextLabel) {
    return opaqueDiff("강사", true);
  }
  return valueDiff("강사", prevLabel, nextLabel);
}

/** 강좌 수정 완료 토스트 문구. 폼 초깃값과 저장한 값을 비교한다. */
export function courseUpdatedToast(
  before: CourseFormValues,
  after: CourseFormValues,
  lookups: {
    subjectNameById: ReadonlyMap<string, string>;
    instructorLabelById: ReadonlyMap<string, string>;
  },
): ToastMessage {
  const subjectOf = (id: string) => lookups.subjectNameById.get(id) ?? "";
  const nameOf = (values: CourseFormValues) =>
    courseName({
      subjectName: subjectOf(values.subjectId),
      level: values.level.trim() || null,
      section: values.section.trim() || null,
    });
  const beforeName = nameOf(before);
  const afterName = nameOf(after);
  // 합친 강좌 이름이 같더라도 과목·수준·반 칸이 바뀌었으면 각 칸을 비교해 보여 준다
  const identityChanges: (EditFieldChange | null)[] =
    beforeName === afterName
      ? [
          before.subjectId !== after.subjectId
            ? subjectOf(before.subjectId) === subjectOf(after.subjectId)
              ? opaqueDiff("과목", true)
              : valueDiff(
                  "과목",
                  subjectOf(before.subjectId),
                  subjectOf(after.subjectId),
                )
            : null,
          valueDiff("수준", before.level, after.level),
          valueDiff("반", before.section, after.section),
        ]
      : [];

  return buildEditToast({
    title: "강좌 수정",
    beforeName,
    afterName,
    changes: [
      ...identityChanges,
      valueDiff(
        "강좌 번호",
        normalizedIntegerText(before.number),
        normalizedIntegerText(after.number),
      ),
      valueDiff(
        "정원",
        courseEnrollmentDiffText(before.takesApplications, before.capacity),
        courseEnrollmentDiffText(after.takesApplications, after.capacity),
      ),
      instructorToastDiff(
        before.instructorId,
        after.instructorId,
        lookups.instructorLabelById,
      ),
      opaqueDiff(
        "수업 시간",
        canonicalScheduleKey(before.schedules) !==
          canonicalScheduleKey(after.schedules),
      ),
    ],
  });
}

/** 강좌 삭제 완료 토스트 문구. */
export function courseDeletedToast(
  course: Pick<CourseResponse, "subjectName" | "level" | "section">,
): ToastMessage {
  return {
    title: "강좌 삭제",
    detail: courseName(course),
  };
}
