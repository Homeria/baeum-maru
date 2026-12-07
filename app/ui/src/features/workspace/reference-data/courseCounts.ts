import type { CourseResponse } from "../../../api/generated/CourseResponse";

/** 최근 학기 강좌를 과목·강의실·강사별로 센 결과. */
export interface ReferenceCourseCounts {
  bySubject: ReadonlyMap<number, number>;
  byRoom: ReadonlyMap<number, number>;
  byInstructor: ReadonlyMap<number, number>;
}

/**
 * 한 학기의 강좌 목록에서 과목·강의실·강사별 강좌 수를 집계한다.
 *
 * 한 강좌가 같은 강의실에서 주 2회 열려도 강의실 강좌 수는 1개로 센다.
 */
export function courseCountsByReference(
  courses: readonly CourseResponse[],
): ReferenceCourseCounts {
  const bySubject = new Map<number, number>();
  const byRoom = new Map<number, number>();
  const byInstructor = new Map<number, number>();

  for (const course of courses) {
    bySubject.set(course.subjectId, (bySubject.get(course.subjectId) ?? 0) + 1);

    const roomIds = new Set<number>();
    for (const schedule of course.schedules) {
      if (schedule.room !== null) {
        roomIds.add(schedule.room.id);
      }
    }
    for (const roomId of roomIds) {
      byRoom.set(roomId, (byRoom.get(roomId) ?? 0) + 1);
    }

    if (course.instructorId !== null) {
      byInstructor.set(
        course.instructorId,
        (byInstructor.get(course.instructorId) ?? 0) + 1,
      );
    }
  }

  return { bySubject, byRoom, byInstructor };
}
