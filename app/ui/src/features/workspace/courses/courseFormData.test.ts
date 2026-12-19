import { describe, expect, test } from "vitest";
import { HostError } from "../../../api/client";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { RoomResponse } from "../../../api/generated/RoomResponse";
import type { ScheduleResponse } from "../../../api/generated/ScheduleResponse";
import {
  EMPTY_COURSE_FORM,
  addMinutesToTime,
  addScheduleRow,
  courseAddedToast,
  courseDeletedToast,
  courseFormErrorsFrom,
  courseFormValuesFrom,
  courseName,
  courseUpdatedToast,
  findRoomScheduleConflicts,
  formatDurationMinutes,
  normalizeTimeInput,
  scheduleSummary,
  suggestedCourseDurations,
  toCourseRequest,
  toggleScheduleWeekday,
  usedTimeRanges,
} from "./courseFormData";

const ROOM_201 = { id: 3, building: "본관", name: "201호" };
const ROOM_302 = { id: 4, building: "별관", name: "302호" };
const ROOM_LIST: RoomResponse[] = [
  { id: 3, building: "본관", floor: 2, name: "201호" },
  { id: 4, building: "별관", floor: 3, name: "302호" },
];

function schedule(
  weekday: number,
  start: string,
  end: string,
  room: ScheduleResponse["room"] = null,
): ScheduleResponse {
  return { weekday, start, end, room };
}

describe("toggleScheduleWeekday", () => {
  test("요일을 추가하면 오름차순으로 정렬하고, 이미 있으면 뺀다", () => {
    expect(toggleScheduleWeekday([3], 1)).toEqual([1, 3]);
    expect(toggleScheduleWeekday([1, 3], 3)).toEqual([1]);
  });
});

describe("addScheduleRow", () => {
  test("앞 묶음의 시각과 강의실을 쓰고 아직 안 쓴 다음 요일을 고른다", () => {
    const rows = [
      { key: 1, weekdays: [1, 3], start: "10:00", end: "11:00", roomId: "3" },
    ];

    expect(addScheduleRow(rows)[1]).toEqual({
      key: 2,
      weekdays: [4],
      start: "10:00",
      end: "11:00",
      roomId: "3",
    });
  });

  test("일요일 다음은 월요일", () => {
    const rows = [{ key: 5, weekdays: [7], start: "", end: "", roomId: "" }];

    expect(addScheduleRow(rows)[1]).toMatchObject({ key: 6, weekdays: [1] });
  });
});

describe("courseFormValuesFrom과 toCourseRequest", () => {
  test("고르지 않은 값은 null, 숫자 칸은 숫자로", () => {
    expect(toCourseRequest(EMPTY_COURSE_FORM)).toEqual({
      number: null,
      subjectId: null,
      level: "",
      section: "",
      takesApplications: true,
      capacity: null,
      instructorId: null,
      schedules: [{ weekday: 1, start: "", end: "", roomId: null }],
    });
  });

  test("시각·강의실이 같은 요일은 한 묶음으로 합치고 저장 시 요일별로 펼친다", () => {
    const values = courseFormValuesFrom({
      id: 1,
      termId: 1,
      number: 101,
      subjectId: 2,
      subjectName: "서예",
      level: "초급",
      section: "A반",
      takesApplications: true,
      capacity: 15,
      instructorId: 7,
      instructorName: "박서예",
      schedules: [
        schedule(1, "10:00", "11:30", ROOM_201),
        schedule(3, "10:00", "11:30", ROOM_201),
      ],
    });

    expect(values.number).toBe("101");
    expect(values.takesApplications).toBe(true);
    expect(values.schedules).toEqual([
      { key: 1, weekdays: [1, 3], start: "10:00", end: "11:30", roomId: "3" },
    ]);

    expect(toCourseRequest(values)).toEqual({
      number: 101,
      subjectId: 2,
      level: "초급",
      section: "A반",
      takesApplications: true,
      capacity: 15,
      instructorId: 7,
      schedules: [
        { weekday: 1, start: "10:00", end: "11:30", roomId: 3 },
        { weekday: 3, start: "10:00", end: "11:30", roomId: 3 },
      ],
    });

    expect(toCourseRequest({ ...values, number: "" }).number).toBeNull();
  });

  test("자유 수강 강좌는 신청 받음이 거짓이고 정원을 null로 보낸다 (BR-T9)", () => {
    const openValues = courseFormValuesFrom({
      id: 2,
      termId: 1,
      number: 203,
      subjectId: 5,
      subjectName: "탁구",
      level: null,
      section: null,
      takesApplications: false,
      capacity: null,
      instructorId: null,
      instructorName: null,
      schedules: [schedule(2, "15:00", "17:00", ROOM_201)],
    });

    expect(openValues.takesApplications).toBe(false);
    expect(openValues.capacity).toBe("");
    expect(toCourseRequest({ ...openValues, capacity: "20" })).toMatchObject({
      takesApplications: false,
      capacity: null,
    });
  });
});

describe("findRoomScheduleConflicts", () => {
  const otherCourse: CourseResponse = {
    id: 2,
    termId: 1,
    number: null,
    subjectId: 9,
    subjectName: "한국화",
    level: "중급",
    section: null,
    takesApplications: true,
    capacity: 15,
    instructorId: null,
    instructorName: null,
    schedules: [schedule(1, "10:30", "12:00", ROOM_201)],
  };

  test("같은 강의실·요일에 겹치는 다른 강좌가 있으면 충돌 목록을 돌려준다", () => {
    const result = findRoomScheduleConflicts(
      [{ key: 1, weekdays: [1, 3], start: "10:00", end: "11:30", roomId: "3" }],
      [otherCourse],
      ROOM_LIST,
      true,
    );

    expect(result).toEqual({
      kind: "conflict",
      conflicts: [
        {
          roomName: "본관 201호",
          courseTitle: "한국화 중급",
          weekday: 1,
          start: "10:30",
          end: "12:00",
        },
      ],
    });
  });

  test("겹치는 다른 강좌가 없으면 확인된 강의실 이름을 돌려준다", () => {
    const result = findRoomScheduleConflicts(
      [{ key: 1, weekdays: [2, 4], start: "10:00", end: "11:30", roomId: "3" }],
      [otherCourse],
      ROOM_LIST,
      true,
    );

    expect(result).toEqual({ kind: "ok", roomNames: ["본관 201호"] });
  });

  test("강의실이나 시각이 비어 있으면 대기 상태를 돌려준다", () => {
    const result = findRoomScheduleConflicts(
      [{ key: 1, weekdays: [1], start: "10:00", end: "11:30", roomId: "" }],
      [otherCourse],
      ROOM_LIST,
      true,
    );

    expect(result).toEqual({ kind: "idle" });
  });
});

describe("courseName", () => {
  test("과목, 수준, 반 중 있는 것만", () => {
    expect(
      courseName({ subjectName: "요가", level: null, section: "1반" }),
    ).toBe("요가 1반");
  });
});

describe("scheduleSummary", () => {
  test("시각이 같은 요일을 묶고, 강의실이 모두 같으면 한 번만", () => {
    const schedules = [
      schedule(1, "10:00", "11:00", ROOM_201),
      schedule(3, "10:00", "11:00", ROOM_201),
      schedule(5, "14:00", "15:00", ROOM_201),
    ];

    expect(scheduleSummary(schedules, false)).toEqual({
      times: "월·수 10:00~11:00, 금 14:00~15:00",
      room: "201호",
    });
  });

  test("강의실이 줄마다 다르면 시각 옆에 붙인다", () => {
    const schedules = [
      schedule(1, "10:00", "11:00", ROOM_201),
      schedule(3, "10:00", "11:00", ROOM_302),
    ];

    expect(scheduleSummary(schedules, true)).toEqual({
      times: "월 10:00~11:00 본관 201호, 수 10:00~11:00 별관 302호",
      room: "요일마다 다름",
    });
  });

  test("강의실이 없으면 빈 글자", () => {
    expect(scheduleSummary([schedule(2, "09:00", "09:50")], false)).toEqual({
      times: "화 09:00~09:50",
      room: "",
    });
  });
});

describe("courseFormErrorsFrom", () => {
  test("수업 시간 오류는 모두 줄을 바꿔 붙인다", () => {
    const error = new HostError(
      422,
      "입력을 확인해 주세요",
      "INVALID_INPUT",
      null,
      [
        { field: "capacity", message: "정원을 입력해 주세요" },
        {
          field: "schedules",
          message: "1번째 수업 시간: 시작·종료 시각을 입력해 주세요",
        },
        {
          field: "schedules",
          message: "2번째 수업 시간: 종료 시각은 시작 시각보다 늦어야 합니다",
        },
      ],
    );

    expect(courseFormErrorsFrom(error).fields).toEqual({
      capacity: "정원을 입력해 주세요",
      schedules:
        "1번째 수업 시간: 시작·종료 시각을 입력해 주세요\n2번째 수업 시간: 종료 시각은 시작 시각보다 늦어야 합니다",
    });
  });

  test("강좌 번호 범위 밖과 중복 오류를 번호 칸에 붙인다 (BR-T8)", () => {
    const rangeError = new HostError(
      422,
      "입력을 확인해 주세요",
      "INVALID_INPUT",
      null,
      [{ field: "number", message: "강좌 번호는 1부터 9999까지입니다" }],
    );
    expect(courseFormErrorsFrom(rangeError)).toEqual({
      fields: { number: "강좌 번호는 1부터 9999까지입니다" },
      form: null,
    });

    const dupMessage =
      "이 학기에 같은 강좌 번호가 있습니다. 다른 번호를 넣어 주세요";
    const dupError = new HostError(
      409,
      dupMessage,
      "DUPLICATE_COURSE_NUMBER",
      "BR-T8",
    );
    expect(courseFormErrorsFrom(dupError)).toEqual({
      fields: { number: dupMessage },
      form: null,
    });
  });

  test("같은 강좌 겹침은 전체 문구로 (BR-T3)", () => {
    const message = "이 학기에 과목·수준·반이 모두 같은 강좌가 있습니다";
    const error = new HostError(409, message, "DUPLICATE_COURSE", "BR-T3");

    expect(courseFormErrorsFrom(error)).toEqual({ fields: {}, form: message });
  });
});

describe("usedTimeRanges", () => {
  test("겹치지 않게, 시작 시각 순서로", () => {
    const courses = [
      {
        schedules: [
          schedule(1, "14:00", "15:00"),
          schedule(3, "10:00", "11:00"),
        ],
      },
      {
        schedules: [
          schedule(2, "10:00", "11:00"),
          schedule(4, "10:00", "10:50"),
        ],
      },
    ];

    expect(usedTimeRanges(courses)).toEqual([
      { start: "10:00", end: "10:50" },
      { start: "10:00", end: "11:00" },
      { start: "14:00", end: "15:00" },
    ]);
  });
});

describe("24시간 시각 보정과 빠른 수업 길이 추천", () => {
  test("숫자만 쳐도 HH:MM으로 정리하고 잘못된 시각은 그대로 둔다", () => {
    expect(normalizeTimeInput("9")).toBe("09:00");
    expect(normalizeTimeInput("14")).toBe("14:00");
    expect(normalizeTimeInput("900")).toBe("09:00");
    expect(normalizeTimeInput("1430")).toBe("14:30");
    expect(normalizeTimeInput("9:5")).toBe("09:05");
    expect(normalizeTimeInput("10.50")).toBe("10:50");
    expect(normalizeTimeInput("2500")).toBe("2500");
    expect(normalizeTimeInput("")).toBe("");
  });

  test("시작 시각에 분을 더해 종료 시각을 계산하고 24:00 이상은 null을 돌려준다", () => {
    expect(addMinutesToTime("1000", 50)).toBe("10:50");
    expect(addMinutesToTime("10:00", 90)).toBe("11:30");
    expect(addMinutesToTime("23:00", 60)).toBeNull();
    expect(formatDurationMinutes(50)).toBe("50분");
    expect(formatDurationMinutes(60)).toBe("1시간");
    expect(formatDurationMinutes(110)).toBe("1시간 50분");
  });

  test("학기 강좌에서 쓴 길이를 우선 반영하고 부족한 자리는 기본 5개로 채워 오름차순 정렬한다", () => {
    expect(suggestedCourseDurations([])).toEqual([50, 60, 90, 110, 120]);

    const courses = [
      { schedules: [schedule(1, "10:00", "13:00")] }, // 180분
      { schedules: [schedule(2, "13:00", "16:00")] }, // 180분
      { schedules: [schedule(3, "09:00", "09:45")] }, // 45분
    ];
    expect(suggestedCourseDurations(courses)).toEqual([45, 50, 60, 90, 180]);
  });
});

describe("강좌 토스트 문구", () => {
  test("추가(일반·자유 수강)·수정·삭제 문구를 규칙대로 만든다", () => {
    const base = {
      ...EMPTY_COURSE_FORM,
      subjectId: "10",
      level: "초급",
      section: "",
      takesApplications: true,
      capacity: "20",
      schedules: [
        { key: 1, weekdays: [1], start: "10:00", end: "11:00", roomId: "3" },
      ],
    };

    expect(courseAddedToast("서예", base)).toEqual({
      title: "강좌 추가",
      detail: "서예 초급 · 월 10:00~11:00 · 정원 20명",
    });
    expect(
      courseAddedToast("탁구", {
        ...base,
        level: "",
        takesApplications: false,
        capacity: "",
      }),
    ).toEqual({
      title: "강좌 추가",
      detail: "탁구 · 월 10:00~11:00 · 자유 수강",
    });

    const lookups = {
      subjectNameById: new Map([
        ["10", "서예"],
        ["11", "요가 초급"],
        ["12", "요가"],
      ]),
      instructorLabelById: new Map([
        ["30", "김강사(9001)"],
        ["31", "김강사(9001)"],
        ["32", "이강사"],
      ]),
    };
    expect(
      courseUpdatedToast(
        base,
        {
          ...base,
          takesApplications: false,
          capacity: "",
          schedules: [
            {
              key: 1,
              weekdays: [1, 3],
              start: "10:00",
              end: "11:00",
              roomId: "3",
            },
          ],
        },
        lookups,
      ),
    ).toEqual({
      title: "강좌 수정",
      detail: "서예 초급 · 정원 20명 → 자유 수강 · 수업 시간 변경",
    });

    // 강좌 번호·강사(id 비교, 표시 이름이 같으면 '강사 변경')
    expect(
      courseUpdatedToast(
        { ...base, number: "101", instructorId: "30" },
        { ...base, number: "202", instructorId: "32" },
        lookups,
      ),
    ).toEqual({
      title: "강좌 수정",
      detail: "서예 초급 · 강좌 번호 101 → 202 · 강사 김강사(9001) → 이강사",
    });
    expect(
      courseUpdatedToast(
        { ...base, instructorId: "30" },
        { ...base, instructorId: "31" },
        lookups,
      ),
    ).toEqual({
      title: "강좌 수정",
      detail: "서예 초급 · 강사 변경",
    });
    expect(
      courseUpdatedToast(
        { ...base, instructorId: "99" },
        { ...base, instructorId: "" },
        lookups,
      ),
    ).toEqual({
      title: "강좌 수정",
      detail: "서예 초급 · 강사 변경",
    });

    // 합친 강좌 이름이 같더라도 과목·수준·반 칸이 바뀌었으면 각 칸을 비교해 보여 준다
    expect(
      courseUpdatedToast(
        { ...base, level: "초급 1반", section: "" },
        { ...base, level: "초급", section: "1반" },
        lookups,
      ),
    ).toEqual({
      title: "강좌 수정",
      detail: "서예 초급 1반 · 수준 초급 1반 → 초급 · 반 없음 → 1반",
    });
    expect(
      courseUpdatedToast(
        { ...base, subjectId: "11", level: "", section: "" },
        { ...base, subjectId: "12", level: "초급", section: "" },
        lookups,
      ),
    ).toEqual({
      title: "강좌 수정",
      detail: "요가 초급 · 과목 요가 초급 → 요가 · 수준 없음 → 초급",
    });

    expect(
      courseDeletedToast({ subjectName: "서예", level: "초급", section: null }),
    ).toEqual({
      title: "강좌 삭제",
      detail: "서예 초급",
    });
  });
});
