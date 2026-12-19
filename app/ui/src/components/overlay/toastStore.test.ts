import { describe, expect, test } from "vitest";
import {
  removeToastById,
  removeToastByKey,
  removeToastsByKeyPrefix,
  upsertCardToast,
} from "./toastStore";

function makeIdFactory() {
  let seq = 1;
  return () => `t-${seq++}`;
}

describe("toastStore", () => {
  test("같은 키의 닫는 알림이 이미 떠 있으면 쌓지 않고 제자리에서 바꾼다", () => {
    const createId = makeIdFactory();
    const first = upsertCardToast(
      [],
      {
        kind: "manual",
        tone: "error",
        message: "첫 번째 오류",
        dedupeKey: "save-err",
      },
      createId,
    );
    const other = upsertCardToast(
      first.items,
      { kind: "manual", tone: "info", message: "다른 안내" },
      createId,
    );
    const replaced = upsertCardToast(
      other.items,
      {
        kind: "manual",
        tone: "error",
        message: "바뀐 오류",
        dedupeKey: "save-err",
      },
      createId,
    );

    expect(replaced.id).toBe(first.id);
    expect(replaced.items.map((item) => item.message)).toEqual([
      "바뀐 오류",
      "다른 안내",
    ]);
    expect(first.items[0].revision).toBe(1);
    expect(replaced.items[0].revision).toBe(2);

    // dedupeKey가 없을 때는 제목(title)이 다르면 다른 카드로 취급한다
    const withTitleA = upsertCardToast(
      [],
      { kind: "manual", tone: "error", title: "신청 실패", message: "오류" },
      createId,
    );
    const withTitleB = upsertCardToast(
      withTitleA.items,
      { kind: "manual", tone: "error", title: "추첨 실패", message: "오류" },
      createId,
    );
    expect(withTitleB.items).toHaveLength(2);
  });

  test("dedupeKey와 id로 원하는 토스트만 지울 수 있다", () => {
    const createId = makeIdFactory();
    let items = upsertCardToast(
      [],
      {
        kind: "manual",
        tone: "error",
        message: "확정하지 못했습니다",
        dedupeKey: "result-error",
      },
      createId,
    ).items;
    items = upsertCardToast(
      items,
      { kind: "manual", tone: "info", message: "명단 저장 경로" },
      createId,
    ).items;

    const afterKey = removeToastByKey(items, "result-error");
    expect(afterKey.map((item) => item.message)).toEqual(["명단 저장 경로"]);

    expect(removeToastById(afterKey, "t-2")).toEqual([]);
  });

  test("접두사로 다른 키의 토스트만 지우고 exceptKey는 남긴다", () => {
    const createId = makeIdFactory();
    let items = upsertCardToast(
      [],
      {
        kind: "manual",
        tone: "error",
        message: "강좌 1 오류",
        dedupeKey: "selection:draw:1",
      },
      createId,
    ).items;
    items = upsertCardToast(
      items,
      {
        kind: "manual",
        tone: "error",
        message: "강좌 2 오류",
        dedupeKey: "selection:draw:2",
      },
      createId,
    ).items;

    const kept = removeToastsByKeyPrefix(
      items,
      "selection:draw:",
      "selection:draw:2",
    );
    expect(kept.map((item) => item.message)).toEqual(["강좌 2 오류"]);
  });
});
