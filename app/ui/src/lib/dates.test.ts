import { describe, expect, test } from "vitest";
import { formatHostDateTime, formatLocalDateTime, todayText } from "./dates";

describe("todayText", () => {
  test("이 PC의 날짜를 YYYY-MM-DD로", () => {
    expect(todayText(new Date(2027, 0, 5, 23, 59))).toBe("2027-01-05");
  });
});

describe("formatLocalDateTime", () => {
  test("이 PC의 시각으로 보여 준다", () => {
    // 이 PC의 2026-11-15 09:05:03을 호스트가 UTC로 보낸 것
    const iso = new Date(2026, 10, 15, 9, 5, 3).toISOString();

    expect(formatLocalDateTime(iso)).toBe("2026-11-15 09:05:03");
  });
});

describe("formatHostDateTime", () => {
  test("초를 떼고 날짜와 시각 사이를 띄운다", () => {
    expect(formatHostDateTime("2026-11-23T09:05:30")).toBe("2026-11-23 09:05");
  });
});
