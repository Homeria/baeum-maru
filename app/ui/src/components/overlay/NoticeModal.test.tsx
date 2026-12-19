import { useRef, useState } from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import type { NoticeModalItem } from "../../lib/toastMessage";
import { ModalDialog } from "./ModalDialog";
import { ToastProvider } from "./ToastProvider";
import { useToast, useToastAudience } from "./useToast";

function ModalHarness({ item }: { item: NoticeModalItem }) {
  const toast = useToast();
  return (
    <button type="button" onClick={() => toast.modal(item)}>
      알림 띄우기
    </button>
  );
}

test("대기 강좌 수(1·2·3개)에 따라 강조 칸·2열·줄 목록으로 그리고 꼬리표 없이 파란 확인 버튼을 둔다", async () => {
  const user = userEvent.setup();

  function CasesHarness() {
    const toast = useToast();
    return (
      <div>
        <button
          type="button"
          onClick={() =>
            toast.modal({
              tone: "info",
              title: "대기로 접수",
              subject: "더미회원1",
              items: [{ course: "요가 초급", value: "대기 3번째" }],
              note: "자리가 방금 찼습니다.",
            })
          }
        >
          1건 대기
        </button>
        <button
          type="button"
          onClick={() =>
            toast.modal({
              tone: "info",
              title: "신규 접수 · 대기 순번",
              subject: "더미회원1 (14-12345)",
              items: [
                { course: "요가 초급", value: "대기 3번째" },
                { course: "서예 초급", value: "대기 1번째" },
              ],
            })
          }
        >
          2건 대기
        </button>
        <button
          type="button"
          onClick={() =>
            toast.modal({
              tone: "info",
              title: "신규 접수 · 대기 순번",
              subject: "더미회원1",
              items: [
                { course: "요가 초급", value: "대기 3번째" },
                { course: "서예 초급", value: "대기 1번째" },
                { course: "탁구 중급", value: "대기 2번째" },
              ],
            })
          }
        >
          3건 대기
        </button>
        <button
          type="button"
          onClick={() =>
            toast.modal({
              tone: "error",
              title: "신청 실패",
              subject: "더미회원1",
              callout: "호스트에 연결하지 못했습니다",
            })
          }
        >
          실패 모달
        </button>
      </div>
    );
  }

  render(
    <ToastProvider>
      <CasesHarness />
    </ToastProvider>,
  );

  // 1건: 큰 강조 칸, '안내' 꼬리표 없음
  await user.click(screen.getByRole("button", { name: "1건 대기" }));
  let dialog = screen.getByRole("alertdialog", { name: "대기로 접수" });
  expect(within(dialog).getByText("더미회원1")).toBeInTheDocument();
  expect(within(dialog).getByText("요가 초급")).toBeInTheDocument();
  expect(within(dialog).getByText("대기 3번째")).toBeInTheDocument();
  expect(within(dialog).queryByText("안내")).not.toBeInTheDocument();
  expect(within(dialog).queryByRole("list")).not.toBeInTheDocument();
  await user.click(within(dialog).getByRole("button", { name: "확인" }));

  // 2건: 2열 타일
  await user.click(screen.getByRole("button", { name: "2건 대기" }));
  dialog = screen.getByRole("alertdialog", { name: "신규 접수 · 대기 순번" });
  expect(within(dialog).getByText("요가 초급")).toBeInTheDocument();
  expect(within(dialog).getByText("서예 초급")).toBeInTheDocument();
  expect(within(dialog).queryByRole("list")).not.toBeInTheDocument();
  await user.click(within(dialog).getByRole("button", { name: "확인" }));

  // 3건 이상: 줄 목록(ul)
  await user.click(screen.getByRole("button", { name: "3건 대기" }));
  dialog = screen.getByRole("alertdialog", { name: "신규 접수 · 대기 순번" });
  expect(within(dialog).getAllByRole("listitem")).toHaveLength(3);
  await user.click(within(dialog).getByRole("button", { name: "확인" }));

  // 실패: '실패' 단독 꼬리표 없이 파란 확인 버튼 유지
  await user.click(screen.getByRole("button", { name: "실패 모달" }));
  dialog = screen.getByRole("alertdialog", { name: "신청 실패" });
  expect(within(dialog).queryByText("실패")).not.toBeInTheDocument();
  expect(
    within(dialog).getByText("호스트에 연결하지 못했습니다"),
  ).toBeInTheDocument();
  const okButton = within(dialog).getByRole("button", { name: "확인" });
  expect(okButton.className).toMatch(/primary/);
});

test("저장할 때 누르고 있던 Enter로는 바로 닫히지 않고, 뗀 뒤 다시 누르면 닫히며 원래 버튼으로 초점이 돌아간다", () => {
  render(
    <ToastProvider>
      <ModalHarness
        item={{
          tone: "info",
          title: "대기로 접수",
          subject: "더미회원1",
          items: [{ course: "요가 초급", value: "대기 3번째" }],
        }}
      />
    </ToastProvider>,
  );

  const trigger = screen.getByRole("button", { name: "알림 띄우기" });
  trigger.focus();

  // 사용자가 Enter를 누른 채로 저장을 실행해 모달이 열렸다고 가정한다
  fireEvent.keyDown(trigger, { key: "Enter" });
  fireEvent.click(trigger);

  const dialog = screen.getByRole("alertdialog", { name: "대기로 접수" });
  const okButton = within(dialog).getByRole("button", { name: "확인" });
  expect(okButton).toHaveFocus();

  // Enter를 떼기 전 반복 키 입력이나 유지 중 Enter로는 닫히지 않는다
  fireEvent.keyDown(okButton, { key: "Enter", repeat: true });
  fireEvent.keyDown(okButton, { key: "Enter" });
  expect(
    screen.getByRole("alertdialog", { name: "대기로 접수" }),
  ).toBeInTheDocument();

  // Enter를 떼고 새로 누르면 닫히고 초점이 원래 버튼으로 돌아간다
  fireEvent.keyUp(okButton, { key: "Enter" });
  fireEvent.keyDown(okButton, { key: "Enter" });
  expect(
    screen.queryByRole("alertdialog", { name: "대기로 접수" }),
  ).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});

test("Esc로 닫히고, 다른 모달이 열려 있어도 겹쳐 뜬 뒤 원래 모달 안의 초점으로 돌아간다", async () => {
  const user = userEvent.setup();

  function NestedDialogHarness() {
    const [open, setOpen] = useState(true);
    const toast = useToast();
    return (
      <ModalDialog open={open} title="삭제 확인" onClose={() => setOpen(false)}>
        <button
          type="button"
          onClick={() =>
            toast.modal({
              tone: "error",
              title: "신청 삭제 실패",
              subject: "더미회원1 · 서예 초급 1반",
              callout: "이미 마감된 강좌입니다",
            })
          }
        >
          삭제 실행
        </button>
      </ModalDialog>
    );
  }

  render(
    <ToastProvider>
      <NestedDialogHarness />
    </ToastProvider>,
  );

  const innerAction = screen.getByRole("button", { name: "삭제 실행" });
  await user.click(innerAction);

  const alertDialog = screen.getByRole("alertdialog", {
    name: "신청 삭제 실패",
  });
  expect(
    within(alertDialog).getByRole("button", { name: "확인" }),
  ).toHaveFocus();

  fireEvent(alertDialog, new Event("cancel", { cancelable: true }));
  expect(
    screen.queryByRole("alertdialog", { name: "신청 삭제 실패" }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("dialog", { name: "삭제 확인" })).toBeInTheDocument();
  expect(innerAction).toHaveFocus();
});

test("모달이 떠 있을 때 다음 모달이 오면 덮지 않고 줄을 세워 차례대로 보여 주고, clearAll은 줄까지 모두 비운다", async () => {
  const user = userEvent.setup();

  function QueueHarness() {
    const toast = useToast();
    return (
      <div>
        <button
          type="button"
          onClick={() => {
            toast.modal({
              tone: "info",
              title: "대기로 접수",
              subject: "더미회원1",
              items: [{ course: "요가 초급", value: "대기 3번째" }],
            });
            toast.modal({
              tone: "error",
              title: "신청 실패",
              subject: "더미회원2",
              callout: "호스트에 연결하지 못했습니다",
            });
          }}
        >
          둘 연속 띄우기
        </button>
        <button type="button" onClick={() => toast.clearAll()}>
          전부 비우기
        </button>
      </div>
    );
  }

  render(
    <ToastProvider>
      <QueueHarness />
    </ToastProvider>,
  );

  await user.click(screen.getByRole("button", { name: "둘 연속 띄우기" }));
  // 첫 번째 모달이 덮이지 않고 먼저 보인다
  const first = screen.getByRole("alertdialog", { name: "대기로 접수" });
  expect(within(first).getByText("대기 3번째")).toBeInTheDocument();

  // 첫 번째를 닫으면 두 번째 모달이 이어서 보인다
  await user.click(within(first).getByRole("button", { name: "확인" }));
  const second = screen.getByRole("alertdialog", { name: "신청 실패" });
  expect(within(second).getByText("더미회원2")).toBeInTheDocument();
  await user.click(within(second).getByRole("button", { name: "확인" }));
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

  // 줄에 쌓인 상태에서 clearAll을 부르면 현재 모달과 대기 줄이 모두 비워진다
  await user.click(screen.getByRole("button", { name: "둘 연속 띄우기" }));
  expect(
    screen.getByRole("alertdialog", { name: "대기로 접수" }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "전부 비우기" }));
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
});

test("확인을 Enter로 길게 눌러 닫아도 뗄 때까지 반복 입력이 뒤 화면이나 다음 모달에 닿지 않는다", () => {
  const onRepeatEnter = vi.fn();

  function LongEnterHarness() {
    const toast = useToast();
    return (
      <div>
        <button
          type="button"
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.defaultPrevented) {
              onRepeatEnter();
            }
          }}
          onClick={() => {
            toast.modal({
              tone: "info",
              title: "첫 모달",
              callout: "첫 번째 안내",
            });
            toast.modal({
              tone: "error",
              title: "둘째 모달",
              callout: "두 번째 안내",
            });
          }}
        >
          저장 버튼
        </button>
      </div>
    );
  }

  render(
    <ToastProvider>
      <LongEnterHarness />
    </ToastProvider>,
  );

  const saveButton = screen.getByRole("button", { name: "저장 버튼" });
  saveButton.focus();
  fireEvent.click(saveButton);

  // 첫 모달을 Enter down으로 닫은 뒤, 떼기 전 반복 Enter는 둘째 모달을 닫지 못한다
  const firstOk = within(
    screen.getByRole("alertdialog", { name: "첫 모달" }),
  ).getByRole("button", { name: "확인" });
  fireEvent.keyDown(firstOk, { key: "Enter" });
  const secondDialog = screen.getByRole("alertdialog", { name: "둘째 모달" });
  const secondOk = within(secondDialog).getByRole("button", { name: "확인" });
  fireEvent.keyDown(secondOk, { key: "Enter", repeat: true });
  expect(
    screen.getByRole("alertdialog", { name: "둘째 모달" }),
  ).toBeInTheDocument();

  // Enter를 뗀 뒤 다시 누르면 둘째 모달이 닫히고, 떼기 전 반복 Enter는 뒤 저장 버튼에 닿지 않는다
  fireEvent.keyUp(secondOk, { key: "Enter" });
  fireEvent.keyDown(secondOk, { key: "Enter" });
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(saveButton).toHaveFocus();

  const repeatEvent = new KeyboardEvent("keydown", {
    key: "Enter",
    repeat: true,
    bubbles: true,
    cancelable: true,
  });
  saveButton.dispatchEvent(repeatEvent);
  expect(repeatEvent.defaultPrevented).toBe(true);
  expect(onRepeatEnter).not.toHaveBeenCalled();

  // Enter를 떼면 뒤 화면의 새 Enter는 정상 동작한다
  fireEvent.keyUp(saveButton, { key: "Enter" });
  fireEvent.keyDown(saveButton, { key: "Enter" });
  expect(onRepeatEnter).toHaveBeenCalledTimes(1);
});

test("저장 중 버튼이 비활성화돼 초점을 잃었더라도 실패 모달을 닫으면 하던 자리(신청 버튼)로 초점이 돌아간다", async () => {
  const user = userEvent.setup();

  function AsyncDisableHarness() {
    const toast = useToast();
    const [saving, setSaving] = useState(false);
    const [ruleOpen, setRuleOpen] = useState(false);
    const submitRef = useRef<HTMLButtonElement>(null);
    const overrideRef = useRef<HTMLButtonElement>(null);

    const runDirectFail = () => {
      // 실제 브라우저는 버튼이 disabled가 되는 순간 초점을 BODY로 옮긴다
      setSaving(true);
      submitRef.current?.blur();
      setTimeout(() => {
        setSaving(false);
        toast.modal({
          tone: "error",
          title: "신청 실패",
          subject: "더미회원1",
          callout: "호스트에 연결하지 못했습니다",
        });
      }, 20);
    };

    const openRuleAfterDisable = () => {
      setSaving(true);
      submitRef.current?.blur();
      setTimeout(() => {
        setSaving(false);
        setRuleOpen(true);
      }, 20);
    };

    const runOverrideFail = () => {
      setSaving(true);
      overrideRef.current?.blur();
      setTimeout(() => {
        setSaving(false);
        setRuleOpen(false);
        toast.modal({
          tone: "error",
          title: "신청 실패",
          subject: "더미회원1",
          callout: "호스트에 연결하지 못했습니다",
        });
      }, 20);
    };

    return (
      <div>
        <button
          ref={submitRef}
          type="button"
          disabled={saving}
          onClick={runDirectFail}
        >
          선택한 강좌 신청하기
        </button>
        <button type="button" disabled={saving} onClick={openRuleAfterDisable}>
          규칙 위반 신청
        </button>
        <ModalDialog
          open={ruleOpen}
          title="신청 규칙 예외 확인"
          busy={saving}
          onClose={() => setRuleOpen(false)}
          footer={
            <button
              ref={overrideRef}
              type="button"
              disabled={saving}
              onClick={runOverrideFail}
            >
              예외로 신청하기
            </button>
          }
        >
          <p>규칙 예외 사유</p>
        </ModalDialog>
      </div>
    );
  }

  render(
    <ToastProvider>
      <AsyncDisableHarness />
    </ToastProvider>,
  );

  // 1) 신청 버튼이 저장 중 disabled로 초점을 잃은 뒤 실패 모달 -> 닫으면 신청 버튼으로 초점 복귀
  const applyButton = screen.getByRole("button", {
    name: "선택한 강좌 신청하기",
  });
  await user.click(applyButton);
  const failModal1 = await screen.findByRole("alertdialog", {
    name: "신청 실패",
  });
  await user.click(within(failModal1).getByRole("button", { name: "확인" }));
  expect(applyButton).toHaveFocus();

  // 2) 규칙 위반 창에서 '예외로 신청하기'가 비활성화 후 실패 -> 닫으면 원래 버튼으로 초점 복귀
  const ruleTrigger = screen.getByRole("button", { name: "규칙 위반 신청" });
  await user.click(ruleTrigger);
  const overrideBtn = await screen.findByRole("button", {
    name: "예외로 신청하기",
  });
  await user.click(overrideBtn);
  const failModal2 = await screen.findByRole("alertdialog", {
    name: "신청 실패",
  });
  await user.click(within(failModal2).getByRole("button", { name: "확인" }));
  await waitFor(() => expect(ruleTrigger).toHaveFocus());
});

test("공개 참관 모드에서는 허용 표시가 있는 알림만 띄우고, 일반 알약은 치우며 일반 모달은 참관 종료 뒤 띄운다", async () => {
  const user = userEvent.setup();

  function AudienceModalHarness() {
    const [audience, setAudience] = useState(false);
    const toast = useToast();
    useToastAudience(audience);

    return (
      <div>
        <button
          type="button"
          onClick={() => toast.ok({ title: "신청", detail: "더미회원1" })}
        >
          일반 알약
        </button>
        <button
          type="button"
          onClick={() =>
            toast.ok({
              title: "추첨 완료",
              detail: "서예 초급 1반",
              allowInAudience: true,
            })
          }
        >
          허용 알약
        </button>
        <button
          type="button"
          onClick={() =>
            toast.modal({
              tone: "error",
              title: "신청 실패",
              subject: "더미회원1",
              callout: "호스트에 연결하지 못했습니다",
            })
          }
        >
          회원 실패 모달
        </button>
        <button
          type="button"
          onClick={() =>
            toast.modal({
              tone: "error",
              title: "추첨 실패",
              subject: "서예 초급 1반",
              callout: "추첨하지 못했습니다",
              allowInAudience: true,
            })
          }
        >
          추첨 실패 모달
        </button>
        <button type="button" onClick={() => setAudience(true)}>
          참관 시작
        </button>
        <button type="button" onClick={() => setAudience(false)}>
          참관 종료
        </button>
      </div>
    );
  }

  render(
    <ToastProvider>
      <AudienceModalHarness />
    </ToastProvider>,
  );

  // 참관 시작 전에 떠 있던 일반 알약은 참관을 켜면 즉시 치워진다
  await user.click(screen.getByRole("button", { name: "일반 알약" }));
  expect(screen.getByRole("status")).toHaveTextContent("신청 더미회원1");
  await user.click(screen.getByRole("button", { name: "참관 시작" }));
  expect(screen.getByRole("status")).toBeEmptyDOMElement();

  // 참관 중 도착한 일반 알약과 일반 모달은 모두 화면과 DOM에 뜨지 않는다
  await user.click(screen.getByRole("button", { name: "일반 알약" }));
  await user.click(screen.getByRole("button", { name: "회원 실패 모달" }));
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(document.body).not.toHaveTextContent("더미회원1");

  // 공개 허용 표시가 있는 알약과 추첨 실패 모달은 참관 중에도 바로 뜬다
  await user.click(screen.getByRole("button", { name: "허용 알약" }));
  expect(screen.getByRole("status")).toHaveTextContent(
    "추첨 완료 서예 초급 1반",
  );
  await user.click(screen.getByRole("button", { name: "추첨 실패 모달" }));
  const lotteryModal = screen.getByRole("alertdialog", { name: "추첨 실패" });
  expect(within(lotteryModal).getByText("서예 초급 1반")).toBeInTheDocument();
  await user.click(within(lotteryModal).getByRole("button", { name: "확인" }));
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

  // 참관이 끝나면 미뤄 둔 일반 모달만 뜨고, 숨긴 일반 알약은 다시 뜨지 않는다
  await user.click(screen.getByRole("button", { name: "참관 종료" }));
  expect(screen.getByRole("status")).not.toHaveTextContent("더미회원1");
  const memberModal = screen.getByRole("alertdialog", { name: "신청 실패" });
  expect(within(memberModal).getByText("더미회원1")).toBeInTheDocument();
  await user.click(within(memberModal).getByRole("button", { name: "확인" }));
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
});
