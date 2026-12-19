import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import type { MemberResponse } from "../../../api/generated/MemberResponse";
import { setSession, type Session } from "../../../api/session";
import { ToastProvider } from "../../../components/overlay/ToastProvider";
import { createMember, deleteMember, searchMembers, updateMember } from "./api";
import { MembersPage } from "./MembersPage";

vi.mock("./api", () => ({
  searchMembers: vi.fn(),
  getMember: vi.fn(),
  createMember: vi.fn(),
  updateMember: vi.fn(),
  deleteMember: vi.fn(),
}));

const SAMPLE_MEMBER: MemberResponse = {
  id: 1,
  memberNo: "M001",
  name: "홍길동",
  phoneNumber: "01012345678",
  birthDate: "1955-03-15",
  gender: "male",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

function renderPage(role: Session["staff"]["role"] = "admin") {
  setSession({
    token: "tok",
    staff: { id: 1, name: "직원1", role },
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MembersPage />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(searchMembers).mockResolvedValue({
    items: [SAMPLE_MEMBER],
    total: 1,
    page: 1,
    pageSize: 20,
  });
  vi.mocked(createMember).mockResolvedValue(SAMPLE_MEMBER);
  vi.mocked(updateMember).mockResolvedValue(SAMPLE_MEMBER);
  vi.mocked(deleteMember).mockResolvedValue(undefined);
});

test("회원 추가 대화상자에서 입력 중 닫기를 누르면 확인하고, 추가하면 알림을 띄운다", async () => {
  const user = userEvent.setup();
  renderPage("admin");

  expect(await screen.findByText("홍길동")).toBeInTheDocument();
  expect(screen.getByText("010-1234-5678")).toBeInTheDocument();
  expect(screen.getByText("총 1명")).toBeInTheDocument();
  expect(screen.getByText("1 / 1쪽")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "+ 회원 추가" }));
  const dialog = screen.getByRole("dialog", { name: "새 회원 추가" });

  await user.type(within(dialog).getByLabelText("회원번호"), "M002");
  await user.type(within(dialog).getByLabelText("이름"), "김영희");
  await user.type(within(dialog).getByLabelText("연락처"), "010-9876-5432");
  await user.click(within(dialog).getByRole("radio", { name: "여성" }));

  // 바꾼 내용이 있으면 닫기 시 확인 창이 뜬다
  await user.click(within(dialog).getByRole("button", { name: "취소" }));
  expect(
    screen.getByRole("dialog", { name: "저장하지 않은 내용이 있습니다" }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "계속 편집" }));

  await user.click(within(dialog).getByRole("button", { name: "회원 추가" }));

  expect(createMember).toHaveBeenCalledWith({
    memberNo: "M002",
    name: "김영희",
    phoneNumber: "010-9876-5432",
    birthDate: null,
    gender: "female",
  });
  const statusRegion = await screen.findByRole("status");
  expect(statusRegion).toHaveTextContent("회원 추가 김영희(여) · M002");
  expect(within(statusRegion).queryByRole("button")).not.toBeInTheDocument();
});

test("회원 고치기 대화상자에서 삭제를 누르면 확인 대화상자 뒤에 삭제한다", async () => {
  const user = userEvent.setup();
  renderPage("admin");

  expect(await screen.findByText("홍길동")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "고치기" }));

  const dialog = screen.getByRole("dialog", { name: "회원 고치기" });
  expect(within(dialog).getByLabelText("이름")).toHaveValue("홍길동");
  expect(within(dialog).getByRole("radio", { name: "남성" })).toBeChecked();
  expect(
    within(dialog).getByText("신청 기록이 없는 회원만 삭제할 수 있습니다."),
  ).toBeInTheDocument();

  await user.click(within(dialog).getByRole("button", { name: "회원 삭제" }));
  const confirm = screen.getByRole("dialog", {
    name: "홍길동님을 삭제할까요?",
  });
  expect(within(confirm).getByRole("button", { name: "취소" })).toHaveFocus();

  await user.click(within(confirm).getByRole("button", { name: "회원 삭제" }));
  expect(deleteMember).toHaveBeenCalledWith(1, expect.anything());
  expect(await screen.findByRole("status")).toHaveTextContent(
    "회원 삭제 홍길동 · M001",
  );
});

test("임시 직원은 회원 고치기는 가능하지만 회원 삭제 버튼과 안내는 보이지 않는다", async () => {
  const user = userEvent.setup();
  renderPage("temp_staff");

  expect(await screen.findByText("홍길동")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "고치기" }));

  const dialog = screen.getByRole("dialog", { name: "회원 고치기" });
  expect(
    within(dialog).queryByRole("button", { name: "회원 삭제" }),
  ).not.toBeInTheDocument();
  expect(
    within(dialog).queryByText("신청 기록이 없는 회원만 삭제할 수 있습니다."),
  ).not.toBeInTheDocument();
});

test("조회 전용 역할에게는 회원 추가와 고치기 동작을 숨긴다", async () => {
  const user = userEvent.setup();
  renderPage("read_only");

  expect(await screen.findByText("홍길동")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "+ 회원 추가" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "고치기" }),
  ).not.toBeInTheDocument();

  await user.click(screen.getByText("홍길동"));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test("회원 고치기에서 한 칸을 고쳐 저장하면 전후 비교 토스트를 띄운다", async () => {
  const user = userEvent.setup();
  renderPage("admin");

  expect(await screen.findByText("홍길동")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "고치기" }));

  const dialog = screen.getByRole("dialog", { name: "회원 고치기" });
  const memberNoInput = within(dialog).getByLabelText("회원번호");
  await user.clear(memberNoInput);
  await user.type(memberNoInput, "M009");
  await user.click(within(dialog).getByRole("button", { name: "회원 저장" }));

  expect(await screen.findByRole("status")).toHaveTextContent(
    "회원 수정 홍길동 · 회원번호 M001 → M009",
  );
});
