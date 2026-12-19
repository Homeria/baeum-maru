import { describe, expect, test } from "vitest";
import { HostError } from "../../../api/client";
import type { StaffResponse } from "../../../api/generated/StaffResponse";
import {
  EMPTY_STAFF_FORM,
  staffCreatedToast,
  staffFormErrorsFrom,
  staffFormValuesFrom,
  staffPinResetToast,
  staffStatusLabel,
  staffStatusToggledToast,
  staffUpdatedToast,
  toCreateStaffRequest,
  toUpdateStaffRequest,
} from "./staffFormData";

const STAFF: StaffResponse = {
  id: 7,
  name: "임시1",
  role: "temp_staff",
  validUntil: "2027-02-28",
  disabled: false,
  locked: false,
  lastLoginAt: null,
};

describe("요청 본문", () => {
  test("새 직원: 비운 유효기간은 null, PIN 확인은 보내지 않는다", () => {
    const values = {
      ...EMPTY_STAFF_FORM,
      name: "직원1",
      pin: "1234",
      pinConfirm: "1234",
    };

    expect(toCreateStaffRequest(values)).toEqual({
      name: "직원1",
      role: "staff",
      validUntil: null,
      pin: "1234",
    });
  });

  test("고치기: 받은 직원으로 칸을 채우고 역할이 그대로면 pin을 보내지 않는다", () => {
    const values = staffFormValuesFrom(STAFF);
    const request = toUpdateStaffRequest(values, STAFF.role);

    expect(values.pin).toBe("");
    expect(request).toEqual({
      name: "임시1",
      role: "temp_staff",
      validUntil: "2027-02-28",
      disabled: false,
    });
    expect("pin" in request).toBe(false);
  });

  test("BR-K4 고치기: 관리자가 아닌 직원을 관리자로 바꿀 때만 pin을 보낸다", () => {
    const values = {
      ...staffFormValuesFrom(STAFF),
      role: "admin" as const,
      pin: "123456",
      pinConfirm: "123456",
    };

    expect(toUpdateStaffRequest(values, STAFF.role)).toEqual({
      name: "임시1",
      role: "admin",
      validUntil: "2027-02-28",
      disabled: false,
      pin: "123456",
    });

    const alreadyAdmin = toUpdateStaffRequest(values, "admin");
    expect("pin" in alreadyAdmin).toBe(false);

    const reverted = toUpdateStaffRequest(
      { ...values, role: "staff" },
      STAFF.role,
    );
    expect("pin" in reverted).toBe(false);
  });
});

describe("staffFormErrorsFrom", () => {
  test("이름이 겹치면 이름 칸에", () => {
    const error = new HostError(
      409,
      "같은 이름의 직원이 있습니다",
      "DUPLICATE_STAFF_NAME",
      "BR-K2",
    );

    expect(staffFormErrorsFrom(error).fields).toEqual({
      name: "같은 이름의 직원이 있습니다",
    });
  });

  test("PIN 형식 오류는 pin 칸에 붙인다", () => {
    const error = new HostError(
      422,
      "입력을 확인해 주세요",
      "INVALID_INPUT",
      "BR-K4",
      [{ field: "pin", message: "관리자 PIN은 숫자 6자리 이상이어야 합니다" }],
    );

    expect(staffFormErrorsFrom(error).fields).toEqual({
      pin: "관리자 PIN은 숫자 6자리 이상이어야 합니다",
    });
  });

  test("마지막 관리자는 전체 문구로", () => {
    const error = new HostError(
      409,
      "사용 중인 관리자가 한 명뿐이라",
      "LAST_ADMIN",
      "BR-K9",
    );

    expect(staffFormErrorsFrom(error).form).toBe(
      "사용 중인 관리자가 한 명뿐이라",
    );
  });
});

describe("staffStatusLabel", () => {
  test("사용 중지, 기간 끝남, 잠김, 사용 중 순서로 본다", () => {
    const today = "2027-03-01";

    expect(staffStatusLabel({ ...STAFF, disabled: true }, today)).toBe(
      "사용 중지",
    );
    expect(staffStatusLabel(STAFF, today)).toBe("기간 끝남");
    expect(staffStatusLabel({ ...STAFF, locked: true }, "2027-02-28")).toBe(
      "잠김",
    );
    expect(staffStatusLabel(STAFF, "2027-02-28")).toBe("사용 중");
  });
});

describe("직원 토스트 문구", () => {
  test("등록·수정(PIN 값 미노출)·PIN 초기화·사용 중지/다시 사용 문구를 만든다", () => {
    expect(staffCreatedToast({ name: "김직원", role: "staff" })).toEqual({
      title: "직원 등록",
      detail: "김직원(직원)",
    });

    const before = {
      ...EMPTY_STAFF_FORM,
      name: "김직원",
      role: "staff" as const,
      validUntil: "",
    };
    expect(
      staffUpdatedToast(before, {
        ...before,
        role: "admin",
        pin: "123456",
        pinConfirm: "123456",
      }),
    ).toEqual({
      title: "직원 수정",
      detail: "김직원 · 역할 직원 → 관리자 · PIN 변경",
    });
    expect(
      staffUpdatedToast(
        { ...before, validUntil: "2027-02-28" },
        { ...before, validUntil: "2027-06-30" },
      ),
    ).toEqual({
      title: "직원 수정",
      detail: "김직원 · 유효기간 2027-02-28 → 2027-06-30",
    });

    expect(staffPinResetToast({ name: "김직원", locked: true })).toEqual({
      title: "PIN 초기화",
      detail: "김직원 · 잠금 풀림",
    });
    expect(staffPinResetToast({ name: "김직원", locked: false })).toEqual({
      title: "PIN 초기화",
      detail: "김직원",
    });
    expect(staffStatusToggledToast({ name: "김직원", disabled: true })).toEqual(
      {
        title: "직원 사용 중지",
        detail: "김직원",
      },
    );
    expect(
      staffStatusToggledToast({ name: "김직원", disabled: false }),
    ).toEqual({
      title: "직원 다시 사용",
      detail: "김직원",
    });
  });
});
