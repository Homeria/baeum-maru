import { describe, expect, test } from "vitest";
import { HostError } from "../../../api/client";
import type { RoomResponse } from "../../../api/generated/RoomResponse";
import {
  DEFAULT_BUILDING,
  buildingNames,
  firstErrorField,
  hasSeveralBuildings,
  lastUsedBuilding,
  roomCreatedToast,
  roomDeletedToast,
  roomFormErrorsFrom,
  roomFormValuesFrom,
  roomUpdatedToast,
  toRoomRequest,
} from "./roomFormData";

function room(
  id: number,
  building: string,
  name = `강의실${id}`,
): RoomResponse {
  return { id, building, floor: null, name };
}

describe("lastUsedBuilding", () => {
  test("강의실이 없으면 본관", () => {
    expect(lastUsedBuilding([])).toBe(DEFAULT_BUILDING);
  });

  test("가장 최근에 등록한 강의실의 건물", () => {
    // 목록은 건물 순서라 id 순서와 다르다
    const rooms = [room(3, "별관"), room(1, "본관"), room(2, "본관")];

    expect(lastUsedBuilding(rooms)).toBe("별관");
  });
});

describe("roomFormValuesFrom", () => {
  test("층이 없으면 빈 글자, 있으면 숫자 글자", () => {
    expect(roomFormValuesFrom(room(1, "본관", "다목적실"))).toEqual({
      name: "다목적실",
      building: "본관",
      floor: "",
    });
    expect(roomFormValuesFrom({ ...room(2, "본관"), floor: -1 }).floor).toBe(
      "-1",
    );
  });
});

describe("buildingNames", () => {
  test("겹치지 않게 가나다순", () => {
    const rooms = [room(1, "본관"), room(2, "별관"), room(3, "본관")];

    expect(buildingNames(rooms)).toEqual(["별관", "본관"]);
  });
});

describe("hasSeveralBuildings", () => {
  test("건물이 하나뿐이면 false", () => {
    expect(hasSeveralBuildings([room(1, "본관"), room(2, "본관")])).toBe(false);
    expect(hasSeveralBuildings([])).toBe(false);
  });

  test("건물이 둘 이상이면 true", () => {
    expect(hasSeveralBuildings([room(1, "본관"), room(2, "별관")])).toBe(true);
  });
});

describe("toRoomRequest", () => {
  test("층을 고르지 않았으면 null로 보낸다", () => {
    expect(
      toRoomRequest({ name: "다목적실", building: "본관", floor: "" }),
    ).toEqual({ name: "다목적실", building: "본관", floor: null });
  });

  test("고른 층은 숫자로 보낸다", () => {
    expect(
      toRoomRequest({ name: "체력단련실", building: "본관", floor: "-1" })
        .floor,
    ).toBe(-1);
  });
});

describe("roomFormErrorsFrom", () => {
  test("입력 오류는 칸마다 나눈다", () => {
    const error = new HostError(
      422,
      "입력을 확인해 주세요",
      "INVALID_INPUT",
      null,
      [
        { field: "name", message: "강의실 이름을 입력해 주세요" },
        { field: "floor", message: "층은 지하 2층부터 5층까지 고릅니다" },
      ],
    );

    expect(roomFormErrorsFrom(error)).toEqual({
      fields: {
        name: "강의실 이름을 입력해 주세요",
        floor: "층은 지하 2층부터 5층까지 고릅니다",
      },
      form: null,
    });
  });

  test("수업 시간이 쓰는 강의실을 지우려 하면 칸이 아닌 전체 문구로 (BR-R2)", () => {
    const message =
      "강좌의 수업 시간이 쓰는 강의실은 지울 수 없습니다. 지난 학기 강좌도 이 강의실을 씁니다";
    const error = new HostError(409, message, "ROOM_IN_USE", "BR-R2");

    expect(roomFormErrorsFrom(error)).toEqual({ fields: {}, form: message });
  });

  test("이름이 겹치면 이름 칸에 붙인다 (BR-R1)", () => {
    const error = new HostError(
      409,
      "같은 건물에 같은 이름의 강의실이 있습니다",
      "DUPLICATE_ROOM_NAME",
      "BR-R1",
    );

    expect(roomFormErrorsFrom(error).fields).toEqual({
      name: "같은 건물에 같은 이름의 강의실이 있습니다",
    });
  });
});

describe("firstErrorField", () => {
  test("화면에서 가장 위 칸을 고른다", () => {
    expect(firstErrorField({ floor: "a", building: "b" })).toBe("building");
  });
});

describe("강의실 토스트 문구", () => {
  test("등록·수정·삭제 문구를 규칙대로 만든다", () => {
    expect(
      roomCreatedToast({ name: "201호", building: "본관", floor: "2" }),
    ).toEqual({
      title: "강의실 등록",
      detail: "201호(본관 2층)",
    });
    expect(
      roomCreatedToast({ name: "다목적실", building: "별관", floor: "" }),
    ).toEqual({
      title: "강의실 등록",
      detail: "다목적실(별관)",
    });
    expect(
      roomUpdatedToast(
        { name: "201호", building: "본관", floor: "2" },
        { name: "201호", building: "별관", floor: "-1" },
      ),
    ).toEqual({
      title: "강의실 수정",
      detail: "201호 · 건물 본관 → 별관 · 층 2층 → 지하 1층",
    });
    expect(roomDeletedToast("201호")).toEqual({
      title: "강의실 삭제",
      detail: "201호",
    });
  });
});
