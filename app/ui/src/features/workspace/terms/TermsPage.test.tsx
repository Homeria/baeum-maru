import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import type { TermResponse } from "../../../api/generated/TermResponse";
import { setSession, type Session } from "../../../api/session";
import { ToastProvider } from "../../../components/overlay/ToastProvider";
import { createTerm, deleteTerm, listTerms, updateTerm } from "./api";
import { TermBar } from "./TermBar";
import { TermsPage } from "./TermsPage";

vi.mock("./api", () => ({
  listTerms: vi.fn(),
  createTerm: vi.fn(),
  updateTerm: vi.fn(),
  deleteTerm: vi.fn(),
}));

const TERMS: readonly TermResponse[] = [
  {
    id: 3,
    name: "2026년 3학기",
    startsOn: "2026-09-01",
    endsOn: "2026-11-30",
    confirmationRequired: true,
    timeOverlapRule: true,
    sameSubjectRule: true,
    maxApplications: 4,
    courseCount: 12,
  },
  {
    id: 2,
    name: "2026년 2학기",
    startsOn: "2026-06-01",
    endsOn: "2026-08-31",
    confirmationRequired: false,
    timeOverlapRule: true,
    sameSubjectRule: false,
    maxApplications: 3,
    courseCount: 8,
  },
  {
    id: 1,
    name: "2026년 1학기",
    startsOn: "2026-03-01",
    endsOn: "2026-05-31",
    confirmationRequired: false,
    timeOverlapRule: false,
    sameSubjectRule: false,
    maxApplications: null,
    courseCount: 0,
  },
];

function renderPage(
  role: Session["staff"]["role"] = "admin",
  onStartSetup?: (terms: readonly TermResponse[]) => void,
) {
  setSession({
    token: "tok",
    staff: { id: 1, name: "관리자1", role },
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <TermsPage today="2026-07-15" onStartSetup={onStartSetup} />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listTerms).mockResolvedValue({ items: [...TERMS] });
  vi.mocked(createTerm).mockResolvedValue({ id: 4 });
  vi.mocked(updateTerm).mockResolvedValue(TERMS[0]);
  vi.mocked(deleteTerm).mockResolvedValue(undefined);
});

test("학기 상태 필터·운영 기간·강좌 수·학기 설정 요약을 보여 주고 새 학기 준비를 부른다", async () => {
  const user = userEvent.setup();
  const onStartSetup = vi.fn();
  renderPage("admin", onStartSetup);

  expect(await screen.findByText("2026년 3학기")).toBeInTheDocument();
  expect(screen.getByText("2026-09-01 ~ 11-30")).toBeInTheDocument();
  expect(screen.getByText("12개")).toBeInTheDocument();
  expect(
    screen.getByText("최대 4개 · 시간 겹침 금지 · 같은 과목 금지 · 확정 받기"),
  ).toBeInTheDocument();
  expect(screen.getByText("예정")).toBeInTheDocument();
  expect(screen.getByText("진행 중")).toBeInTheDocument();
  expect(screen.getByText("종료")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "예정·진행 중 (2)" }));
  expect(screen.getByText("총 2개")).toBeInTheDocument();
  expect(screen.queryByText("2026년 1학기")).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "종료 (1)" }));
  expect(screen.getByText("총 1개")).toBeInTheDocument();
  expect(screen.getByText("2026년 1학기")).toBeInTheDocument();
  expect(screen.queryByText("2026년 3학기")).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "+ 새 학기 준비" }));
  expect(onStartSetup).toHaveBeenCalledWith(TERMS);
});

test("학기 고치기 대화상자에서 설정을 저장하고 강좌 없는 학기를 삭제할 수 있다", async () => {
  const user = userEvent.setup();
  renderPage("staff");

  expect(await screen.findByText("2026년 3학기")).toBeInTheDocument();
  const editButtons = screen.getAllByRole("button", { name: "고치기" });
  await user.click(editButtons[0]);

  const dialog = screen.getByRole("dialog", { name: "학기 고치기" });
  expect(
    within(dialog).getByText("2026년 3학기 설정과 신청 규칙을 바꿉니다."),
  ).toBeInTheDocument();
  await user.click(
    within(dialog).getByRole("checkbox", {
      name: "선발 마감 뒤 당첨자에게 확정 받기",
    }),
  );
  await user.click(within(dialog).getByRole("button", { name: "학기 저장" }));

  expect(updateTerm).toHaveBeenCalledWith(3, {
    name: "2026년 3학기",
    startsOn: "2026-09-01",
    endsOn: "2026-11-30",
    confirmationRequired: false,
    timeOverlapRule: true,
    sameSubjectRule: true,
    maxApplications: 4,
  });
  const statusRegion = screen.getByRole("status");
  expect(
    await within(statusRegion).findByText("학기 수정"),
  ).toBeInTheDocument();
  expect(statusRegion).toHaveTextContent(
    "학기 수정 2026년 3학기 · 확정 받기 끔",
  );
  expect(
    within(statusRegion).queryByRole("button", { name: "닫기" }),
  ).not.toBeInTheDocument();

  await user.click(editButtons[2]);
  const deleteDialog = screen.getByRole("dialog", { name: "학기 고치기" });
  await user.click(
    within(deleteDialog).getByRole("button", { name: "학기 삭제" }),
  );
  const confirm = screen.getByRole("dialog", {
    name: "2026년 1학기 학기를 삭제할까요?",
  });
  await user.click(within(confirm).getByRole("button", { name: "삭제" }));
  expect(deleteTerm).toHaveBeenCalledWith(1, expect.anything());
  expect(
    await within(statusRegion).findByText("학기 삭제"),
  ).toBeInTheDocument();
  expect(statusRegion).toHaveTextContent("학기 삭제 2026년 1학기");
});

test("TermBar에서 학기를 고치면 1번 완료 토스트를 띄운다", async () => {
  const user = userEvent.setup();
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const onSelect = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <TermBar terms={TERMS} current={TERMS[0]} onSelect={onSelect} canEdit />
      </ToastProvider>
    </QueryClientProvider>,
  );

  await user.click(screen.getByRole("button", { name: "학기 고치기" }));
  const dialog = screen.getByRole("dialog", { name: "학기 고치기" });
  await user.click(within(dialog).getByRole("button", { name: "학기 저장" }));

  const statusRegion = screen.getByRole("status");
  expect(
    await within(statusRegion).findByText("학기 수정"),
  ).toBeInTheDocument();
  expect(statusRegion).toHaveTextContent(
    "학기 수정 2026년 3학기 · 바뀐 내용 없음",
  );
  expect(within(statusRegion).queryByRole("button")).not.toBeInTheDocument();
  expect(onSelect).toHaveBeenCalledWith(3);
});

test("조회 전용 역할에게는 추가·고치기 버튼을 숨긴다", async () => {
  renderPage("read_only");

  expect(await screen.findByText("2026년 3학기")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "+ 새 학기 준비" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "고치기" }),
  ).not.toBeInTheDocument();
});
