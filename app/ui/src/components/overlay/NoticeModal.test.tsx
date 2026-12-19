import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import type { NoticeModalItem } from "../../lib/toastMessage";
import { ModalDialog } from "./ModalDialog";
import { ToastProvider } from "./ToastProvider";
import { useToast } from "./useToast";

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
