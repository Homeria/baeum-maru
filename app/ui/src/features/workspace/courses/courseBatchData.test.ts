import { describe, expect, test } from "vitest";
import { HostError } from "../../../api/client";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { RoomResponse } from "../../../api/generated/RoomResponse";
import {
  cloneNextBatchRow,
  courseBatchErrorsFrom,
  coursesBatchAddedToast,
  createInitialBatchRow,
  findBatchRoomConflicts,
  firstBatchErrorTarget,
  summarizeBatchErrors,
  toCourseBatchRequest,
  validateBatchClientSide,
  type CourseBatchRowValues,
} from "./courseBatchData";

const ROOM_LIST: RoomResponse[] = [
  { id: 3, building: "본관", floor: 2, name: "201호" },
  { id: 4, building: "별관", floor: 3, name: "302호" },
];

describe("cloneNextBatchRow", () => {
  test("직전 줄의 수준·신청 받음·정원·강사·수업 시간을 이어받고 반은 비우며 번호는 +1 한다", () => {
    const first: CourseBatchRowValues = {
      key: 1,
      number: "101",
      level: "초급",
      section: "1반",
      takesApplications: true,
      capacity: "20",
      instructorId: "7",
      schedules: [
        { key: 1, weekdays: [1, 3], start: "10:00", end: "11:00", roomId: "3" },
      ],
    };

    const rows = cloneNextBatchRow([first]);
    expect(rows).toHaveLength(2);
    expect(rows[1]).toEqual({
      key: 2,
      number: "102",
      level: "초급",
      section: "",
      takesApplications: true,
      capacity: "20",
      instructorId: "7",
      schedules: [
        { key: 1, weekdays: [1, 3], start: "10:00", end: "11:00", roomId: "3" },
      ],
    });

    // 새 줄의 수업 시간을 바꿔도 앞 줄에 영향이 없다
    rows[1].schedules[0].weekdays.push(5);
    expect(first.schedules[0].weekdays).toEqual([1, 3]);
  });

  test("직전 번호가 비었거나 9999 이상이면 새 줄 번호는 비운다", () => {
    const emptyNumber = cloneNextBatchRow([createInitialBatchRow(1)]);
    expect(emptyNumber[1].number).toBe("");

    const maxNumber = cloneNextBatchRow([
      { ...createInitialBatchRow(1), number: "9999" },
    ]);
    expect(maxNumber[1].number).toBe("");
  });

  test("자유 수강 줄을 복사하면 신청 받음 거짓과 정원 빈 값을 유지하고 수준·강사는 이어받는다 (BR-T9)", () => {
    const openRow: CourseBatchRowValues = {
      key: 1,
      number: "203",
      level: "자유",
      section: "오전",
      takesApplications: false,
      capacity: "15",
      instructorId: "9",
      schedules: [
        { key: 1, weekdays: [2, 4], start: "15:00", end: "17:00", roomId: "3" },
      ],
    };

    const [, second] = cloneNextBatchRow([openRow]);
    expect(second).toMatchObject({
      number: "204",
      level: "자유",
      section: "",
      takesApplications: false,
      capacity: "",
      instructorId: "9",
    });
  });
});

describe("toCourseBatchRequest", () => {
  test("공통 과목 id를 모든 줄에 넣고 자유 수강 강좌는 정원을 null로 보낸다 (BR-T9)", () => {
    const rows: CourseBatchRowValues[] = [
      {
        key: 1,
        number: "101",
        level: "초급",
        section: "1반",
        takesApplications: true,
        capacity: "20",
        instructorId: "7",
        schedules: [
          {
            key: 1,
            weekdays: [3, 1],
            start: "10:00",
            end: "11:00",
            roomId: "3",
          },
        ],
      },
      {
        key: 2,
        number: "",
        level: "자유",
        section: "",
        takesApplications: false,
        capacity: "30",
        instructorId: "8",
        schedules: [
          { key: 1, weekdays: [5], start: "14:00", end: "16:00", roomId: "" },
        ],
      },
    ];

    expect(toCourseBatchRequest("5", rows)).toEqual({
      items: [
        {
          number: 101,
          subjectId: 5,
          level: "초급",
          section: "1반",
          takesApplications: true,
          capacity: 20,
          instructorId: 7,
          schedules: [
            { weekday: 1, start: "10:00", end: "11:00", roomId: 3 },
            { weekday: 3, start: "10:00", end: "11:00", roomId: 3 },
          ],
        },
        {
          number: null,
          subjectId: 5,
          level: "자유",
          section: "",
          takesApplications: false,
          capacity: null,
          instructorId: 8,
          schedules: [
            { weekday: 5, start: "14:00", end: "16:00", roomId: null },
          ],
        },
      ],
    });
  });
});

describe("validateBatchClientSide", () => {
  test("정수가 아닌 번호와 요일이 빈 수업 시간만 줄별로 골라낸다", () => {
    const rows: CourseBatchRowValues[] = [
      { ...createInitialBatchRow(1), number: "101" },
      {
        ...createInitialBatchRow(2),
        number: "12a",
        schedules: [
          { key: 1, weekdays: [], start: "10:00", end: "11:00", roomId: "" },
        ],
      },
    ];

    expect(validateBatchClientSide(rows)).toEqual({
      rows: {
        1: {
          number: "강좌 번호는 1부터 9999까지입니다",
          schedules: "수업 시간마다 요일을 하나 이상 골라 주세요",
        },
      },
      form: null,
    });
  });

  test("문제가 없으면 null을 돌려준다", () => {
    expect(validateBatchClientSide([createInitialBatchRow(1)])).toBeNull();
  });
});

describe("findBatchRoomConflicts", () => {
  const existingCourse: CourseResponse = {
    id: 10,
    termId: 1,
    number: 100,
    subjectId: 9,
    subjectName: "한국화",
    level: "중급",
    section: null,
    takesApplications: true,
    capacity: 15,
    instructorId: null,
    instructorName: null,
    schedules: [
      {
        weekday: 1,
        start: "10:30",
        end: "12:00",
        room: { id: 3, building: "본관", name: "201호" },
      },
    ],
  };

  test("기존 학기 강좌와 같은 화면의 다른 줄 겹침을 함께 찾아낸다", () => {
    const rows: CourseBatchRowValues[] = [
      {
        ...createInitialBatchRow(1),
        level: "초급",
        section: "1반",
        schedules: [
          { key: 1, weekdays: [3], start: "10:00", end: "11:00", roomId: "3" },
        ],
      },
      {
        ...createInitialBatchRow(2),
        level: "초급",
        section: "2반",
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
    ];

    const result = findBatchRoomConflicts(
      1,
      rows,
      "에어로빅",
      [existingCourse],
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
        {
          roomName: "본관 201호",
          courseTitle: "1번째 강좌(에어로빅 초급 1반)",
          weekday: 3,
          start: "10:00",
          end: "11:00",
        },
      ],
    });
  });
});

describe("courseBatchErrorsFrom", () => {
  test("422 입력 오류를 공통 과목과 줄별 칸에 나눠 붙인다", () => {
    const error = new HostError(
      422,
      "입력을 확인해 주세요",
      "INVALID_INPUT",
      null,
      [
        { field: "items[0].subjectId", message: "과목을 골라 주세요" },
        { field: "items[1].subjectId", message: "과목을 골라 주세요" },
        { field: "items[0].capacity", message: "정원을 입력해 주세요" },
        {
          field: "items[1].schedules",
          message: "1번째 수업 시간: 시작·종료 시각을 입력해 주세요",
        },
        {
          field: "items[1].schedules",
          message: "2번째 수업 시간: 종료 시각은 시작 시각보다 늦어야 합니다",
        },
      ],
    );

    const parsed = courseBatchErrorsFrom(error, 2);
    expect(parsed).toEqual({
      subjectId: "과목을 골라 주세요",
      rows: {
        0: { capacity: "정원을 입력해 주세요" },
        1: {
          schedules:
            "1번째 수업 시간: 시작·종료 시각을 입력해 주세요\n2번째 수업 시간: 종료 시각은 시작 시각보다 늦어야 합니다",
        },
      },
      form: null,
    });
    expect(firstBatchErrorTarget(parsed, 2)).toEqual({ kind: "subjectId" });
    expect(summarizeBatchErrors(parsed, 2)).toEqual({
      errorRowNumbers: [1, 2],
      totalFieldErrors: 3,
    });
  });

  test("422 items 건수 오류는 전체 문구로 붙인다", () => {
    const error = new HostError(
      422,
      "입력을 확인해 주세요",
      "INVALID_INPUT",
      null,
      [
        {
          field: "items",
          message: "강좌는 한 번에 50개까지 추가할 수 있습니다",
        },
      ],
    );

    expect(courseBatchErrorsFrom(error, 51)).toEqual({
      subjectId: undefined,
      rows: {},
      form: "강좌는 한 번에 50개까지 추가할 수 있습니다",
    });
  });

  test("409 같은 강좌 겹침(BR-T3)을 반 칸에 붙인다", () => {
    const error = new HostError(
      409,
      "같은 강좌가 있습니다",
      "DUPLICATE_COURSE",
      "BR-T3",
      [
        {
          field: "items[1].section",
          message: "1번째 강좌와 과목·수준·반이 같습니다",
        },
      ],
    );

    const parsed = courseBatchErrorsFrom(error, 2);
    expect(parsed).toEqual({
      subjectId: undefined,
      rows: {
        1: { section: "1번째 강좌와 과목·수준·반이 같습니다" },
      },
      form: null,
    });
    expect(firstBatchErrorTarget(parsed, 2)).toEqual({
      kind: "row",
      index: 1,
      field: "section",
    });
  });

  test("409 강좌 번호 겹침(BR-T8)을 번호 칸에 붙인다", () => {
    const error = new HostError(
      409,
      "같은 강좌 번호가 있습니다",
      "DUPLICATE_COURSE_NUMBER",
      "BR-T8",
      [
        {
          field: "items[2].number",
          message: "1번째 강좌와 강좌 번호가 같습니다",
        },
      ],
    );

    const parsed = courseBatchErrorsFrom(error, 3);
    expect(parsed).toEqual({
      subjectId: undefined,
      rows: {
        2: { number: "1번째 강좌와 강좌 번호가 같습니다" },
      },
      form: null,
    });
    expect(firstBatchErrorTarget(parsed, 3)).toEqual({
      kind: "row",
      index: 2,
      field: "number",
    });
  });
});

describe("coursesBatchAddedToast", () => {
  test("1개는 단건 형식으로, 여러 개는 과목과 개수로 만든다", () => {
    const row = {
      ...createInitialBatchRow(1),
      level: "초급",
      capacity: "20",
      schedules: [
        { key: 1, weekdays: [1], start: "10:00", end: "11:00", roomId: "" },
      ],
    };
    expect(coursesBatchAddedToast("서예", [row])).toEqual({
      title: "강좌 추가",
      detail: "서예 초급 · 월 10:00~11:00 · 정원 20명",
    });
    expect(coursesBatchAddedToast("서예", [row, row, row])).toEqual({
      title: "강좌 추가",
      detail: "서예 · 3개",
    });
  });
});
