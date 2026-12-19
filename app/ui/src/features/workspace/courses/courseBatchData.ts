import { HostError } from "../../../api/client";
import type { CourseBatchRequest } from "../../../api/generated/CourseBatchRequest";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { RoomResponse } from "../../../api/generated/RoomResponse";
import type { ScheduleResponse } from "../../../api/generated/ScheduleResponse";
import {
  courseAddedToast,
  courseName,
  findRoomScheduleConflicts,
  toCourseRequest,
  type CourseField,
  type RoomScheduleCheck,
  type ScheduleRowValues,
} from "./courseFormData";
import { joinToastParts, type ToastMessage } from "../../../lib/toastMessage";

/** 한 번에 추가할 수 있는 최대 강좌 수. 서버 제한(1~50개)과 같다. */
export const COURSE_BATCH_MAX = 50;

/** 강좌 한 줄 안에서 입력·오류를 다루는 칸 이름. 과목은 상단 공통 칸에서 고른다. */
export type CourseBatchField = Exclude<CourseField, "subjectId">;

/** 한 강좌 카드 안에서 화면에 보이는 칸 순서. 오류가 나면 이 순서로 첫 칸에 커서를 둔다. */
export const COURSE_BATCH_ROW_FIELDS: readonly CourseBatchField[] = [
  "number",
  "level",
  "section",
  "takesApplications",
  "capacity",
  "instructorId",
  "schedules",
];

/** 배치 강좌 추가 화면의 강좌 한 줄 입력 값. */
export interface CourseBatchRowValues {
  key: number;
  number: string;
  level: string;
  section: string;
  /** BR-T9: 거짓이면 자유 수강 강좌(정원 없음). */
  takesApplications: boolean;
  capacity: string;
  instructorId: string;
  schedules: ScheduleRowValues[];
}

/** 강좌 한 줄의 칸별 오류 문구. */
export type CourseBatchRowErrors = Partial<Record<CourseBatchField, string>>;

/** 배치 강좌 추가 실패를 공통 과목, 줄별 칸, 전체 문구로 나눈 것. */
export interface CourseBatchErrors {
  subjectId?: string;
  rows: Record<number, CourseBatchRowErrors>;
  form: string | null;
}

/** 오류가 없는 초기 상태. */
export const NO_BATCH_ERRORS: CourseBatchErrors = { rows: {}, form: null };

/** 오류가 난 첫 입력 칸 위치. */
export type BatchErrorTarget =
  | { kind: "subjectId" }
  | { kind: "row"; index: number; field: CourseBatchField };

const DEFAULT_SCHEDULE_ROW: Omit<ScheduleRowValues, "key"> = {
  weekdays: [1],
  start: "",
  end: "",
  roomId: "",
};

/** 기본 강좌 한 줄을 만든다. */
export function createInitialBatchRow(key = 1): CourseBatchRowValues {
  return {
    key,
    number: "",
    level: "",
    section: "",
    takesApplications: true,
    capacity: "",
    instructorId: "",
    schedules: [{ key: 1, ...DEFAULT_SCHEDULE_ROW, weekdays: [1] }],
  };
}

function nextCourseNumber(raw: string): string {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return "";
  }
  const value = Number(trimmed);
  if (value < 1 || value >= 9999) {
    return "";
  }
  return String(value + 1);
}

/**
 * 직전 줄의 설정을 이어받아 다음 강좌 줄을 추가한다.
 *
 * 수준·신청 받음·정원·강사·수업 시간은 이어받고, 반은 비우며 강좌 번호는 +1 한다(1~9998 범위일 때).
 */
export function cloneNextBatchRow(
  rows: readonly CourseBatchRowValues[],
): CourseBatchRowValues[] {
  const nextKey = Math.max(0, ...rows.map((row) => row.key)) + 1;
  const last = rows.at(-1);
  if (!last) {
    return [createInitialBatchRow(nextKey)];
  }
  return [
    ...rows,
    {
      key: nextKey,
      number: nextCourseNumber(last.number),
      level: last.level,
      section: "",
      takesApplications: last.takesApplications,
      capacity: last.takesApplications ? last.capacity : "",
      instructorId: last.instructorId,
      schedules: last.schedules.map((schedule, index) => ({
        key: index + 1,
        weekdays: [...schedule.weekdays],
        start: schedule.start,
        end: schedule.end,
        roomId: schedule.roomId,
      })),
    },
  ];
}

/** 공통 과목과 각 줄의 입력 값을 배치 저장 요청 본문으로 바꾼다. */
export function toCourseBatchRequest(
  subjectId: string,
  rows: readonly CourseBatchRowValues[],
): CourseBatchRequest {
  return {
    items: rows.map((row) =>
      toCourseRequest({
        subjectId,
        number: row.number,
        level: row.level,
        section: row.section,
        takesApplications: row.takesApplications,
        capacity: row.capacity,
        instructorId: row.instructorId,
        schedules: row.schedules,
      }),
    ),
  };
}

/**
 * 요청을 보내기 전 클라이언트에서 막아야 하는 형식 오류를 확인한다.
 *
 * 숫자 범위와 필수 칸 확인은 서버가 맡고, 정수 파싱이 깨지거나 요일이 모두 빈 묶음만 먼저 거른다.
 */
export function validateBatchClientSide(
  rows: readonly CourseBatchRowValues[],
): CourseBatchErrors | null {
  const errorRows: Record<number, CourseBatchRowErrors> = {};

  rows.forEach((row, index) => {
    const rowErrors: CourseBatchRowErrors = {};
    const trimmedNumber = row.number.trim();
    if (trimmedNumber !== "" && !/^-?\d+$/.test(trimmedNumber)) {
      rowErrors.number = "강좌 번호는 1부터 9999까지입니다";
    }
    if (row.schedules.some((schedule) => schedule.weekdays.length === 0)) {
      rowErrors.schedules = "수업 시간마다 요일을 하나 이상 골라 주세요";
    }
    if (Object.keys(rowErrors).length > 0) {
      errorRows[index] = rowErrors;
    }
  });

  if (Object.keys(errorRows).length === 0) {
    return null;
  }
  return { rows: errorRows, form: null };
}

/**
 * 배치 입력 중인 한 줄의 수업 시간이 기존 학기 강좌 또는 같은 화면의 다른 줄과 강의실·시간이 겹치는지 확인한다.
 *
 * 강의실 겹침은 경고 안내용이며 저장을 막지 않는다.
 */
export function findBatchRoomConflicts(
  rowIndex: number,
  rows: readonly CourseBatchRowValues[],
  subjectName: string,
  otherCourses: readonly CourseResponse[],
  rooms: readonly RoomResponse[],
  showBuilding: boolean,
): RoomScheduleCheck {
  const target = rows[rowIndex];
  if (!target) {
    return { kind: "idle" };
  }

  const roomById = new Map(rooms.map((room) => [room.id, room]));
  const siblingCourses: CourseResponse[] = [];

  rows.forEach((row, index) => {
    if (index === rowIndex) {
      return;
    }
    const schedules: ScheduleResponse[] = [];
    for (const scheduleRow of row.schedules) {
      if (scheduleRow.roomId === "" || scheduleRow.weekdays.length === 0) {
        continue;
      }
      const room = roomById.get(Number(scheduleRow.roomId));
      if (!room) {
        continue;
      }
      for (const weekday of scheduleRow.weekdays) {
        schedules.push({
          weekday,
          start: scheduleRow.start,
          end: scheduleRow.end,
          room: {
            id: room.id,
            building: room.building,
            name: room.name,
          },
        });
      }
    }
    if (schedules.length === 0) {
      return;
    }

    const title = courseName({
      subjectName,
      level: row.level.trim() || null,
      section: row.section.trim() || null,
    });
    const siblingLabel = title
      ? `${index + 1}번째 강좌(${title})`
      : `${index + 1}번째 강좌`;

    siblingCourses.push({
      id: -(index + 1),
      termId: 0,
      number: null,
      subjectId: 0,
      subjectName: siblingLabel,
      level: null,
      section: null,
      takesApplications: row.takesApplications,
      capacity: null,
      instructorId: null,
      instructorName: null,
      schedules,
    });
  });

  return findRoomScheduleConflicts(
    target.schedules,
    [...otherCourses, ...siblingCourses],
    rooms,
    showBuilding,
  );
}

const ITEM_FIELD_PATTERN = /^items\[(\d+)\]\.(\w+)$/;

function isBatchRowField(field: string): field is CourseBatchField {
  return (COURSE_BATCH_ROW_FIELDS as readonly string[]).includes(field);
}

/**
 * 배치 강좌 저장 실패를 공통 과목, 줄별 칸, 전체 문구로 나눈다.
 *
 * - 422 `INVALID_INPUT`과 409 겹침(`DUPLICATE_COURSE`, `DUPLICATE_COURSE_NUMBER`)의
 *   `fields`에서 `items[줄].칸`을 읽어 해당 줄과 칸에 붙인다.
 * - `subjectId`는 모든 줄이 공유하므로 상단 공통 과목 칸에 한 번만 붙인다.
 * - 같은 줄의 `schedules` 오류는 모두 줄을 바꿔 이어 붙인다.
 */
export function courseBatchErrorsFrom(
  error: unknown,
  rowCount: number,
): CourseBatchErrors {
  if (!(error instanceof HostError)) {
    return { rows: {}, form: "저장하지 못했습니다. 다시 해 주세요" };
  }

  const supportsFieldMapping =
    error.code === "INVALID_INPUT" ||
    error.code === "DUPLICATE_COURSE" ||
    error.code === "DUPLICATE_COURSE_NUMBER";

  if (!supportsFieldMapping || error.fields.length === 0) {
    return { rows: {}, form: error.message };
  }

  let subjectId: string | undefined;
  const rows: Record<number, CourseBatchRowErrors> = {};
  let form: string | null = null;

  for (const { field, message } of error.fields) {
    if (field === "items") {
      form ??= message;
      continue;
    }
    const match = ITEM_FIELD_PATTERN.exec(field);
    if (!match) {
      continue;
    }
    const index = Number(match[1]);
    const subField = match[2];
    if (index < 0 || index >= rowCount) {
      continue;
    }
    if (subField === "subjectId") {
      subjectId ??= message;
      continue;
    }
    if (!isBatchRowField(subField)) {
      continue;
    }
    const rowErrors = rows[index] ?? {};
    if (subField === "schedules") {
      rowErrors.schedules = rowErrors.schedules
        ? `${rowErrors.schedules}\n${message}`
        : message;
    } else if (rowErrors[subField] === undefined) {
      rowErrors[subField] = message;
    }
    rows[index] = rowErrors;
  }

  if (
    subjectId === undefined &&
    Object.keys(rows).length === 0 &&
    form === null
  ) {
    return { rows: {}, form: error.message };
  }

  return { subjectId, rows, form };
}

/** 오류가 난 칸 중 화면에서 가장 위에 있는 위치를 돌려준다. */
export function firstBatchErrorTarget(
  errors: CourseBatchErrors,
  rowCount: number,
): BatchErrorTarget | null {
  if (errors.subjectId !== undefined) {
    return { kind: "subjectId" };
  }
  for (let index = 0; index < rowCount; index += 1) {
    const rowErrors = errors.rows[index];
    if (!rowErrors) {
      continue;
    }
    const field = COURSE_BATCH_ROW_FIELDS.find(
      (candidate) => rowErrors[candidate] !== undefined,
    );
    if (field) {
      return { kind: "row", index, field };
    }
  }
  return null;
}

/** 오류가 있는 줄 번호(1부터)와 전체 칸 오류 개수를 센다. */
export function summarizeBatchErrors(
  errors: CourseBatchErrors,
  rowCount: number,
): { errorRowNumbers: number[]; totalFieldErrors: number } {
  const errorRowNumbers: number[] = [];
  let totalFieldErrors = errors.subjectId !== undefined ? 1 : 0;

  for (let index = 0; index < rowCount; index += 1) {
    const rowErrors = errors.rows[index];
    if (!rowErrors) {
      continue;
    }
    const count = COURSE_BATCH_ROW_FIELDS.filter(
      (field) => rowErrors[field] !== undefined,
    ).length;
    if (count > 0) {
      errorRowNumbers.push(index + 1);
      totalFieldErrors += count;
    }
  }

  return { errorRowNumbers, totalFieldErrors };
}

/** 강좌 배치 추가 완료 토스트 문구. 1개면 단건 형식, 2개 이상이면 과목과 개수로 요약한다. */
export function coursesBatchAddedToast(
  subjectName: string,
  rows: readonly CourseBatchRowValues[],
): ToastMessage {
  if (rows.length === 1) {
    return courseAddedToast(subjectName, rows[0]);
  }
  return {
    title: "강좌 추가",
    detail: joinToastParts([subjectName, `${rows.length}개`]),
  };
}
