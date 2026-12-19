import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToastProvider } from "../../../components/overlay/ToastProvider";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { HostError } from "../../../api/client";
import type { StaffResponse } from "../../../api/generated/StaffResponse";
import { listAccessLogs } from "../access-logs";
import { createStaff, listStaff, resetStaffPin, updateStaff } from "./api";
import { StaffAdminPage } from "./StaffAdminPage";

vi.mock("./api", () => ({
  listStaff: vi.fn(),
  createStaff: vi.fn(),
  updateStaff: vi.fn(),
  resetStaffPin: vi.fn(),
}));

vi.mock("../access-logs/api", () => ({
  listAccessLogs: vi.fn(),
}));

const SAMPLE_STAFF: StaffResponse[] = [
  {
    id: 1,
    name: "관리자1",
    role: "admin",
    validUntil: null,
    disabled: false,
    locked: false,
    lastLoginAt: "2026-05-20T01:00:00Z",
  },
  {
    id: 2,
    name: "잠긴직원",
    role: "staff",
    validUntil: null,
    disabled: false,
    locked: true,
    lastLoginAt: null,
  },
  {
    id: 3,
    name: "퇴사직원",
    role: "temp_staff",
    validUntil: "2026-12-31",
    disabled: true,
    locked: false,
    lastLoginAt: null,
  },
];

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <StaffAdminPage />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listStaff).mockResolvedValue({ items: SAMPLE_STAFF });
  vi.mocked(createStaff).mockResolvedValue({ id: 4 });
  vi.mocked(updateStaff).mockResolvedValue(SAMPLE_STAFF[0]);
  vi.mocked(resetStaffPin).mockResolvedValue(undefined);
  vi.mocked(listAccessLogs).mockResolvedValue({
    items: [
      {
        id: 10,
        occurredAt: "2026-06-01T01:02:03Z",
        staffId: 2,
        staffName: "잠긴직원",
        deviceName: null,
        event: "login_failed",
      },
    ],
    total: 1,
    page: 1,
    pageSize: 50,
  });
});

test("직원 목록 검색·상태 배지·마지막 접속과 직원 등록 대화상자 닫기 확인이 동작한다", async () => {
  const user = userEvent.setup();
  renderPage();

  expect(await screen.findByText("사용 중")).toBeInTheDocument();
  expect(screen.getByText("잠김")).toBeInTheDocument();
  expect(screen.getByText("사용 중지")).toBeInTheDocument();
  expect(screen.getByText("2026-05-20")).toBeInTheDocument();
  expect(screen.getByText("총 3명")).toBeInTheDocument();

  const search = screen.getByLabelText("직원 이름 검색");
  await user.type(search, "잠긴");
  expect(screen.getByText("잠긴직원")).toBeInTheDocument();
  expect(screen.queryByText("퇴사직원")).not.toBeInTheDocument();
  await user.clear(search);

  await user.click(screen.getByRole("button", { name: "+ 직원 추가" }));
  const dialog = screen.getByRole("dialog", { name: "새 직원 등록" });

  await user.type(within(dialog).getByLabelText("이름"), "새직원");
  await user.click(within(dialog).getByRole("radio", { name: "임시 직원" }));
  await user.type(within(dialog).getByLabelText("유효기간"), "20270630");
  await user.type(within(dialog).getByLabelText("PIN"), "1234");
  await user.type(within(dialog).getByLabelText("PIN 한 번 더"), "1234");

  await user.click(within(dialog).getByRole("button", { name: "취소" }));
  expect(
    screen.getByRole("dialog", { name: "저장하지 않은 내용이 있습니다" }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "계속 편집" }));

  await user.click(within(dialog).getByRole("button", { name: "직원 등록" }));
  expect(createStaff).toHaveBeenCalledWith({
    name: "새직원",
    role: "temp_staff",
    validUntil: "2027-06-30",
    pin: "1234",
  });
  expect(await screen.findByRole("status")).toHaveTextContent(
    "직원 등록 새직원(임시 직원)",
  );
});

test("잠긴 직원 고치기에서 잠김 경고 배너와 PIN 초기화 모달이 동작하고 사용 중지 확인이 된다", async () => {
  const user = userEvent.setup();
  vi.mocked(updateStaff).mockResolvedValue({
    ...SAMPLE_STAFF[1],
    disabled: true,
  });
  renderPage();

  expect(await screen.findByText("잠긴직원")).toBeInTheDocument();
  const editButtons = screen.getAllByRole("button", { name: "고치기" });
  await user.click(editButtons[1]);

  const editDialog = screen.getByRole("dialog", { name: "직원 고치기" });
  expect(
    within(editDialog).getByText("PIN 5회 연속 틀림으로 잠긴 계정입니다."),
  ).toBeInTheDocument();

  await user.click(
    within(editDialog).getByRole("button", { name: "PIN 초기화" }),
  );

  const dialog = screen.getByRole("dialog", { name: "PIN 초기화" });
  expect(within(dialog).getByLabelText("새 PIN")).toHaveFocus();

  await user.type(within(dialog).getByLabelText("새 PIN"), "5678");
  await user.type(within(dialog).getByLabelText("새 PIN 한 번 더"), "0000");
  await user.click(within(dialog).getByRole("button", { name: "PIN 초기화" }));

  expect(resetStaffPin).not.toHaveBeenCalled();
  expect(within(dialog).getByRole("alert")).toBeInTheDocument();

  await user.clear(within(dialog).getByLabelText("새 PIN 한 번 더"));
  await user.type(within(dialog).getByLabelText("새 PIN 한 번 더"), "5678");
  await user.click(within(dialog).getByRole("button", { name: "PIN 초기화" }));

  expect(resetStaffPin).toHaveBeenCalledWith(2, "5678");
  expect(await screen.findByRole("status")).toHaveTextContent(
    "PIN 초기화 잠긴직원 · 잠금 풀림",
  );

  // 사용 중지 확인 대화상자
  await user.click(screen.getAllByRole("button", { name: "고치기" })[1]);
  const secondEdit = screen.getByRole("dialog", { name: "직원 고치기" });
  await user.click(
    within(secondEdit).getByRole("button", { name: "사용 중지" }),
  );
  const confirm = screen.getByRole("dialog", {
    name: "잠긴직원 계정을 사용 중지할까요?",
  });
  await user.click(within(confirm).getByRole("button", { name: "사용 중지" }));
  expect(updateStaff).toHaveBeenCalledWith(2, {
    name: "잠긴직원",
    role: "staff",
    validUntil: null,
    disabled: true,
  });
});

test("접속 기록 하위 탭에서 표·사건 배지·쪽 이동 푸터를 보여 주고 새로고침이 동작한다", async () => {
  const user = userEvent.setup();
  renderPage();

  await user.click(screen.getByRole("tab", { name: "접속 기록" }));
  expect(await screen.findByText("로그인 실패")).toBeInTheDocument();
  expect(screen.getByText("호스트 PC")).toBeInTheDocument();
  expect(screen.getByText("총 1건")).toBeInTheDocument();
  expect(screen.getByText("1 / 1쪽 (최근 기록부터 표시)")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "새로고침" }));
  expect(listAccessLogs).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole("tab", { name: "기기" })).not.toBeInTheDocument();
  expect(screen.queryByRole("tab", { name: "백업" })).not.toBeInTheDocument();
});

test("BR-K4 관리자가 아닌 직원을 관리자로 바꿀 때만 새 PIN과 로그인 끊김 안내를 보여 준다", async () => {
  const user = userEvent.setup();
  vi.mocked(updateStaff)
    .mockRejectedValueOnce(
      new HostError(422, "입력을 확인해 주세요", "INVALID_INPUT", "BR-K4", [
        { field: "pin", message: "관리자 PIN은 숫자 6자리 이상이어야 합니다" },
      ]),
    )
    .mockResolvedValue({
      ...SAMPLE_STAFF[1],
      role: "admin",
    });
  renderPage();

  expect(await screen.findByText("잠긴직원")).toBeInTheDocument();

  // 이미 관리자인 직원은 새 PIN 칸이 나오지 않고 pin 없이 저장된다
  await user.click(screen.getAllByRole("button", { name: "고치기" })[0]);
  const adminDialog = screen.getByRole("dialog", { name: "직원 고치기" });
  expect(
    within(adminDialog).queryByLabelText("새 PIN"),
  ).not.toBeInTheDocument();
  await user.click(within(adminDialog).getByRole("button", { name: "취소" }));

  // 일반 직원을 관리자로 고르면 새 PIN 칸과 안내가 나온다
  await user.click(screen.getAllByRole("button", { name: "고치기" })[1]);
  const editDialog = screen.getByRole("dialog", { name: "직원 고치기" });
  await user.click(within(editDialog).getByRole("radio", { name: "관리자" }));

  expect(
    within(editDialog).getByText(
      "관리자로 바꾸면 6자리 이상 새 PIN이 필요하고, 이 직원의 로그인은 모두 끊깁니다.",
    ),
  ).toBeInTheDocument();
  const pinInput = within(editDialog).getByLabelText("새 PIN");
  const pinConfirmInput = within(editDialog).getByLabelText("새 PIN 한 번 더");

  // 두 칸이 다르면 저장하지 않고 알린다
  await user.type(pinInput, "123456");
  await user.type(pinConfirmInput, "654321");
  await user.click(
    within(editDialog).getByRole("button", { name: "직원 저장" }),
  );
  expect(updateStaff).not.toHaveBeenCalled();
  expect(
    within(editDialog).getByText("위에 넣은 PIN과 다릅니다"),
  ).toBeInTheDocument();

  // 서버가 422(field: pin)를 돌려주면 새 PIN 칸에 오류를 보여 준다
  await user.clear(pinInput);
  await user.clear(pinConfirmInput);
  await user.type(pinInput, "1234");
  await user.type(pinConfirmInput, "1234");
  await user.click(
    within(editDialog).getByRole("button", { name: "직원 저장" }),
  );
  expect(
    await within(editDialog).findByText(
      "관리자 PIN은 숫자 6자리 이상이어야 합니다",
    ),
  ).toBeInTheDocument();

  // 역할을 되돌리면 칸이 사라지고 pin 없이 저장된다
  await user.click(within(editDialog).getByRole("radio", { name: "직원" }));
  expect(within(editDialog).queryByLabelText("새 PIN")).not.toBeInTheDocument();
  await user.click(
    within(editDialog).getByRole("button", { name: "직원 저장" }),
  );
  expect(updateStaff).toHaveBeenLastCalledWith(2, {
    name: "잠긴직원",
    role: "staff",
    validUntil: null,
    disabled: false,
  });

  // 다시 관리자로 바꾸고 6자리 이상 새 PIN으로 저장하면 pin을 함께 보낸다
  await user.click(screen.getAllByRole("button", { name: "고치기" })[1]);
  const promoteDialog = screen.getByRole("dialog", { name: "직원 고치기" });
  await user.click(
    within(promoteDialog).getByRole("radio", { name: "관리자" }),
  );
  await user.type(within(promoteDialog).getByLabelText("새 PIN"), "123456");
  await user.type(
    within(promoteDialog).getByLabelText("새 PIN 한 번 더"),
    "123456",
  );
  await user.click(
    within(promoteDialog).getByRole("button", { name: "직원 저장" }),
  );
  expect(updateStaff).toHaveBeenLastCalledWith(2, {
    name: "잠긴직원",
    role: "admin",
    validUntil: null,
    disabled: false,
    pin: "123456",
  });
  expect(await screen.findByRole("status")).toHaveTextContent(
    "직원 수정 잠긴직원 · 역할 직원 → 관리자 · PIN 변경",
  );
});
