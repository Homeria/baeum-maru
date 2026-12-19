import { useState } from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { TOAST_AUTO_DISMISS_MS } from "./toastStore";
import { ToastProvider, ToastScope } from "./ToastProvider";
import { useToast, useToastAudience } from "./useToast";

afterEach(() => {
  vi.useRealTimers();
});

function ToastTrigger() {
  const toast = useToast();
  return (
    <div>
      <button
        type="button"
        onClick={() => toast.ok({ title: "회원 수정", detail: "홍길동" })}
      >
        성공 알림
      </button>
      <button
        type="button"
        onClick={() => toast.ok({ title: "복구 코드 복사 완료" })}
      >
        복사 알림
      </button>
      <button type="button" onClick={() => toast.ok({ detail: "첫 번째" })}>
        첫 번째
      </button>
      <button type="button" onClick={() => toast.ok({ detail: "두 번째" })}>
        두 번째
      </button>
      <button
        type="button"
        onClick={() =>
          toast.error(
            { title: "저장 실패", detail: "저장하지 못했습니다" },
            { dedupeKey: "save-err" },
          )
        }
      >
        오류 알림
      </button>
      <button
        type="button"
        onClick={() =>
          toast.error(
            { title: "수정 실패", detail: "수정하지 못했습니다" },
            { dedupeKey: "save-err" },
          )
        }
      >
        같은 키 오류
      </button>
      <button type="button" onClick={() => toast.dismissByKey("save-err")}>
        오류 키 닫기
      </button>
      <button type="button" onClick={() => toast.clearAll()}>
        전부 지우기
      </button>
    </div>
  );
}

test("굵은 한 일(title)과 설명(detail)을 따로 받아 한 문장으로 자연스럽게 이어 그린다", () => {
  function StructuredTrigger() {
    const toast = useToast();
    return (
      <div>
        <button
          type="button"
          onClick={() =>
            toast.ok({
              title: "회원 추가",
              detail: "홍길동(남) · 1945-11-23 · 14-12345",
            })
          }
        >
          알약 구조 알림
        </button>
        <button
          type="button"
          onClick={() =>
            toast.error({
              title: "신청 실패",
              detail: "신청할 수 없는 강좌가 있습니다",
            })
          }
        >
          카드 구조 알림
        </button>
        <button
          type="button"
          onClick={() => toast.ok({ title: "복구 코드 복사 완료" })}
        >
          제목만 알림
        </button>
      </div>
    );
  }

  render(
    <ToastProvider>
      <StructuredTrigger />
    </ToastProvider>,
  );

  const statusRegion = screen.getByRole("status");
  const alertRegion = screen.getByRole("alert");

  fireEvent.click(screen.getByRole("button", { name: "알약 구조 알림" }));
  expect(statusRegion).toHaveTextContent(
    "회원 추가 홍길동(남) · 1945-11-23 · 14-12345",
  );
  const pillStrong = statusRegion.querySelector("strong");
  expect(pillStrong).toHaveTextContent("회원 추가");
  expect(pillStrong?.parentElement?.tagName).toBe("P");

  fireEvent.click(screen.getByRole("button", { name: "제목만 알림" }));
  expect(statusRegion.textContent?.trim()).toBe("복구 코드 복사 완료");

  fireEvent.click(screen.getByRole("button", { name: "카드 구조 알림" }));
  expect(alertRegion).toHaveTextContent(
    "신청 실패 신청할 수 없는 강좌가 있습니다",
  );
  const cardStrong = alertRegion.querySelector("strong");
  expect(cardStrong).toHaveTextContent("신청 실패");
  expect(cardStrong?.parentElement?.tagName).toBe("P");
});

test("빈 라이브 영역을 유지하고 완료 알림은 닫기 버튼 없이 4초 뒤 자동으로 닫힌다", () => {
  vi.useFakeTimers();

  render(
    <ToastProvider>
      <ToastTrigger />
    </ToastProvider>,
  );

  expect(screen.getByRole("region", { name: "알림" })).toBeInTheDocument();
  const alertRegion = screen.getByRole("alert");
  const statusRegion = screen.getByRole("status");
  expect(alertRegion).toBeEmptyDOMElement();
  expect(statusRegion).toBeEmptyDOMElement();

  fireEvent.click(screen.getByRole("button", { name: "성공 알림" }));
  expect(statusRegion).toHaveTextContent("회원 수정 홍길동");
  // 완료 알림은 아래 가운데 알약이라 버튼이 없다
  expect(within(statusRegion).queryByRole("button")).not.toBeInTheDocument();

  act(() => {
    vi.advanceTimersByTime(TOAST_AUTO_DISMISS_MS - 100);
  });
  expect(statusRegion).toHaveTextContent("회원 수정 홍길동");

  act(() => {
    vi.advanceTimersByTime(100);
  });
  expect(statusRegion).toBeEmptyDOMElement();
});

test("완료 알림은 한 번에 하나만 뜨고, 같은 문구가 다시 와도 타이머를 초기화하며 DOM을 갱신한다", () => {
  vi.useFakeTimers();

  render(
    <ToastProvider>
      <ToastTrigger />
    </ToastProvider>,
  );

  const statusRegion = screen.getByRole("status");

  // 다른 완료 알림이 오면 앞의 완료 알림을 즉시 바꾼다
  fireEvent.click(screen.getByRole("button", { name: "첫 번째" }));
  expect(statusRegion).toHaveTextContent("첫 번째");
  act(() => {
    vi.advanceTimersByTime(2500);
  });

  fireEvent.click(screen.getByRole("button", { name: "두 번째" }));
  expect(statusRegion).not.toHaveTextContent("첫 번째");
  expect(statusRegion).toHaveTextContent("두 번째");

  // 2.5초 더 지나도 타이머가 초기화되어 유지된다
  act(() => {
    vi.advanceTimersByTime(2500);
  });
  expect(statusRegion).toHaveTextContent("두 번째");

  act(() => {
    vi.advanceTimersByTime(1500);
  });
  expect(statusRegion).toBeEmptyDOMElement();

  // 같은 문구가 다시 와도 노드가 새로 마운트되고 라이브 영역 텍스트가 바뀌어 다시 읽힌다
  fireEvent.click(screen.getByRole("button", { name: "복사 알림" }));
  const firstNode = statusRegion.firstElementChild?.firstElementChild;
  const firstText = statusRegion.textContent;
  expect(firstNode).not.toBeNull();

  act(() => {
    vi.advanceTimersByTime(2500);
  });
  fireEvent.click(screen.getByRole("button", { name: "복사 알림" }));
  const secondNode = statusRegion.firstElementChild?.firstElementChild;
  expect(secondNode).not.toBe(firstNode);
  expect(statusRegion.textContent).not.toBe(firstText);
  expect(statusRegion).toHaveTextContent("복구 코드 복사 완료");

  // 2.5초 더 지나도 남아 있고, 나머지 1.5초가 지나면 닫힌다
  act(() => {
    vi.advanceTimersByTime(2500);
  });
  expect(statusRegion).toHaveTextContent("복구 코드 복사 완료");

  act(() => {
    vi.advanceTimersByTime(1500);
  });
  expect(statusRegion).toBeEmptyDOMElement();
});

test("닫는 알림은 같은 키나 같은 문구가 다시 오면 카드를 새로 그려 재안내하고 키로 지울 수 있다", () => {
  render(
    <ToastProvider>
      <ToastTrigger />
    </ToastProvider>,
  );

  const alertRegion = screen.getByRole("alert");

  fireEvent.click(screen.getByRole("button", { name: "오류 알림" }));
  const firstCard = alertRegion.firstElementChild;
  const firstText = alertRegion.textContent;
  expect(firstCard).not.toBeNull();

  // 완전히 같은 문구와 키로 다시 띄워도 카드 DOM을 새로 그려 등장 효과와 재안내가 동작한다
  fireEvent.click(screen.getByRole("button", { name: "오류 알림" }));
  const repeatedCard = alertRegion.firstElementChild;
  expect(repeatedCard).not.toBe(firstCard);
  expect(alertRegion.textContent).not.toBe(firstText);
  expect(alertRegion).toHaveTextContent("저장하지 못했습니다");
  expect(
    within(alertRegion).getAllByRole("button", { name: "닫기" }),
  ).toHaveLength(1);

  fireEvent.click(screen.getByRole("button", { name: "같은 키 오류" }));
  const replacedCard = alertRegion.firstElementChild;
  expect(replacedCard).not.toBe(repeatedCard);
  expect(alertRegion).not.toHaveTextContent("저장하지 못했습니다");
  expect(alertRegion).toHaveTextContent("수정하지 못했습니다");
  expect(
    within(alertRegion).getAllByRole("button", { name: "닫기" }),
  ).toHaveLength(1);

  fireEvent.click(screen.getByRole("button", { name: "오류 키 닫기" }));
  expect(alertRegion).toBeEmptyDOMElement();
});

test("키보드로 닫는 알림을 닫으면 인접 카드의 버튼으로 포커스가 이동한다", async () => {
  const user = userEvent.setup();

  function ManualTriggers() {
    const toast = useToast();
    return (
      <button
        type="button"
        onClick={() => {
          toast.error({ title: "저장 실패", detail: "첫 번째 오류" });
          toast.error({ title: "저장 실패", detail: "두 번째 오류" });
        }}
      >
        오류 둘 띄우기
      </button>
    );
  }

  render(
    <ToastProvider>
      <ManualTriggers />
    </ToastProvider>,
  );

  await user.click(screen.getByRole("button", { name: "오류 둘 띄우기" }));
  const closeButtons = screen.getAllByRole("button", { name: "닫기" });
  expect(closeButtons).toHaveLength(2);

  closeButtons[0].focus();
  await user.keyboard("{Enter}");

  const remaining = screen.getByRole("button", { name: "닫기" });
  await waitFor(() => expect(remaining).toHaveFocus());
});

test("ToastScope는 canShow가 false일 때 범위 안의 새 토스트만 차단하고 바깥 토스트는 허용한다", async () => {
  const user = userEvent.setup();
  let allowed = true;

  function Inner() {
    const toast = useToast();
    return (
      <button
        type="button"
        onClick={() =>
          toast.error({ title: "저장 실패", detail: "작업 화면 오류" })
        }
      >
        내부 알림
      </button>
    );
  }

  function Outer() {
    const toast = useToast();
    return (
      <button type="button" onClick={() => toast.ok({ title: "게이트 알림" })}>
        외부 알림
      </button>
    );
  }

  render(
    <ToastProvider>
      <Outer />
      <ToastScope canShow={() => allowed}>
        <Inner />
      </ToastScope>
    </ToastProvider>,
  );

  allowed = false;
  await user.click(screen.getByRole("button", { name: "내부 알림" }));
  expect(screen.getByRole("alert")).toBeEmptyDOMElement();

  await user.click(screen.getByRole("button", { name: "외부 알림" }));
  expect(screen.getByRole("status")).toHaveTextContent("게이트 알림");
});

test("useToastAudience를 쓴 화면이 언마운트되면 기본 배치로 돌아간다", async () => {
  const user = userEvent.setup();

  function AudienceChild() {
    useToastAudience(true);
    return <p>공개 참관 중</p>;
  }

  function Harness() {
    const [mounted, setMounted] = useState(true);
    return (
      <div>
        {mounted && <AudienceChild />}
        <button type="button" onClick={() => setMounted(false)}>
          화면 종료
        </button>
      </div>
    );
  }

  render(
    <ToastProvider>
      <Harness />
    </ToastProvider>,
  );

  const region = screen.getByRole("region", { name: "알림" });
  expect(region).toHaveAttribute("data-audience-lifted", "true");

  await user.click(screen.getByRole("button", { name: "화면 종료" }));
  expect(region).not.toHaveAttribute("data-audience-lifted");
});
