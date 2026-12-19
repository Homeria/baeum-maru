import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import {
  CHANGE_KEYS,
  LIVE_QUERY_KEYS,
  configureLiveQueryCache,
} from "./changeKeys";

describe("CHANGE_KEYS", () => {
  it("강좌 현황은 신청·선발·강좌·학기 변경 알림으로 다시 받는다", () => {
    expect(CHANGE_KEYS.application).toContain("course-statuses");
    expect(CHANGE_KEYS.selection).toContain("course-statuses");
    expect(CHANGE_KEYS.course).toContain("course-statuses");
    expect(CHANGE_KEYS.term).toContain("course-statuses");
  });

  it("학기 강좌 수, 우선 배정 사유 사용 수, 선발 결과 확정 받기 변경을 연결한다", () => {
    expect(CHANGE_KEYS.course).toContain("terms");
    expect(CHANGE_KEYS.application).toContain("priority-reasons");
    expect(CHANGE_KEYS.term).toContain("selection-result");
  });

  it("기관 이름 변경 알림은 설정 상태를 다시 받는다", () => {
    expect(CHANGE_KEYS.organization).toContain("setupStatus");
  });

  it("공용 메모와 직원 변경 알림은 공용 메모 목록을 다시 받는다", () => {
    expect(CHANGE_KEYS.shared_memo).toContain("shared-memos");
    expect(CHANGE_KEYS.staff).toContain("shared-memos");
  });
});

describe("configureLiveQueryCache", () => {
  it("변경 알림으로 갱신되는 조회에만 staleTime Infinity를 건다", () => {
    const queryClient = new QueryClient();
    configureLiveQueryCache(queryClient);

    for (const key of LIVE_QUERY_KEYS) {
      expect(queryClient.getQueryDefaults([key]).staleTime).toBe(Infinity);
    }
    expect(queryClient.getQueryDefaults(["course-statuses", 1]).staleTime).toBe(
      Infinity,
    );
    expect(queryClient.getQueryDefaults(["terms"]).staleTime).toBe(Infinity);
    expect(queryClient.getQueryDefaults(["shared-memos"]).staleTime).toBe(
      Infinity,
    );
  });

  it("로그인·접속 기록·설정 상태 조회는 매번 다시 받도록 제외한다", () => {
    const queryClient = new QueryClient();
    configureLiveQueryCache(queryClient);

    expect(queryClient.getQueryDefaults(["staff"]).staleTime).toBeUndefined();
    expect(
      queryClient.getQueryDefaults(["loginStaff"]).staleTime,
    ).toBeUndefined();
    expect(
      queryClient.getQueryDefaults(["access-logs"]).staleTime,
    ).toBeUndefined();
    expect(
      queryClient.getQueryDefaults(["setupStatus"]).staleTime,
    ).toBeUndefined();
  });
});
