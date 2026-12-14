import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { OrganizationName } from "./OrganizationName";

type LayoutMetrics = {
  clientWidth: number;
  scrollWidth: number;
  scrollHeight: number;
  lineHeight: number;
};

let resizeCallbacks: ResizeObserverCallback[] = [];
const OriginalResizeObserver = globalThis.ResizeObserver;

function installFakeResizeObserver() {
  resizeCallbacks = [];
  class FakeResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      resizeCallbacks.push(callback);
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver =
    FakeResizeObserver as unknown as typeof ResizeObserver;
}

function triggerResize() {
  act(() => {
    for (const callback of resizeCallbacks) {
      callback([], {} as ResizeObserver);
    }
  });
}

function stubLayout(
  element: HTMLElement,
  measure: (size: string) => LayoutMetrics,
) {
  Object.defineProperty(element, "clientWidth", {
    configurable: true,
    get: () => measure(element.dataset.size ?? "").clientWidth,
  });
  Object.defineProperty(element, "scrollWidth", {
    configurable: true,
    get: () => measure(element.dataset.size ?? "").scrollWidth,
  });
  Object.defineProperty(element, "scrollHeight", {
    configurable: true,
    get: () => measure(element.dataset.size ?? "").scrollHeight,
  });
  return vi.spyOn(window, "getComputedStyle").mockImplementation(
    () =>
      ({
        lineHeight: `${measure(element.dataset.size ?? "").lineHeight}px`,
        fontSize: "16px",
      }) as CSSStyleDeclaration,
  );
}

afterEach(() => {
  globalThis.ResizeObserver = OriginalResizeObserver;
  vi.restoreAllMocks();
});

describe("OrganizationName", () => {
  test("전체 이름을 title로 제공하고, 위치별 기본 크기 단계를 적용한다", () => {
    const { rerender } = render(
      <OrganizationName name="배움 문화센터" variant="sidebar" />,
    );
    const sidebarEl = screen.getByText("배움 문화센터");
    expect(sidebarEl.tagName).toBe("SPAN");
    expect(sidebarEl).toHaveAttribute("title", "배움 문화센터");
    expect(sidebarEl).toHaveAttribute("data-size", "lg");
    expect(sidebarEl).toHaveAttribute("data-clamped", "false");

    rerender(<OrganizationName name="배움 문화센터" variant="panel" />);
    const panelEl = screen.getByText("배움 문화센터");
    expect(panelEl.tagName).toBe("P");
    expect(panelEl).toHaveAttribute("title", "배움 문화센터");
    expect(panelEl).toHaveAttribute("data-size", "xl");
  });

  test("띄어쓰기 없는 이름이 가로 폭을 넘으면 쪼개지 않고 맞는 크기까지 줄인다", () => {
    installFakeResizeObserver();
    render(
      <OrganizationName name="해오름노인종합문화센터" variant="sidebar" />,
    );
    const element = screen.getByText("해오름노인종합문화센터");

    stubLayout(element, (size) => {
      // 18px(lg)·16px(md)에서는 한 어절이 폭(158px)을 넘고, 14px(sm)에서 1줄에 들어간다
      if (size === "lg") {
        return {
          clientWidth: 158,
          scrollWidth: 180,
          scrollHeight: 24,
          lineHeight: 23.4,
        };
      }
      if (size === "md") {
        return {
          clientWidth: 158,
          scrollWidth: 162,
          scrollHeight: 21,
          lineHeight: 20.8,
        };
      }
      return {
        clientWidth: 158,
        scrollWidth: 142,
        scrollHeight: 19,
        lineHeight: 18.2,
      };
    });

    triggerResize();

    expect(element).toHaveAttribute("data-size", "sm");
    expect(element).toHaveAttribute("data-clamped", "false");
    expect(element.dataset.measuring).toBeUndefined();
  });

  test("2줄을 넘으면 단계별로 줄이고, 최소 14px에서도 넘칠 때만 말줄임을 켠다", () => {
    installFakeResizeObserver();
    const { rerender } = render(
      <OrganizationName
        name="대한평생배움협회 푸른하늘광역시 중앙구 노인문화학습센터"
        variant="panel"
      />,
    );
    const panelEl = screen.getByText(
      "대한평생배움협회 푸른하늘광역시 중앙구 노인문화학습센터",
    );

    // 로그인 패널에서 xl(3줄) -> lg(2줄)에서 멈춘다
    stubLayout(panelEl, (size) => {
      if (size === "xl") {
        return {
          clientWidth: 296,
          scrollWidth: 296,
          scrollHeight: 90,
          lineHeight: 28.6,
        };
      }
      return {
        clientWidth: 296,
        scrollWidth: 296,
        scrollHeight: 47,
        lineHeight: 23.4,
      };
    });

    triggerResize();
    expect(panelEl).toHaveAttribute("data-size", "lg");
    expect(panelEl).toHaveAttribute("data-clamped", "false");

    // 왼쪽 메뉴에서 최소 sm(14px)에서도 3줄이 넘으면 sm에서 말줄임을 켠다
    rerender(
      <OrganizationName
        name="대한평생배움협회 푸른하늘광역시 중앙구 시립어르신문화체육평생학습교육센터"
        variant="sidebar"
      />,
    );
    const sidebarEl = screen.getByText(
      "대한평생배움협회 푸른하늘광역시 중앙구 시립어르신문화체육평생학습교육센터",
    );
    stubLayout(sidebarEl, () => ({
      clientWidth: 158,
      scrollWidth: 158,
      scrollHeight: 60,
      lineHeight: 18.2,
    }));

    triggerResize();
    expect(sidebarEl).toHaveAttribute("data-size", "sm");
    expect(sidebarEl).toHaveAttribute("data-clamped", "true");
  });
});
