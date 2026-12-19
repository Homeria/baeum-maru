import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { HostError } from "../../../api/client";
import type { RoleCode } from "../../../api/generated/RoleCode";
import type { SharedMemoResponse } from "../../../api/generated/SharedMemoResponse";
import { clearSession, getSession, setSession } from "../../../api/session";
import {
  ToastProvider,
  ToastScope,
} from "../../../components/overlay/ToastProvider";
import {
  useToastAudience,
  useToastLocked,
} from "../../../components/overlay/useToast";
import { createSharedMemo, deleteSharedMemo, listSharedMemos } from "./api";
import { SharedMemosPage } from "./SharedMemosPage";

vi.mock("./api", () => ({
  listSharedMemos: vi.fn(),
  createSharedMemo: vi.fn(),
  deleteSharedMemo: vi.fn(),
}));

const SAMPLE_MEMOS: SharedMemoResponse[] = [
  {
    id: 12,
    authorName: "관리자1",
    createdAt: new Date(2026, 11, 19, 14, 25, 0).toISOString(),
    content: "3층 강의실 에어컨 고장, 수리 요청함.",
    canDelete: false,
  },
  {
    id: 11,
    authorName: "김직원",
    createdAt: new Date(2026, 11, 18, 16, 40, 0).toISOString(),
    content: "첫째 줄\n둘째 줄\n" + "A".repeat(80),
    canDelete: true,
  },
  {
    id: 10,
    authorName: "이임시",
    createdAt: new Date(2026, 11, 15, 9, 10, 0).toISOString(),
    content: "복사기 토너 예비분 2개 창고 선반에 둠.",
    canDelete: true,
  },
];

function signIn(role: RoleCode = "staff", token = "tok-1") {
  setSession({
    token,
    staff: { id: 2, name: "김직원", role },
  });
}

function ToastControls({
  audienceMode = false,
  locked = false,
}: {
  audienceMode?: boolean;
  locked?: boolean;
}) {
  useToastAudience(audienceMode);
  useToastLocked(locked);
  return null;
}

function renderPage(options?: {
  role?: RoleCode;
  showPage?: boolean;
  audienceMode?: boolean;
  locked?: boolean;
}) {
  const role = options?.role ?? "staff";
  const token = "tok-1";
  signIn(role, token);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = (props?: {
    showPage?: boolean;
    audienceMode?: boolean;
    locked?: boolean;
  }) => (
    <QueryClientProvider client={client}>
      <ToastProvider>
        <ToastControls
          audienceMode={props?.audienceMode ?? options?.audienceMode ?? false}
          locked={props?.locked ?? options?.locked ?? false}
        />
        <ToastScope
          canShow={() => {
            const current = getSession();
            return current !== null && current.token === token;
          }}
        >
          <header>
            <h1 tabIndex={-1}>공용 메모</h1>
          </header>
          {(props?.showPage ?? options?.showPage ?? true) ? (
            <SharedMemosPage />
          ) : (
            <p>다른 화면</p>
          )}
        </ToastScope>
      </ToastProvider>
    </QueryClientProvider>
  );
  const rendered = render(view());
  return {
    client,
    ...rendered,
    rerenderWith: (props: {
      showPage?: boolean;
      audienceMode?: boolean;
      locked?: boolean;
    }) => rendered.rerender(view(props)),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  clearSession();
});

test("서버 정렬 순서를 그대로 보여 주고 줄바꿈·긴 글자·canDelete별 삭제 버튼을 표시한다", async () => {
  vi.mocked(listSharedMemos).mockResolvedValue({ items: SAMPLE_MEMOS });

  renderPage();

  const list = await screen.findByRole("list");
  const rows = within(list).getAllByRole("listitem");
  expect(rows).toHaveLength(3);
  expect(rows[0]).toHaveTextContent("관리자1");
  expect(rows[0]).toHaveTextContent("2026-12-19 14:25");
  expect(within(rows[0]).queryByRole("button", { name: "삭제" })).toBeNull();

  expect(rows[1]).toHaveTextContent("김직원");
  expect(rows[1]).toHaveTextContent("2026-12-18 16:40");
  expect(rows[1]).toHaveTextContent("첫째 줄");
  expect(rows[1]).toHaveTextContent("A".repeat(80));
  expect(
    within(rows[1]).getByRole("button", { name: "삭제" }),
  ).toBeInTheDocument();
  expect(
    within(rows[2]).getByRole("button", { name: "삭제" }),
  ).toBeInTheDocument();
  expect(
    screen.getByText("회원 정보는 적지 마세요. 30일 뒤 지워집니다"),
  ).toBeInTheDocument();
});

test("빈 화면은 작성 가능 여부로 안내 문구가 달라지고 조회 전용은 쓰는 칸을 숨긴다", async () => {
  const user = userEvent.setup();
  vi.mocked(listSharedMemos)
    .mockRejectedValueOnce(new HostError(500, "목록을 불러오지 못했습니다"))
    .mockResolvedValue({ items: [] });

  const { unmount } = renderPage({ role: "staff" });

  expect(
    await screen.findByText("목록을 불러오지 못했습니다"),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "다시 시도" }));
  expect(
    await screen.findByText(
      "등록된 공용 메모가 없습니다. 위 칸에 다른 직원에게 전할 말을 적어 주세요.",
    ),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("새 메모")).toBeInTheDocument();

  unmount();
  renderPage({ role: "read_only" });
  expect(
    await screen.findByText("등록된 공용 메모가 없습니다."),
  ).toBeInTheDocument();
  expect(screen.queryByLabelText("새 메모")).toBeNull();
});

test("등록하면 입력을 비우고 초점을 유지하며 본문 없는 완료 알약을 띄운다", async () => {
  const user = userEvent.setup();
  vi.mocked(listSharedMemos).mockResolvedValue({ items: [] });
  vi.mocked(createSharedMemo).mockResolvedValue({ id: 21 });

  renderPage();

  const textarea = await screen.findByLabelText("새 메모");
  await user.type(textarea, "비밀 메모 본문");
  await user.click(screen.getByRole("button", { name: "등록" }));

  await waitFor(() =>
    expect(createSharedMemo).toHaveBeenCalledWith({
      content: "비밀 메모 본문",
    }),
  );
  await waitFor(() => expect(textarea).toHaveValue(""));
  expect(textarea).toHaveFocus();

  const toastRegion = screen.getByRole("region", { name: "알림" });
  expect(within(toastRegion).getByRole("status")).toHaveTextContent(
    "공용 메모 등록",
  );
  expect(toastRegion).not.toHaveTextContent("비밀 메모 본문");
});

test("한글 조합 중 Ctrl+Enter는 무시하고 일반 Enter는 줄바꿈이며 조합 뒤 Ctrl+Enter로 등록한다", async () => {
  vi.mocked(listSharedMemos).mockResolvedValue({ items: [] });
  vi.mocked(createSharedMemo).mockResolvedValue({ id: 22 });

  renderPage();

  const textarea = await screen.findByLabelText("새 메모");
  fireEvent.change(textarea, { target: { value: "공지" } });

  fireEvent.keyDown(textarea, {
    key: "Enter",
    ctrlKey: true,
    isComposing: true,
  });
  fireEvent.keyDown(textarea, { key: "Process", ctrlKey: true });
  fireEvent.keyDown(textarea, { key: "Enter" });
  expect(createSharedMemo).not.toHaveBeenCalled();

  fireEvent.keyDown(textarea, { key: "Enter", ctrlKey: true });
  await waitFor(() =>
    expect(createSharedMemo).toHaveBeenCalledWith({ content: "공지" }),
  );
});

test("저장 중 중복 제출을 막고 화면을 이동한 뒤 도착한 완료·실패 알림도 띄운다", async () => {
  const user = userEvent.setup();
  vi.mocked(listSharedMemos).mockResolvedValue({ items: [] });

  let resolveCreate!: (value: { id: number }) => void;
  vi.mocked(createSharedMemo).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolveCreate = resolve;
      }),
  );

  const { rerenderWith } = renderPage();
  const textarea = await screen.findByLabelText("새 메모");
  await user.type(textarea, "이동 전 작성");
  await user.click(screen.getByRole("button", { name: "등록" }));

  expect(textarea).toHaveAttribute("readonly");
  expect(screen.getByRole("button", { name: "등록하는 중…" })).toBeDisabled();
  await user.type(textarea, "추가");
  expect(textarea).toHaveValue("이동 전 작성");
  fireEvent.keyDown(textarea, { key: "Enter", ctrlKey: true });
  expect(createSharedMemo).toHaveBeenCalledTimes(1);

  rerenderWith({ showPage: false });
  expect(screen.getByText("다른 화면")).toBeInTheDocument();

  await act(async () => {
    resolveCreate({ id: 23 });
  });
  const toastRegion = screen.getByRole("region", { name: "알림" });
  expect(within(toastRegion).getByRole("status")).toHaveTextContent(
    "공용 메모 등록",
  );
});

test("422 content 오류는 인라인으로 보여 주고 입력을 유지하며, 4xx 거절과 5xx·응답 없음은 모달로 알린다", async () => {
  const user = userEvent.setup();
  vi.mocked(listSharedMemos).mockResolvedValue({ items: [] });
  vi.mocked(createSharedMemo)
    .mockRejectedValueOnce(
      new HostError(422, "입력 오류", "INVALID_INPUT", null, [
        { field: "content", message: "메모는 1자 이상 500자 이하입니다" },
      ]),
    )
    .mockRejectedValueOnce(new HostError(403, "권한 없음", "NOT_ALLOWED"))
    .mockRejectedValueOnce(new HostError(500, "서버 오류", "INTERNAL"));

  renderPage();

  const textarea = await screen.findByLabelText("새 메모");
  await user.type(textarea, "유지할 글");
  await user.click(screen.getByRole("button", { name: "등록" }));

  expect(
    await screen.findByText("메모는 1자 이상 500자 이하입니다"),
  ).toBeInTheDocument();
  expect(textarea).toHaveValue("유지할 글");
  expect(textarea).toHaveAttribute("aria-invalid", "true");
  expect(textarea).toHaveFocus();

  const listCallsAfter422 = vi.mocked(listSharedMemos).mock.calls.length;

  await user.click(screen.getByRole("button", { name: "등록" }));
  const rejectDialog = await screen.findByRole("alertdialog");
  expect(rejectDialog).toHaveTextContent("공용 메모 등록 실패");
  expect(rejectDialog).toHaveTextContent("메모는 저장되지 않았습니다.");
  await user.click(within(rejectDialog).getByRole("button", { name: "확인" }));
  expect(vi.mocked(listSharedMemos).mock.calls.length).toBe(listCallsAfter422);

  await user.click(screen.getByRole("button", { name: "등록" }));
  const serverDialog = await screen.findByRole("alertdialog");
  expect(serverDialog).toHaveTextContent(
    "저장됐는지 확인하지 못했습니다. 목록을 확인한 뒤 다시 해 주세요.",
  );
  await waitFor(() =>
    expect(vi.mocked(listSharedMemos).mock.calls.length).toBeGreaterThan(
      listCallsAfter422,
    ),
  );
});

test("삭제 확인 모달 취소 시 초점이 돌아오고, 성공·404·403 결과를 알맞게 처리한다", async () => {
  const user = userEvent.setup();
  vi.mocked(listSharedMemos).mockResolvedValue({ items: SAMPLE_MEMOS });
  vi.mocked(deleteSharedMemo)
    .mockRejectedValueOnce(
      new HostError(404, "없는 메모입니다", "SHARED_MEMO_NOT_FOUND"),
    )
    .mockRejectedValueOnce(
      new HostError(403, "남의 메모는 지울 수 없습니다", "NOT_ALLOWED"),
    )
    .mockResolvedValueOnce(undefined);

  renderPage();

  const deleteButtons = await screen.findAllByRole("button", { name: "삭제" });
  deleteButtons[0].focus();
  await user.click(deleteButtons[0]);

  const confirmDialog = screen.getByRole("dialog", {
    name: "공용 메모를 삭제할까요?",
  });
  expect(confirmDialog).toHaveTextContent("김직원");
  expect(confirmDialog).toHaveTextContent("첫째 줄");
  expect(confirmDialog).toHaveTextContent("삭제하면 되돌릴 수 없습니다.");
  const cancelBtn = within(confirmDialog).getByRole("button", { name: "취소" });
  expect(cancelBtn).toHaveFocus();

  await user.click(cancelBtn);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(deleteButtons[0]).toHaveFocus();

  // 404 이미 지워진 메모
  const callsBefore404 = vi.mocked(listSharedMemos).mock.calls.length;
  await user.click(deleteButtons[0]);
  await user.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "삭제" }),
  );
  const notFoundModal = await screen.findByRole("alertdialog");
  expect(notFoundModal).toHaveTextContent("이미 지워진 메모");
  await waitFor(() =>
    expect(vi.mocked(listSharedMemos).mock.calls.length).toBeGreaterThan(
      callsBefore404,
    ),
  );
  await user.click(within(notFoundModal).getByRole("button", { name: "확인" }));

  // 403 실패
  await user.click(deleteButtons[0]);
  await user.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "삭제" }),
  );
  const forbiddenModal = await screen.findByRole("alertdialog");
  expect(forbiddenModal).toHaveTextContent("공용 메모 삭제 실패");
  expect(forbiddenModal).toHaveTextContent("남의 메모는 지울 수 없습니다");
  await user.click(
    within(forbiddenModal).getByRole("button", { name: "확인" }),
  );

  // 성공 알약
  await user.click(deleteButtons[0]);
  await user.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "삭제" }),
  );
  const toastRegion = screen.getByRole("region", { name: "알림" });
  await waitFor(() =>
    expect(within(toastRegion).getByRole("status")).toHaveTextContent(
      "공용 메모 삭제 김직원",
    ),
  );
});

test("목록을 다시 받는 동안 쓰던 글과 초점을 유지하고, 초점 있던 삭제 버튼이 사라지면 가까운 버튼이나 제목으로 옮긴다", async () => {
  const user = userEvent.setup();
  let nextItems: SharedMemoResponse[] = SAMPLE_MEMOS;
  vi.mocked(listSharedMemos).mockImplementation(async () => ({
    items: nextItems,
  }));

  const { client } = renderPage();

  const textarea = await screen.findByLabelText("새 메모");
  await user.type(textarea, "계속 쓰는 중");
  expect(textarea).toHaveFocus();

  nextItems = [
    {
      id: 99,
      authorName: "박직원",
      createdAt: new Date(2026, 11, 19, 15, 0, 0).toISOString(),
      content: "다른 PC에서 추가한 메모",
      canDelete: false,
    },
    ...SAMPLE_MEMOS,
  ];
  await act(async () => {
    await client.invalidateQueries({ queryKey: ["shared-memos"] });
  });
  expect(
    await screen.findByText("다른 PC에서 추가한 메모"),
  ).toBeInTheDocument();
  expect(textarea).toHaveValue("계속 쓰는 중");
  expect(textarea).toHaveFocus();

  // 초점이 있던 삭제 버튼(id: 11)이 사라지면 다음 삭제 가능 버튼(id: 10)으로 이동
  const buttonsBefore = screen.getAllByRole("button", { name: "삭제" });
  buttonsBefore[0].focus();
  expect(buttonsBefore[0]).toHaveFocus();

  nextItems = [SAMPLE_MEMOS[2]];
  await act(async () => {
    await client.invalidateQueries({ queryKey: ["shared-memos"] });
  });
  await waitFor(() =>
    expect(screen.getAllByRole("button", { name: "삭제" })).toHaveLength(1),
  );
  expect(screen.getByRole("button", { name: "삭제" })).toHaveFocus();

  // 마지막 삭제 가능 버튼까지 사라지면 화면 제목(h1)으로 이동
  nextItems = [SAMPLE_MEMOS[0]];
  await act(async () => {
    await client.invalidateQueries({ queryKey: ["shared-memos"] });
  });
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: "삭제" })).toBeNull(),
  );
  expect(screen.getByRole("heading", { name: "공용 메모" })).toHaveFocus();
});

test("공개 참관·화면 잠금 중에는 공용 메모 알약과 모달이 뜨지 않고, 로그아웃 뒤 도착한 응답도 무시한다", async () => {
  const user = userEvent.setup();
  vi.mocked(listSharedMemos).mockResolvedValue({ items: [] });

  let rejectLogout!: (reason?: unknown) => void;
  vi.mocked(createSharedMemo)
    .mockResolvedValueOnce({ id: 31 })
    .mockRejectedValueOnce(new HostError(403, "참관 중 실패", "NOT_ALLOWED"))
    .mockRejectedValueOnce(new HostError(403, "잠금 중 실패", "NOT_ALLOWED"))
    .mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectLogout = reject;
        }),
    );

  const { rerenderWith } = renderPage({ audienceMode: true });
  const textarea = await screen.findByLabelText("새 메모");

  // 공개 참관 중 완료 알약은 버린다
  await user.type(textarea, "참관 중 메모");
  await user.click(screen.getByRole("button", { name: "등록" }));
  await waitFor(() => expect(createSharedMemo).toHaveBeenCalledTimes(1));
  expect(
    within(screen.getByRole("region", { name: "알림" })).getByRole("status"),
  ).toBeEmptyDOMElement();

  // 공개 참관 중 실패 모달은 보류했다가 참관 종료 뒤 띄운다
  await user.type(textarea, "참관 중 실패 메모");
  await user.click(screen.getByRole("button", { name: "등록" }));
  await waitFor(() => expect(createSharedMemo).toHaveBeenCalledTimes(2));
  expect(screen.queryByRole("alertdialog")).toBeNull();

  rerenderWith({ audienceMode: false, locked: false });
  const audienceEndModal = await screen.findByRole("alertdialog");
  expect(audienceEndModal).toHaveTextContent("참관 중 실패");
  await user.click(
    within(audienceEndModal).getByRole("button", { name: "확인" }),
  );

  // 화면 잠금 중 실패 모달은 보류했다가 잠금 해제 뒤 띄운다
  rerenderWith({ audienceMode: false, locked: true });
  await user.type(textarea, "잠금 중 실패 메모");
  await user.click(screen.getByRole("button", { name: "등록" }));
  await waitFor(() => expect(createSharedMemo).toHaveBeenCalledTimes(3));
  expect(screen.queryByRole("alertdialog")).toBeNull();

  rerenderWith({ audienceMode: false, locked: false });
  const lockEndModal = await screen.findByRole("alertdialog");
  expect(lockEndModal).toHaveTextContent("잠금 중 실패");
  await user.click(within(lockEndModal).getByRole("button", { name: "확인" }));

  // 로그아웃 뒤 늦게 도착한 실패 응답도 알약·모달을 띄우지 않는다
  await user.type(textarea, "로그아웃 직전 메모");
  await user.click(screen.getByRole("button", { name: "등록" }));
  clearSession();

  await act(async () => {
    rejectLogout(new HostError(403, "늦은 실패", "NOT_ALLOWED"));
  });
  expect(
    within(screen.getByRole("region", { name: "알림" })).getByRole("status"),
  ).toBeEmptyDOMElement();
  expect(screen.queryByRole("alertdialog")).toBeNull();
});

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test("응답이 늦어도 등록 성공·422·실패 모달 닫기 뒤에 입력 칸에서 바로 이어 쓸 수 있고 저장 중 입력과 중복 저장을 막는다", async () => {
  const user = userEvent.setup();
  vi.mocked(listSharedMemos).mockResolvedValue({ items: SAMPLE_MEMOS });

  const deferreds = [
    createDeferred<{ id: number }>(),
    createDeferred<{ id: number }>(),
    createDeferred<{ id: number }>(),
    createDeferred<{ id: number }>(),
    createDeferred<{ id: number }>(),
    createDeferred<{ id: number }>(),
  ];
  let callIndex = 0;
  vi.mocked(createSharedMemo).mockImplementation(
    () => deferreds[callIndex++].promise,
  );

  renderPage();
  const textarea = await screen.findByLabelText("새 메모");
  const submitBtn = screen.getByRole("button", { name: "등록" });

  // 1) 버튼 클릭 -> 지연 201 성공
  await user.type(textarea, "첫 메모");
  await user.click(submitBtn);
  await user.type(textarea, "수정시도");
  expect(textarea).toHaveValue("첫 메모");
  fireEvent.keyDown(textarea, { key: "Enter", ctrlKey: true });
  expect(createSharedMemo).toHaveBeenCalledTimes(1);
  await act(async () => {
    deferreds[0].resolve({ id: 101 });
  });
  await waitFor(() => expect(textarea).toHaveValue(""));
  expect(textarea).toHaveFocus();

  // 2) Ctrl+Enter -> 지연 201 성공
  await user.type(textarea, "둘째 메모");
  fireEvent.keyDown(textarea, { key: "Enter", ctrlKey: true });
  await act(async () => {
    deferreds[1].resolve({ id: 102 });
  });
  await waitFor(() => expect(textarea).toHaveValue(""));
  expect(textarea).toHaveFocus();

  // 3) 버튼 클릭 -> 지연 422 content
  await user.type(textarea, "세번째 메모");
  await user.click(submitBtn);
  await act(async () => {
    deferreds[2].reject(
      new HostError(422, "입력 오류", "INVALID_INPUT", null, [
        { field: "content", message: "메모는 500자까지 씁니다" },
      ]),
    );
  });
  expect(
    await screen.findByText("메모는 500자까지 씁니다"),
  ).toBeInTheDocument();
  expect(textarea).toHaveValue("세번째 메모");
  expect(textarea).toHaveFocus();

  // 4) Ctrl+Enter -> 지연 422 content
  fireEvent.keyDown(textarea, { key: "Enter", ctrlKey: true });
  await act(async () => {
    deferreds[3].reject(
      new HostError(422, "입력 오류", "INVALID_INPUT", null, [
        { field: "content", message: "메모는 500자까지 씁니다" },
      ]),
    );
  });
  expect(
    await screen.findByText("메모는 500자까지 씁니다"),
  ).toBeInTheDocument();
  expect(textarea).toHaveFocus();

  // 5) 버튼 클릭 -> 지연 500 실패 모달 닫기
  await user.click(submitBtn);
  await act(async () => {
    deferreds[4].reject(new HostError(500, "서버 오류", "INTERNAL"));
  });
  const modal1 = await screen.findByRole("alertdialog");
  await user.click(within(modal1).getByRole("button", { name: "확인" }));
  expect(textarea).toHaveFocus();

  // 6) Ctrl+Enter -> 지연 500 실패 모달 닫기
  fireEvent.keyDown(textarea, { key: "Enter", ctrlKey: true });
  await act(async () => {
    deferreds[5].reject(new HostError(500, "서버 오류", "INTERNAL"));
  });
  const modal2 = await screen.findByRole("alertdialog");
  await user.click(within(modal2).getByRole("button", { name: "확인" }));
  expect(textarea).toHaveFocus();
});

test("저장 중 사용자가 다른 곳으로 초점을 옮기면 응답이 와도 초점을 빼앗지 않는다", async () => {
  const user = userEvent.setup();
  vi.mocked(listSharedMemos).mockResolvedValue({ items: SAMPLE_MEMOS });

  const first = createDeferred<{ id: number }>();
  const second = createDeferred<{ id: number }>();
  vi.mocked(createSharedMemo)
    .mockImplementationOnce(() => first.promise)
    .mockImplementationOnce(() => second.promise);

  renderPage();
  const textarea = await screen.findByLabelText("새 메모");
  const deleteButtons = await screen.findAllByRole("button", { name: "삭제" });

  // 지연 201 성공 중 삭제 버튼으로 이동
  await user.type(textarea, "이동 테스트1");
  await user.click(screen.getByRole("button", { name: "등록" }));
  deleteButtons[0].focus();
  expect(deleteButtons[0]).toHaveFocus();

  await act(async () => {
    first.resolve({ id: 201 });
  });
  await waitFor(() => expect(textarea).toHaveValue(""));
  expect(deleteButtons[0]).toHaveFocus();

  // 지연 422 실패 중 삭제 버튼으로 이동
  await user.type(textarea, "이동 테스트2");
  fireEvent.keyDown(textarea, { key: "Enter", ctrlKey: true });
  deleteButtons[0].focus();
  expect(deleteButtons[0]).toHaveFocus();

  await act(async () => {
    second.reject(
      new HostError(422, "입력 오류", "INVALID_INPUT", null, [
        { field: "content", message: "메모는 500자까지 씁니다" },
      ]),
    );
  });
  expect(
    await screen.findByText("메모는 500자까지 씁니다"),
  ).toBeInTheDocument();
  expect(deleteButtons[0]).toHaveFocus();
});
