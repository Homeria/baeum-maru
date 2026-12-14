import { expect, test } from "vitest";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import { courseCountsByReference } from "./courseCounts";

const COURSES: readonly CourseResponse[] = [
  {
    id: 1,
    termId: 10,
    number: null,
    subjectId: 1,
    subjectName: "서예",
    level: "초급",
    section: "A반",
    takesApplications: true,
    capacity: 20,
    instructorId: 30,
    instructorName: "김강사",
    schedules: [
      {
        weekday: 1,
        start: "10:00",
        end: "11:00",
        room: { id: 10, building: "본관", name: "201호" },
      },
      {
        weekday: 3,
        start: "10:00",
        end: "11:00",
        room: { id: 10, building: "본관", name: "201호" },
      },
    ],
  },
  {
    id: 2,
    termId: 10,
    number: null,
    subjectId: 1,
    subjectName: "서예",
    level: "중급",
    section: null,
    takesApplications: true,
    capacity: 15,
    instructorId: null,
    instructorName: null,
    schedules: [
      {
        weekday: 2,
        start: "14:00",
        end: "15:00",
        room: { id: 10, building: "본관", name: "201호" },
      },
      {
        weekday: 4,
        start: "14:00",
        end: "15:00",
        room: { id: 11, building: "별관", name: "101호" },
      },
    ],
  },
];

test("과목·강의실·강사별 강좌 수를 세며 같은 강좌의 중복 강의실은 한 번만 센다", () => {
  const counts = courseCountsByReference(COURSES);

  expect(counts.bySubject.get(1)).toBe(2);
  expect(counts.byRoom.get(10)).toBe(2);
  expect(counts.byRoom.get(11)).toBe(1);
  expect(counts.byInstructor.get(30)).toBe(1);
  expect(counts.byInstructor.size).toBe(1);
});
