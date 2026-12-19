import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { HostError } from "../../../api/client";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { TermResponse } from "../../../api/generated/TermResponse";
import type { ToastMessage } from "../../../lib/toastMessage";
import { createTermSetup, listCourses } from "./api";
import { TermSetupDialog } from "./TermSetupDialog";

vi.mock("./api", () => ({
  listCourses: vi.fn(),
  createTermSetup: vi.fn(),
}));

const TERM_RECENT: TermResponse = {
  id: 2,
  name: "2027년 1학기",
  startsOn: "2027-03-02",
  endsOn: "2027-06-30",
  confirmationRequired: true,
  timeOverlapRule: true,
  sameSubjectRule: true,
  maxApplications: null,
  courseCount: 0,
};

const TERM_OLD: TermResponse = {
  id: 1,
  name: "2026년 2학기",
  startsOn: "2026-09-01",
  endsOn: "2026-12-20",
  confirmationRequired: false,
  timeOverlapRule: true,
  sameSubjectRule: true,
  maxApplications: null,
  courseCount: 0,
};

const COURSE_A: CourseResponse = {
  id: 101,
  termId: 2,
  number: null,
  subjectId: 10,
  subjectName: "서예",
  level: "초급",
  section: "1반",
  takesApplications: true,
  capacity: 20,
  instructorId: null,
  instructorName: null,
  schedules: [
    {
      weekday: 1,
      start: "10:00",
      end: "11:00",
      room: { id: 20, building: "본관", name: "201호" },
    },
  ],
};

const COURSE_B: CourseResponse = {
  id: 102,
  termId: 2,
  number: null,
  subjectId: 11,
  subjectName: "요가",
  level: null,
  section: null,
  takesApplications: true,
  capacity: 15,
  instructorId: null,
  instructorName: null,
  schedules: [
    {
      weekday: 3,
      start: "14:00",
      end: "15:00",
      room: { id: 21, building: "별관", name: "강당" },
    },
  ],
};

const COURSE_OLD: CourseResponse = {
  id: 201,
  termId: 1,
  number: null,
  subjectId: 12,
  subjectName: "노래교실",
  level: null,
  section: null,
  takesApplications: true,
  capacity: 30,
  instructorId: null,
  instructorName: null,
  schedules: [
    {
      weekday: 5,
      start: "13:00",
      end: "14:30",
      room: null,
    },
  ],
};

function renderDialog(
  terms: readonly TermResponse[] = [TERM_RECENT, TERM_OLD],
  options: {
    showBuilding?: boolean;
    instructorLabels?: ReadonlyMap<number, string>;
    onCompleted?: (termId: number, notice: ToastMessage) => void;
    onCancel?: () => void;
  } = {},
) {
  const onCompleted = options.onCompleted ?? vi.fn();
  const onCancel = options.onCancel ?? vi.fn();
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <TermSetupDialog
        terms={terms}
        showBuilding={options.showBuilding ?? false}
        instructorLabels={options.instructorLabels}
        onCompleted={onCompleted}
        onCancel={onCancel}
      />
    </QueryClientProvider>,
  );
  return { onCompleted, onCancel };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listCourses).mockImplementation(async (termId) => {
    if (termId === TERM_RECENT.id) {
      return { items: [COURSE_A, COURSE_B] };
    }
    if (termId === TERM_OLD.id) {
      return { items: [COURSE_OLD] };
    }
    return { items: [] };
  });
  vi.mocked(createTermSetup).mockResolvedValue({ termId: 3, courseCount: 1 });
});

test("3단계를 거쳐 새 학기와 고른 지난 학기 강좌를 함께 저장한다", async () => {
  const user = userEvent.setup();
  const { onCompleted } = renderDialog([TERM_RECENT, TERM_OLD], {
    showBuilding: true,
  });

  const dialog = screen.getByRole("dialog", { name: "새 학기 준비" });
  const nameInput = within(dialog).getByLabelText("학기 이름");
  expect(nameInput).toHaveFocus();
  // 최근 학기의 확정 받기(켜짐)가 미리 채워진다
  expect(
    within(dialog).getByRole("checkbox", {
      name: "선발 마감 뒤 당첨자에게 확정 받기",
    }),
  ).toBeChecked();

  await user.type(nameInput, "2027년 2학기");
  await user.type(within(dialog).getByLabelText("시작일"), "20270901");
  await user.type(within(dialog).getByLabelText("종료일"), "20271220");
  await user.click(
    within(dialog).getByRole("button", { name: "다음: 강좌 가져오기 >" }),
  );

  // 2단계: 최근 학기 강좌가 모두 체크된 채 보인다
  const callig = await within(dialog).findByRole("checkbox", {
    name: "서예 초급 1반",
  });
  const yoga = within(dialog).getByRole("checkbox", { name: "요가" });
  expect(callig).toBeChecked();
  expect(yoga).toBeChecked();
  expect(
    within(dialog).getByText(
      "월 10:00~11:00 · 본관 201호 · 강사 - · 정원 20명",
    ),
  ).toBeInTheDocument();
  expect(within(dialog).getByText("2 / 2개 선택됨")).toBeInTheDocument();

  // 요가는 빼고 서예만 남긴다
  await user.click(yoga);
  expect(within(dialog).getByText("1 / 2개 선택됨")).toBeInTheDocument();
  await user.click(
    within(dialog).getByRole("button", { name: "다음: 확인하기 >" }),
  );

  // 3단계 확인 요약
  expect(
    within(dialog).getByText("학기 1개, 강좌 1개를 만듭니다."),
  ).toBeInTheDocument();
  expect(within(dialog).getByText("2027년 1학기에서 1개")).toBeInTheDocument();

  await user.click(
    within(dialog).getByRole("button", { name: "새 학기 만들기" }),
  );

  expect(createTermSetup).toHaveBeenCalledWith({
    name: "2027년 2학기",
    startsOn: "2027-09-01",
    endsOn: "2027-12-20",
    confirmationRequired: true,
    timeOverlapRule: true,
    sameSubjectRule: true,
    maxApplications: null,
    fromTermId: TERM_RECENT.id,
    courseIds: [COURSE_A.id],
  });
  expect(onCompleted).toHaveBeenCalledWith(3, {
    title: "새 학기 준비",
    detail: "2027년 2학기 · 강좌 1개 가져옴",
  });
});

test("가져올 학기를 바꾸거나 가져오지 않기를 고를 수 있다", async () => {
  const user = userEvent.setup();
  vi.mocked(createTermSetup).mockResolvedValue({ termId: 3, courseCount: 0 });
  renderDialog([TERM_RECENT, TERM_OLD]);

  const dialog = screen.getByRole("dialog", { name: "새 학기 준비" });
  await user.type(within(dialog).getByLabelText("학기 이름"), "2027년 2학기");
  await user.type(within(dialog).getByLabelText("시작일"), "20270901");
  await user.type(within(dialog).getByLabelText("종료일"), "20271220");
  await user.click(
    within(dialog).getByRole("button", { name: "다음: 강좌 가져오기 >" }),
  );

  // 다른 학기로 바꾸면 그 학기 강좌가 모두 체크된 채 열린다
  const termSelect = await within(dialog).findByLabelText("가져올 학기");
  await user.selectOptions(termSelect, String(TERM_OLD.id));
  const song = await within(dialog).findByRole("checkbox", {
    name: "노래교실",
  });
  expect(song).toBeChecked();

  // 모두 해제 뒤 다시 모두 선택
  await user.click(within(dialog).getByRole("button", { name: "모두 해제" }));
  expect(song).not.toBeChecked();
  expect(within(dialog).getByText("0 / 1개 선택됨")).toBeInTheDocument();
  await user.click(within(dialog).getByRole("button", { name: "모두 선택" }));
  expect(song).toBeChecked();

  // 가져오지 않기를 고르면 빈 학기로 넘어간다
  await user.selectOptions(termSelect, "");
  await user.click(
    within(dialog).getByRole("button", { name: "다음: 확인하기 >" }),
  );
  expect(within(dialog).getByText("학기 1개를 만듭니다.")).toBeInTheDocument();
  await user.click(
    within(dialog).getByRole("button", { name: "새 학기 만들기" }),
  );

  expect(createTermSetup).toHaveBeenCalledWith({
    name: "2027년 2학기",
    startsOn: "2027-09-01",
    endsOn: "2027-12-20",
    confirmationRequired: true,
    timeOverlapRule: true,
    sameSubjectRule: true,
    maxApplications: null,
    fromTermId: null,
    courseIds: [],
  });
});

test("지난 학기가 없으면 강좌 가져오기 단계를 건너뛴다", async () => {
  const user = userEvent.setup();
  vi.mocked(createTermSetup).mockResolvedValue({ termId: 1, courseCount: 0 });
  const { onCompleted } = renderDialog([]);

  const dialog = screen.getByRole("dialog", { name: "새 학기 준비" });
  expect(within(dialog).queryByText(/강좌 가져오기/)).not.toBeInTheDocument();
  expect(
    within(dialog).getByRole("checkbox", {
      name: "선발 마감 뒤 당첨자에게 확정 받기",
    }),
  ).not.toBeChecked();

  await user.type(within(dialog).getByLabelText("학기 이름"), "2027년 1학기");
  await user.type(within(dialog).getByLabelText("시작일"), "20270302");
  await user.type(within(dialog).getByLabelText("종료일"), "20270630");
  await user.click(
    within(dialog).getByRole("button", { name: "다음: 확인하기 >" }),
  );

  expect(
    within(dialog).getByRole("heading", { name: "2단계. 확인 및 만들기" }),
  ).toBeInTheDocument();
  await user.click(
    within(dialog).getByRole("button", { name: "새 학기 만들기" }),
  );

  expect(createTermSetup).toHaveBeenCalledWith({
    name: "2027년 1학기",
    startsOn: "2027-03-02",
    endsOn: "2027-06-30",
    confirmationRequired: false,
    timeOverlapRule: true,
    sameSubjectRule: true,
    maxApplications: null,
    fromTermId: null,
    courseIds: [],
  });
  expect(onCompleted).toHaveBeenCalledWith(1, {
    title: "학기 등록",
    detail: "2027년 1학기 · 2027-03-02 ~ 2027-06-30",
  });
});

test("1단계 선검증으로 빈 칸·기간 순서·이름 겹침을 바로 잡는다", async () => {
  const user = userEvent.setup();
  renderDialog([TERM_RECENT]);

  const dialog = screen.getByRole("dialog", { name: "새 학기 준비" });
  await user.type(within(dialog).getByLabelText("학기 이름"), "2027년 1학기");
  await user.type(within(dialog).getByLabelText("시작일"), "20270910");
  await user.type(within(dialog).getByLabelText("종료일"), "20270901");
  await user.click(
    within(dialog).getByRole("button", { name: "다음: 강좌 가져오기 >" }),
  );

  expect(
    within(dialog).getByText("같은 이름의 학기가 있습니다"),
  ).toBeInTheDocument();
  expect(
    within(dialog).getByText("종료일은 시작일보다 앞설 수 없습니다"),
  ).toBeInTheDocument();
  expect(within(dialog).getByLabelText("학기 이름")).toHaveFocus();
});

test("저장 시 서버에서 이름 겹침(409)이나 강좌 오류(422)가 오면 해당 단계로 돌아간다", async () => {
  const user = userEvent.setup();
  vi.mocked(createTermSetup)
    .mockRejectedValueOnce(
      new HostError(
        409,
        "같은 이름의 학기가 있습니다",
        "DUPLICATE_TERM_NAME",
        "BR-T1",
      ),
    )
    .mockRejectedValueOnce(
      new HostError(422, "입력값을 확인해 주세요", "INVALID_INPUT", null, [
        { field: "courseIds", message: "고른 학기의 강좌가 아닙니다" },
      ]),
    );

  renderDialog([TERM_RECENT]);
  const dialog = screen.getByRole("dialog", { name: "새 학기 준비" });

  await user.type(within(dialog).getByLabelText("학기 이름"), "2027년 2학기");
  await user.type(within(dialog).getByLabelText("시작일"), "20270901");
  await user.type(within(dialog).getByLabelText("종료일"), "20271220");
  await user.click(
    within(dialog).getByRole("button", { name: "다음: 강좌 가져오기 >" }),
  );
  await within(dialog).findByRole("checkbox", { name: "서예 초급 1반" });
  await user.click(
    within(dialog).getByRole("button", { name: "다음: 확인하기 >" }),
  );

  // 첫 실패: 409 → 1단계로 돌아가 이름 칸에 오류와 초점을 둔다
  await user.click(
    within(dialog).getByRole("button", { name: "새 학기 만들기" }),
  );
  expect(
    await within(dialog).findByRole("heading", {
      name: "1단계. 학기 정보",
    }),
  ).toBeInTheDocument();
  expect(
    within(dialog).getByText("같은 이름의 학기가 있습니다"),
  ).toBeInTheDocument();
  expect(within(dialog).getByLabelText("학기 이름")).toHaveFocus();

  // 이름을 고쳐 다시 저장 → 둘째 실패: courseIds 422 → 2단계로 돌아간다
  await user.clear(within(dialog).getByLabelText("학기 이름"));
  await user.type(within(dialog).getByLabelText("학기 이름"), "2027년 3학기");
  await user.click(
    within(dialog).getByRole("button", { name: "다음: 강좌 가져오기 >" }),
  );
  await within(dialog).findByRole("checkbox", { name: "서예 초급 1반" });
  await user.click(
    within(dialog).getByRole("button", { name: "다음: 확인하기 >" }),
  );
  await user.click(
    within(dialog).getByRole("button", { name: "새 학기 만들기" }),
  );

  expect(
    await within(dialog).findByRole("heading", {
      name: "2단계. 지난 학기 강좌 가져오기",
    }),
  ).toBeInTheDocument();
  expect(
    within(dialog).getByText("고른 학기의 강좌가 아닙니다"),
  ).toBeInTheDocument();
});

test("최근 학기의 신청 규칙을 미리 채우고 1단계에서 최대 신청 개수 범위를 확인한다", async () => {
  const user = userEvent.setup();
  const recentWithRules: TermResponse = {
    ...TERM_RECENT,
    timeOverlapRule: false,
    sameSubjectRule: true,
    maxApplications: 3,
  };
  renderDialog([recentWithRules]);

  const dialog = screen.getByRole("dialog", { name: "새 학기 준비" });
  expect(
    within(dialog).getByRole("checkbox", {
      name: "수업 시간이 겹치는 강좌는 함께 신청하지 못하게 막기",
    }),
  ).not.toBeChecked();
  expect(
    within(dialog).getByRole("checkbox", {
      name: "같은 과목 중복 신청 막기",
    }),
  ).toBeChecked();
  const maxInput = within(dialog).getByLabelText("회원당 최대 신청 수");
  expect(maxInput).toHaveValue(3);

  await user.type(within(dialog).getByLabelText("학기 이름"), "2027년 2학기");
  await user.type(within(dialog).getByLabelText("시작일"), "20270901");
  await user.type(within(dialog).getByLabelText("종료일"), "20271220");

  // 범위를 넘는 숫자를 넣으면 1단계에서 막고 해당 칸으로 초점을 옮긴다
  await user.clear(maxInput);
  await user.type(maxInput, "51");
  await user.click(
    within(dialog).getByRole("button", { name: "다음: 강좌 가져오기 >" }),
  );
  expect(
    within(dialog).getByText("최대 신청 개수는 1~50 사이로 입력해 주세요"),
  ).toBeInTheDocument();
  expect(maxInput).toHaveFocus();

  // 올바른 값(4)으로 고치고 같은 과목 중복 금지를 끄고 저장한다
  await user.clear(maxInput);
  await user.type(maxInput, "4");
  await user.click(
    within(dialog).getByRole("checkbox", { name: "같은 과목 중복 신청 막기" }),
  );
  await user.click(
    within(dialog).getByRole("button", { name: "다음: 강좌 가져오기 >" }),
  );
  await within(dialog).findByRole("checkbox", { name: "서예 초급 1반" });
  await user.click(
    within(dialog).getByRole("button", { name: "다음: 확인하기 >" }),
  );

  expect(
    within(dialog).getByText("시간 겹침 허용 · 같은 과목 중복 허용 · 최대 4개"),
  ).toBeInTheDocument();

  await user.click(
    within(dialog).getByRole("button", { name: "새 학기 만들기" }),
  );

  expect(createTermSetup).toHaveBeenCalledWith({
    name: "2027년 2학기",
    startsOn: "2027-09-01",
    endsOn: "2027-12-20",
    confirmationRequired: true,
    timeOverlapRule: false,
    sameSubjectRule: false,
    maxApplications: 4,
    fromTermId: recentWithRules.id,
    courseIds: [COURSE_A.id, COURSE_B.id],
  });
});

test("2단계 강좌 가져오기 목록에서 강사 이름(동명이인은 휴대전화 뒷자리 구분)을 함께 보여 준다", async () => {
  const user = userEvent.setup();
  vi.mocked(listCourses).mockResolvedValue({
    items: [
      {
        ...COURSE_A,
        instructorId: 30,
        instructorName: "김강사",
      },
      {
        ...COURSE_B,
        instructorId: 31,
        instructorName: "김강사",
      },
    ],
  });

  renderDialog([TERM_RECENT], {
    showBuilding: true,
    instructorLabels: new Map([
      [30, "김강사(9001)"],
      [31, "김강사(9002)"],
    ]),
  });
  const dialog = screen.getByRole("dialog", { name: "새 학기 준비" });
  await user.type(within(dialog).getByLabelText("학기 이름"), "2027년 2학기");
  await user.type(within(dialog).getByLabelText("시작일"), "20270901");
  await user.type(within(dialog).getByLabelText("종료일"), "20271220");
  await user.click(
    within(dialog).getByRole("button", { name: "다음: 강좌 가져오기 >" }),
  );

  expect(
    await within(dialog).findByText(
      "월 10:00~11:00 · 본관 201호 · 김강사(9001) · 정원 20명",
    ),
  ).toBeInTheDocument();
  expect(
    within(dialog).getByText(
      "수 14:00~15:00 · 별관 강당 · 김강사(9002) · 정원 15명",
    ),
  ).toBeInTheDocument();
});
