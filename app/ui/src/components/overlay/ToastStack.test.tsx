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
import { useGlobalToast, useToast, useToastLayout } from "./useToast";

afterEach(() => {
  vi.useRealTimers();
});

function ToastTrigger() {
  const toast = useToast();
  return (
    <div>
      <button type="button" onClick={() => toast.ok("저장했습니다")}>
        성공 알림
      </button>
      <button
        type="button"
        onClick={() => toast.ok("복구 코드를 복사했습니다.")}
      >
        복사 알림
      </button>
      <button type="button" onClick={() => toast.ok("첫 번째")}>
        첫 번째
      </button>
      <button type="button" onClick={() => toast.ok("두 번째")}>
        두 번째
      </button>
      <button type="button" onClick={() => toast.ok("세 번째")}>
        세 번째
      </button>
      <button type="button" onClick={() => toast.ok("네 번째")}>
        네 번째
      </button>
      <button
        type="button"
        onClick={() =>
          toast.error("저장하지 못했습니다", { dedupeKey: "save-err" })
        }
      >
        오류 알림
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

test("알림이 비어 있어도 alert·status 라이브 영역을 유지하고 1번 알림은 4초 뒤 자동으로 닫힌다", () => {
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
  expect(statusRegion).toHaveTextContent("저장했습니다");
  // 1번 완료 토스트는 빠른 닫기(×)만 두고 수동 '닫기' 버튼은 두지 않는다
  expect(
    within(statusRegion).getByRole("button", { name: "알림 닫기" }),
  ).toBeInTheDocument();
  expect(
    within(statusRegion).queryByRole("button", { name: "닫기" }),
  ).not.toBeInTheDocument();

  act(() => {
    vi.advanceTimersByTime(TOAST_AUTO_DISMISS_MS - 100);
  });
  expect(statusRegion).toHaveTextContent("저장했습니다");

  act(() => {
    vi.advanceTimersByTime(100);
  });
  expect(statusRegion).toBeEmptyDOMElement();
});

test("마우스 올림과 키보드 포커스 일시정지 이유를 따로 기억해 한쪽만 풀려도 계속 멈춘다", () => {
  vi.useFakeTimers();

  render(
    <ToastProvider>
      <ToastTrigger />
    </ToastProvider>,
  );

  fireEvent.click(screen.getByRole("button", { name: "성공 알림" }));
  const statusRegion = screen.getByRole("status");
  const closeButton = within(statusRegion).getByRole("button", {
    name: "알림 닫기",
  });
  const card = closeButton.closest("div[class]")?.parentElement as HTMLElement;

  // 1초 경과 후(남은 시간 3초) 마우스와 포커스를 모두 진입시킨다
  act(() => {
    vi.advanceTimersByTime(1000);
  });
  fireEvent.mouseEnter(card);
  fireEvent.focus(closeButton);

  // 마우스만 나가도 포커스가 남아 있으므로 5초가 지나도 닫히지 않는다
  fireEvent.mouseLeave(card);
  act(() => {
    vi.advanceTimersByTime(5000);
  });
  expect(statusRegion).toHaveTextContent("저장했습니다");

  // 다시 마우스를 올린 뒤 포커스만 빼도 마우스가 남아 있으므로 닫히지 않는다
  fireEvent.mouseEnter(card);
  fireEvent.blur(closeButton, { relatedTarget: document.body });
  act(() => {
    vi.advanceTimersByTime(5000);
  });
  expect(statusRegion).toHaveTextContent("저장했습니다");

  // 마우스까지 떼면 남은 3초 뒤에 닫힌다
  fireEvent.mouseLeave(card);
  act(() => {
    vi.advanceTimersByTime(2900);
  });
  expect(statusRegion).toHaveTextContent("저장했습니다");

  act(() => {
    vi.advanceTimersByTime(100);
  });
  expect(statusRegion).toBeEmptyDOMElement();
});

test("마우스와 포커스를 둔 채 ×로 닫아도 일시정지 기록이 지워져 같은 id의 다음 토스트가 정상 만료된다", () => {
  vi.useFakeTimers();

  render(
    <ToastProvider createId={() => "reused-id"}>
      <ToastTrigger />
    </ToastProvider>,
  );

  const statusRegion = screen.getByRole("status");
  fireEvent.click(screen.getByRole("button", { name: "성공 알림" }));
  const closeButton = within(statusRegion).getByRole("button", {
    name: "알림 닫기",
  });
  const card = closeButton.closest("div[class]")?.parentElement as HTMLElement;

  // mouseLeave·blur 없이 바로 닫는다
  fireEvent.mouseEnter(card);
  fireEvent.focus(closeButton);
  fireEvent.click(closeButton);
  expect(statusRegion).toBeEmptyDOMElement();

  // 같은 id로 다시 띄워도 이전 일시정지 기록이 남지 않아 4초 뒤 닫힌다
  fireEvent.click(screen.getByRole("button", { name: "성공 알림" }));
  expect(statusRegion).toHaveTextContent("저장했습니다");
  act(() => {
    vi.advanceTimersByTime(TOAST_AUTO_DISMISS_MS);
  });
  expect(statusRegion).toBeEmptyDOMElement();
});

test("같은 알림이 반복되면 ×2로 합치고 타이머를 초기화하며, 1번은 3개까지만 쌓인다", () => {
  vi.useFakeTimers();

  render(
    <ToastProvider>
      <ToastTrigger />
    </ToastProvider>,
  );

  const statusRegion = screen.getByRole("status");
  const alertRegion = screen.getByRole("alert");

  fireEvent.click(screen.getByRole("button", { name: "복사 알림" }));
  act(() => {
    vi.advanceTimersByTime(2500);
  });
  fireEvent.click(screen.getByRole("button", { name: "복사 알림" }));

  expect(statusRegion).toHaveTextContent("복구 코드를 복사했습니다.");
  expect(statusRegion).toHaveTextContent("×2");

  // 2.5초 더 지나도(처음 기준 5초) 초기화됐으므로 남아 있다
  act(() => {
    vi.advanceTimersByTime(2500);
  });
  expect(statusRegion).toHaveTextContent("×2");

  // 나머지 1.5초가 지나면 닫힌다
  act(() => {
    vi.advanceTimersByTime(1500);
  });
  expect(statusRegion).toBeEmptyDOMElement();

  // 2번 오류가 떠 있어도 1번 4개 입력 시 가장 오래된 1번만 밀려난다
  fireEvent.click(screen.getByRole("button", { name: "오류 알림" }));
  fireEvent.click(screen.getByRole("button", { name: "첫 번째" }));
  fireEvent.click(screen.getByRole("button", { name: "두 번째" }));
  fireEvent.click(screen.getByRole("button", { name: "세 번째" }));
  fireEvent.click(screen.getByRole("button", { name: "네 번째" }));

  expect(alertRegion).toHaveTextContent("저장하지 못했습니다");
  expect(statusRegion).not.toHaveTextContent("첫 번째");
  expect(statusRegion).toHaveTextContent("두 번째");
  expect(statusRegion).toHaveTextContent("세 번째");
  expect(statusRegion).toHaveTextContent("네 번째");

  // 키로 2번 오류만 지울 수 있다
  fireEvent.click(screen.getByRole("button", { name: "오류 키 닫기" }));
  expect(alertRegion).toBeEmptyDOMElement();
});

test("키보드로 2번 토스트를 닫으면 인접 토스트 버튼으로 포커스가 이동한다", async () => {
  const user = userEvent.setup();

  function ManualTriggers() {
    const toast = useToast();
    return (
      <button
        type="button"
        onClick={() => {
          toast.error("첫 번째 오류");
          toast.error("두 번째 오류");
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

test("전역 선언 알림은 무한 렌더 없이 최신 콜백을 부르고, 참관 모드에서는 배경 알림을 숨기고 위치를 올린다", async () => {
  const user = userEvent.setup();
  const onAction = vi.fn();

  function GlobalHarness() {
    const [count, setCount] = useState(2);
    const [audience, setAudience] = useState(false);
    const [dismissed, setDismissed] = useState<number | null>(null);
    const toast = useToast();

    useGlobalToast({
      id: "connection-lost",
      kind: "persistent",
      tone: "error",
      badge: "연결 끊김",
      message: "호스트와 연결이 끊겼습니다.",
    });
    useGlobalToast(
      dismissed !== count
        ? {
            id: "device-requests",
            kind: "manual",
            tone: "info",
            badge: "기기 승인 요청",
            category: "background",
            message: `승인을 기다리는 기기가 ${count}대 있습니다.`,
            actionLabel: "확인하기",
            onAction: () => onAction(count),
            onDismiss: () => setDismissed(count),
          }
        : null,
    );
    useToastLayout({ liftForAudience: audience, hideBackground: audience });

    return (
      <div>
        <button type="button" onClick={() => setCount(3)}>
          대수 늘리기
        </button>
        <button type="button" onClick={() => setAudience((prev) => !prev)}>
          참관 전환
        </button>
        <button type="button" onClick={() => toast.error("추첨 오류")}>
          추첨 오류
        </button>
      </div>
    );
  }

  render(
    <ToastProvider>
      <GlobalHarness />
    </ToastProvider>,
  );

  const region = screen.getByRole("region", { name: "알림" });
  const alertRegion = screen.getByRole("alert");
  const statusRegion = screen.getByRole("status");

  expect(alertRegion).toHaveTextContent("호스트와 연결이 끊겼습니다.");
  // 지속 알림에는 닫기 버튼이 없다
  expect(
    within(alertRegion).queryByRole("button", { name: "닫기" }),
  ).not.toBeInTheDocument();
  expect(statusRegion).toHaveTextContent(
    "승인을 기다리는 기기가 2대 있습니다.",
  );

  await user.click(screen.getByRole("button", { name: "대수 늘리기" }));
  expect(statusRegion).toHaveTextContent(
    "승인을 기다리는 기기가 3대 있습니다.",
  );

  await user.click(screen.getByRole("button", { name: "확인하기" }));
  expect(onAction).toHaveBeenCalledWith(3);

  // 참관 모드로 전환하면 배경 관리 알림만 숨기고 위치가 올라간다
  await user.click(screen.getByRole("button", { name: "추첨 오류" }));
  await user.click(screen.getByRole("button", { name: "참관 전환" }));
  expect(region).toHaveAttribute("data-audience-lifted", "true");
  expect(statusRegion).not.toHaveTextContent("승인을 기다리는 기기");
  expect(alertRegion).toHaveTextContent("추첨 오류");

  // 참관 모드를 끄고 닫기를 누르면 사라진다
  await user.click(screen.getByRole("button", { name: "참관 전환" }));
  expect(region).not.toHaveAttribute("data-audience-lifted");
  await user.click(within(statusRegion).getByRole("button", { name: "닫기" }));
  expect(statusRegion).toBeEmptyDOMElement();
});

test("ToastScope는 canShow가 false일 때 범위 안의 새 토스트만 차단하고 바깥 토스트는 허용한다", async () => {
  const user = userEvent.setup();
  let allowed = true;

  function Inner() {
    const toast = useToast();
    return (
      <button type="button" onClick={() => toast.error("작업 화면 오류")}>
        내부 알림
      </button>
    );
  }

  function Outer() {
    const toast = useToast();
    return (
      <button type="button" onClick={() => toast.ok("게이트 알림")}>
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

test("useToastLayout을 쓴 화면이 언마운트되면 참관 모드 위치와 배경 알림 숨김이 기본값으로 돌아간다", async () => {
  const user = userEvent.setup();

  function AudienceChild() {
    useToastLayout({ liftForAudience: true, hideBackground: true });
    return <p>공개 참관 중</p>;
  }

  function Harness() {
    const [mounted, setMounted] = useState(true);
    useGlobalToast({
      id: "device-requests",
      kind: "manual",
      tone: "info",
      badge: "기기 승인 요청",
      category: "background",
      message: "승인을 기다리는 기기가 1대 있습니다.",
      onDismiss: () => undefined,
    });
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
  const statusRegion = screen.getByRole("status");
  expect(region).toHaveAttribute("data-audience-lifted", "true");
  expect(statusRegion).toBeEmptyDOMElement();

  await user.click(screen.getByRole("button", { name: "화면 종료" }));
  expect(region).not.toHaveAttribute("data-audience-lifted");
  expect(statusRegion).toHaveTextContent(
    "승인을 기다리는 기기가 1대 있습니다.",
  );
});
