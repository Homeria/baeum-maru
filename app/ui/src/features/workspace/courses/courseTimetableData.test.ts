import { describe, expect, test } from "vitest";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import { courseStatusesById } from "./courseStatusData";
import { buildTimetableGrid, filterCourses } from "./courseTimetableData";

const SAMPLE_COURSES: CourseResponse[] = [
  {
    id: 1,
    termId: 1,
    number: null,
    subjectId: 10,
    subjectName: "서예",
    level: "초급",
    section: "A반",
    takesApplications: true,
    capacity: 15,
    instructorId: 100,
    instructorName: "박서예",
    schedules: [
      {
        weekday: 1,
        start: "10:00",
        end: "11:30",
        room: { id: 1, building: "본관", name: "201호" },
      },
      {
        weekday: 3,
        start: "10:00",
        end: "11:30",
        room: { id: 1, building: "본관", name: "201호" },
      },
    ],
  },
  {
    id: 2,
    termId: 1,
    number: null,
    subjectId: 11,
    subjectName: "라인댄스",
    level: null,
    section: null,
    takesApplications: true,
    capacity: 20,
    instructorId: null,
    instructorName: null,
    schedules: [
      {
        weekday: 2,
        start: "13:30",
        end: "15:00",
        room: { id: 2, building: "본관", name: "체육관" },
      },
    ],
  },
];

describe("filterCourses", () => {
  test("검색어·강의실·강사 미지정 조건을 함께 적용한다", () => {
    expect(
      filterCourses(SAMPLE_COURSES, { query: "박서예" }).map((c) => c.id),
    ).toEqual([1]);
    expect(
      filterCourses(SAMPLE_COURSES, { roomId: "2" }).map((c) => c.id),
    ).toEqual([2]);
    expect(
      filterCourses(SAMPLE_COURSES, { unassignedOnly: true }).map((c) => c.id),
    ).toEqual([2]);
  });
});

describe("buildTimetableGrid", () => {
  test("기본 월~토 6일과 09:00~15:00 시간대에 정원·강사 미지정 카드를 배치한다", () => {
    const statuses = courseStatusesById([
      {
        courseId: 1,
        applicationCount: 22,
        guaranteedCount: 0,
        selectionStage: "not_drawn",
        selectionSummary: null,
      },
      {
        courseId: 2,
        applicationCount: 14,
        guaranteedCount: 0,
        selectionStage: "not_drawn",
        selectionSummary: null,
      },
    ]);

    const grid = buildTimetableGrid(SAMPLE_COURSES, statuses, false);
    expect(grid.weekdays).toEqual([1, 2, 3, 4, 5, 6]);
    expect(grid.bands.map((band) => band.label)).toEqual([
      "09:00",
      "11:00",
      "13:00",
      "15:00",
    ]);

    const monMorning = grid.cells.get("09:00")?.get(1) ?? [];
    expect(monMorning).toHaveLength(1);
    expect(monMorning[0]).toMatchObject({
      title: "서예 초급 A반",
      timeLabel: "10:00~11:30",
      roomAndInstructor: "201호 · 박서예",
      ratioLabel: "22 / 15명",
      overCapacity: true,
      unassigned: false,
    });

    const wedMorning = grid.cells.get("09:00")?.get(3) ?? [];
    expect(wedMorning).toHaveLength(1);

    const tueAfternoon = grid.cells.get("13:00")?.get(2) ?? [];
    expect(tueAfternoon[0]).toMatchObject({
      title: "라인댄스",
      roomAndInstructor: "체육관 · 강사 -",
      ratioLabel: "14 / 20명",
      overCapacity: false,
      unassigned: true,
    });
  });

  test("일요일 수업이나 17:00 이후 수업이 있으면 열과 행을 자동으로 넓힌다", () => {
    const sundayCourse: CourseResponse = {
      ...SAMPLE_COURSES[0],
      id: 3,
      schedules: [
        {
          weekday: 7,
          start: "17:30",
          end: "18:30",
          room: null,
        },
      ],
    };

    const grid = buildTimetableGrid([sundayCourse], new Map(), false);
    expect(grid.weekdays).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(grid.bands.map((band) => band.label)).toContain("17:00");
    expect(grid.cells.get("17:00")?.get(7)?.[0]?.roomAndInstructor).toBe(
      "강의실 없음 · 박서예",
    );
  });

  test("자유 수강 강좌는 정원 자리에 제한 없음으로 표시하고 중립 카드 상태를 쓴다", () => {
    const openCourse: CourseResponse = {
      ...SAMPLE_COURSES[1],
      id: 4,
      subjectName: "탁구",
      takesApplications: false,
      capacity: null,
    };

    const grid = buildTimetableGrid([openCourse], new Map(), false);
    const card = grid.cells.get("13:00")?.get(2)?.[0];
    expect(card).toMatchObject({
      title: "탁구",
      ratioLabel: "제한 없음",
      hasStatus: false,
      overCapacity: false,
    });
  });
});
