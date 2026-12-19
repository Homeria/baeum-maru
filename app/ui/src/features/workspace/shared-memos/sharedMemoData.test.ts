import { describe, expect, test } from "vitest";
import { HostError } from "../../../api/client";
import {
  SHARED_MEMO_MAX_LENGTH,
  sharedMemoCharCount,
  sharedMemoCreateFailedModal,
  sharedMemoCreatedToast,
  sharedMemoDeleteFailedModal,
  sharedMemoDeletedToast,
  sharedMemoFormErrorFrom,
  sharedMemoPreview,
} from "./sharedMemoData";

describe("sharedMemoCharCount", () => {
  test("앞뒤 공백을 빼고 줄바꿈과 코드 포인트 기준으로 글자 수를 센다", () => {
    expect(sharedMemoCharCount("   \n\t  ")).toBe(0);
    expect(sharedMemoCharCount("  가나다\n라마  ")).toBe(6);
    // 서로게이트 쌍 문자는 UTF-16 길이가 2지만 코드 포인트는 1이다
    expect(sharedMemoCharCount("  𠮷a  ")).toBe(2);
    expect(sharedMemoCharCount("가".repeat(SHARED_MEMO_MAX_LENGTH))).toBe(500);
    expect(sharedMemoCharCount("가".repeat(SHARED_MEMO_MAX_LENGTH + 1))).toBe(
      501,
    );
  });
});

describe("sharedMemoPreview", () => {
  test("짧은 메모는 그대로 두고, 2줄 초과나 60자 초과는 …으로 자른다", () => {
    expect(sharedMemoPreview("3층 에어컨 고장\n수리 요청함")).toBe(
      "3층 에어컨 고장\n수리 요청함",
    );
    expect(sharedMemoPreview("첫째 줄\n둘째 줄\n셋째 줄")).toBe(
      "첫째 줄\n둘째 줄…",
    );
    const longLine = "가".repeat(70);
    expect(sharedMemoPreview(longLine)).toBe(`${"가".repeat(60)}…`);
  });
});

describe("sharedMemoFormErrorFrom", () => {
  test("422 INVALID_INPUT의 content 칸 오류만 꺼낸다", () => {
    const error = new HostError(
      422,
      "입력값이 틀립니다",
      "INVALID_INPUT",
      null,
      [{ field: "content", message: "메모는 1자 이상 500자 이하입니다" }],
    );
    expect(sharedMemoFormErrorFrom(error)).toBe(
      "메모는 1자 이상 500자 이하입니다",
    );
    expect(
      sharedMemoFormErrorFrom(new HostError(403, "권한 없음", "NOT_ALLOWED")),
    ).toBeNull();
  });
});

describe("공용 메모 알림 문구", () => {
  test("등록·삭제 알약은 본문과 allowInAudience를 넣지 않는다", () => {
    const created = sharedMemoCreatedToast();
    const deleted = sharedMemoDeletedToast("김직원");

    expect(created).toEqual({ title: "공용 메모 등록" });
    expect(created.allowInAudience).toBeUndefined();
    expect(deleted).toEqual({ title: "공용 메모 삭제", detail: "김직원" });
    expect(deleted.allowInAudience).toBeUndefined();
  });

  test("등록 실패는 4xx 거절과 5xx·응답 없음을 구분해 재조회 여부를 정한다", () => {
    const forbidden = sharedMemoCreateFailedModal(
      new HostError(403, "권한이 없습니다", "NOT_ALLOWED"),
    );
    expect(forbidden.shouldRefetch).toBe(false);
    expect(forbidden.modal.title).toBe("공용 메모 등록 실패");
    expect(forbidden.modal.callout).toBe("권한이 없습니다");
    expect(forbidden.modal.note).toBe("메모는 저장되지 않았습니다.");
    expect(forbidden.modal.allowInAudience).toBeUndefined();

    const network = sharedMemoCreateFailedModal(
      new HostError(0, "호스트에 연결하지 못했습니다"),
    );
    expect(network.shouldRefetch).toBe(true);
    expect(network.modal.note).toBe(
      "저장됐는지 확인하지 못했습니다. 목록을 확인한 뒤 다시 해 주세요.",
    );

    const server = sharedMemoCreateFailedModal(
      new HostError(500, "서버 오류", "INTERNAL"),
    );
    expect(server.shouldRefetch).toBe(true);
  });

  test("삭제 실패는 404 안내 모달과 403·5xx·응답 없음을 구분한다", () => {
    const notFound = sharedMemoDeleteFailedModal(
      new HostError(404, "없는 메모입니다", "SHARED_MEMO_NOT_FOUND"),
    );
    expect(notFound.shouldRefetch).toBe(true);
    expect(notFound.modal).toEqual({
      tone: "info",
      title: "이미 지워진 메모",
      callout: "없는 메모입니다",
      note: "목록을 새로 불러왔습니다.",
    });

    const forbidden = sharedMemoDeleteFailedModal(
      new HostError(403, "남의 메모는 지울 수 없습니다", "NOT_ALLOWED"),
    );
    expect(forbidden.shouldRefetch).toBe(false);
    expect(forbidden.modal.title).toBe("공용 메모 삭제 실패");
    expect(forbidden.modal.callout).toBe("남의 메모는 지울 수 없습니다");

    const network = sharedMemoDeleteFailedModal(
      new HostError(0, "응답을 받지 못했습니다"),
    );
    expect(network.shouldRefetch).toBe(true);
    expect(network.modal.note).toBe(
      "삭제됐는지 확인하지 못했습니다. 목록을 확인한 뒤 다시 해 주세요.",
    );
  });
});
