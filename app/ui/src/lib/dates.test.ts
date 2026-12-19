import { describe, expect, test } from "vitest";
import {
  formatHostDateTime,
  formatLocalDateMinute,
  formatLocalDateTime,
  formatRelativeDateTime,
  todayText,
} from "./dates";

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

describe("formatLocalDateMinute", () => {
  test("초를 빼고 이 PC의 시각으로 보여 주며 잘못된 값은 -로 돌려준다", () => {
    const iso = new Date(2026, 10, 15, 9, 5, 42).toISOString();

    expect(formatLocalDateMinute(iso)).toBe("2026-11-15 09:05");
    expect(formatLocalDateMinute("not-a-date")).toBe("-");
  });
});

describe("formatHostDateTime", () => {
  test("초를 떼고 날짜와 시각 사이를 띄운다", () => {
    expect(formatHostDateTime("2026-11-23T09:05:30")).toBe("2026-11-23 09:05");
  });
});

describe("formatRelativeDateTime", () => {
  const now = new Date(2026, 5, 10, 14, 30, 0);

  test("방금 전·오늘·어제·이전 날짜를 알맞게 표기한다", () => {
    expect(
      formatRelativeDateTime(
        new Date(2026, 5, 10, 14, 29, 0).toISOString(),
        now,
      ),
    ).toBe("방금 전");
    expect(
      formatRelativeDateTime(
        new Date(2026, 5, 10, 9, 42, 0).toISOString(),
        now,
      ),
    ).toBe("오늘 09:42");
    expect(
      formatRelativeDateTime(
        new Date(2026, 5, 9, 16, 15, 0).toISOString(),
        now,
      ),
    ).toBe("어제 16:15");
    expect(
      formatRelativeDateTime(
        new Date(2026, 4, 20, 11, 0, 0).toISOString(),
        now,
      ),
    ).toBe("2026-05-20");
  });
});
