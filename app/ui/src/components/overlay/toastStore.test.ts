import { describe, expect, test } from "vitest";
import {
  DEFAULT_TOAST_LAYOUT,
  TOAST_MAX_AUTO,
  enqueueToast,
  removeToastById,
  removeToastByKey,
  removeToastsByKeyPrefix,
  upsertGlobalToastItem,
  visibleToasts,
  type ToastItem,
} from "./toastStore";

function makeIdFactory() {
  let seq = 1;
  return () => `t-${seq++}`;
}

describe("toastStore", () => {
  test("1번 토스트가 최대 개수를 넘으면 가장 먼저 들어온 1번만 밀어내고 2번과 지속 알림은 유지한다", () => {
    const createId = makeIdFactory();
    let items: ToastItem[] = [];

    items = enqueueToast(
      items,
      { kind: "persistent", tone: "error", message: "연결 끊김" },
      createId,
    ).items;
    items = enqueueToast(
      items,
      { kind: "manual", tone: "error", message: "저장하지 못했습니다" },
      createId,
    ).items;

    for (let i = 1; i <= TOAST_MAX_AUTO; i += 1) {
      items = enqueueToast(
        items,
        { kind: "auto", tone: "ok", message: `완료 ${i}` },
        createId,
      ).items;
    }

    const fourth = enqueueToast(
      items,
      { kind: "auto", tone: "ok", message: "완료 4" },
      createId,
    );

    expect(fourth.evictedIds).toEqual(["t-3"]);
    expect(fourth.items.map((item) => item.message)).toEqual([
      "연결 끊김",
      "저장하지 못했습니다",
      "완료 2",
      "완료 3",
      "완료 4",
    ]);
  });

  test("같은 내용이나 같은 키의 알림이 이미 떠 있으면 새로 쌓지 않고 제자리에서 반복 횟수와 번호를 올린다", () => {
    const createId = makeIdFactory();
    const first = enqueueToast(
      [],
      { kind: "auto", tone: "ok", message: "복구 코드를 복사했습니다." },
      createId,
    );
    const second = enqueueToast(
      first.items,
      { kind: "auto", tone: "ok", message: "복구 코드를 복사했습니다." },
      createId,
    );

    expect(second.evictedIds).toEqual([]);
    expect(second.items).toHaveLength(1);
    expect(second.target.id).toBe(first.target.id);
    expect(second.target.repeatCount).toBe(2);
    expect(second.target.revision).toBe(2);
  });

  test("dedupeKey와 id로 원하는 토스트만 지울 수 있다", () => {
    const createId = makeIdFactory();
    let items = enqueueToast(
      [],
      {
        kind: "manual",
        tone: "error",
        message: "확정하지 못했습니다",
        dedupeKey: "result-error",
      },
      createId,
    ).items;
    items = enqueueToast(
      items,
      { kind: "auto", tone: "ok", message: "저장했습니다" },
      createId,
    ).items;

    const byKey = removeToastByKey(items, "result-error");
    expect(byKey.removedIds).toEqual(["t-1"]);
    expect(byKey.items.map((item) => item.message)).toEqual(["저장했습니다"]);

    expect(removeToastById(byKey.items, "t-2")).toEqual([]);
  });

  test("접두사로 다른 키의 토스트만 지우고 exceptKey는 남긴다", () => {
    const createId = makeIdFactory();
    let items = enqueueToast(
      [],
      {
        kind: "manual",
        tone: "error",
        message: "강좌 1 오류",
        dedupeKey: "selection:draw:1",
      },
      createId,
    ).items;
    items = enqueueToast(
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
    expect(kept.removedIds).toEqual(["t-1"]);
    expect(kept.items.map((item) => item.message)).toEqual(["강좌 2 오류"]);
  });

  test("전역 알림을 같은 id로 갱신하고 공개 참관 중에는 background 알림만 숨긴다", () => {
    const base: ToastItem = {
      id: "device-requests",
      kind: "manual",
      tone: "info",
      badge: "기기 승인 요청",
      message: "승인을 기다리는 기기가 1대 있습니다.",
      dedupeKey: "global:device-requests",
      category: "background",
      repeatCount: 1,
      revision: 1,
    };
    const updated = upsertGlobalToastItem([base], {
      ...base,
      message: "승인을 기다리는 기기가 2대 있습니다.",
    });
    expect(updated).toHaveLength(1);
    expect(updated[0].message).toBe("승인을 기다리는 기기가 2대 있습니다.");

    const local: ToastItem = {
      id: "t-1",
      kind: "manual",
      tone: "error",
      message: "추첨하지 못했습니다",
      dedupeKey: "manual:error::추첨하지 못했습니다",
      category: "default",
      repeatCount: 1,
      revision: 1,
    };

    expect(visibleToasts(updated, [local], DEFAULT_TOAST_LAYOUT)).toHaveLength(
      2,
    );
    expect(
      visibleToasts(updated, [local], {
        liftForAudience: true,
        hideBackground: true,
      }).map((item) => item.id),
    ).toEqual(["t-1"]);
  });
});
