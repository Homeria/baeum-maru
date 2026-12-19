import { describe, expect, test } from "vitest";
import {
  buildEditToast,
  joinToastParts,
  opaqueDiff,
  toggleDiff,
  valueDiff,
  withParen,
} from "./toastMessage";

describe("toastMessage", () => {
  test("빈 조각과 빈 괄호 보조 정보는 구분 기호까지 뺀다", () => {
    expect(joinToastParts(["홍길동(남)", "", null, "14-12345"])).toBe(
      "홍길동(남) · 14-12345",
    );
    expect(withParen("홍길동", "남")).toBe("홍길동(남)");
    expect(withParen("홍길동", "  ")).toBe("홍길동");
    expect(withParen("201호", "본관 2층")).toBe("201호(본관 2층)");
  });

  test("공백만 다른 값은 바뀐 것으로 보지 않고 빈 값은 없음으로 표시한다", () => {
    expect(valueDiff("회원번호", "14-12345", " 14-12345 ")).toBeNull();
    expect(valueDiff("생년월일", "", "1945-11-23")).toEqual({
      kind: "value",
      label: "생년월일",
      before: "없음",
      after: "1945-11-23",
    });
    expect(valueDiff("분류", "평생교육", "  ")).toEqual({
      kind: "value",
      label: "분류",
      before: "평생교육",
      after: "없음",
    });
  });

  test("수정 비교는 바뀐 없음·이름만·한두 칸·세 칸 이상 규칙을 따른다", () => {
    // 바뀐 내용 없음
    expect(
      buildEditToast({
        title: "회원 수정",
        beforeName: "홍길동",
        afterName: " 홍길동 ",
        changes: [valueDiff("회원번호", "14-12345", "14-12345")],
      }),
    ).toEqual({
      title: "회원 수정",
      detail: "홍길동 · 바뀐 내용 없음",
    });

    // 이름만 바뀜
    expect(
      buildEditToast({
        title: "회원 수정",
        beforeName: "홍길동",
        afterName: "홍길둥",
        changes: [],
      }),
    ).toEqual({
      title: "회원 수정",
      detail: "홍길동 → 홍길둥",
    });

    // 한두 칸 바뀜 (이름 변경 + 다른 칸, 토글, 값 미노출 칸 포함)
    expect(
      buildEditToast({
        title: "회원 수정",
        beforeName: "홍길동",
        afterName: "홍길동",
        changes: [
          valueDiff("회원번호", "14-12345", "17-12345"),
          valueDiff("성별", "남", "여"),
        ],
      }),
    ).toEqual({
      title: "회원 수정",
      detail: "홍길동 · 회원번호 14-12345 → 17-12345 · 성별 남 → 여",
    });

    expect(
      buildEditToast({
        title: "학기 수정",
        beforeName: "2027년 1학기",
        afterName: "2027년 1학기",
        changes: [
          toggleDiff("확정 받기", false, true),
          opaqueDiff("수업 시간", true),
        ],
      }),
    ).toEqual({
      title: "학기 수정",
      detail: "2027년 1학기 · 확정 받기 켬 · 수업 시간 변경",
    });

    // 이름 + 한 칸
    expect(
      buildEditToast({
        title: "직원 수정",
        beforeName: "김직원",
        afterName: "김관리",
        changes: [valueDiff("역할", "직원", "관리자"), opaqueDiff("PIN", true)],
      }),
    ).toEqual({
      title: "직원 수정",
      detail: "김직원 → 김관리 · 역할 직원 → 관리자 · PIN 변경",
    });

    // 세 칸 이상 바뀜
    expect(
      buildEditToast({
        title: "회원 수정",
        beforeName: "홍길동",
        afterName: "홍길동",
        changes: [
          valueDiff("회원번호", "14-12345", "17-12345"),
          valueDiff("연락처", "010-1111-2222", "010-3333-4444"),
          valueDiff("생년월일", "", "1950-01-01"),
        ],
      }),
    ).toEqual({
      title: "회원 수정",
      detail: "홍길동 · 회원번호, 연락처, 생년월일",
    });
  });
});
