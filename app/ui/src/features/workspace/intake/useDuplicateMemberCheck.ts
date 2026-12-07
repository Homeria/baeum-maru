import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { searchMembers, type MemberFormValues } from "../members";
import {
  findDuplicateMember,
  phoneDigitsOnly,
  type DuplicateMemberMatch,
} from "./intakeData";

const DEBOUNCE_MS = 250;

/** 실시간 기존 회원 중복 확인 상태. */
export type DuplicateCheckState =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "clear" }
  | { status: "duplicate"; match: DuplicateMemberMatch };

/**
 * 신규 접수 입력 중 이름·연락처 또는 회원번호로 기존 회원 중복 여부를 미리 확인한다.
 */
export function useDuplicateMemberCheck(
  values: Pick<MemberFormValues, "memberNo" | "name" | "phoneNumber">,
  enabled: boolean,
): DuplicateCheckState {
  const trimmedName = values.name.trim();
  const phoneDigits = phoneDigitsOnly(values.phoneNumber);
  const trimmedMemberNo = values.memberNo.trim();
  const ready = enabled && trimmedName.length >= 2 && phoneDigits.length >= 8;
  const searchKey = ready
    ? `${trimmedMemberNo}|${trimmedName}|${phoneDigits}`
    : "";

  const [debouncedKey, setDebouncedKey] = useState("");
  useEffect(() => {
    if (!searchKey) {
      return;
    }
    const timer = window.setTimeout(
      () => setDebouncedKey(searchKey),
      DEBOUNCE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [searchKey]);

  const activeKey = searchKey === "" ? "" : debouncedKey;
  const isWaitingDebounce = ready && activeKey !== searchKey;

  const query = useQuery({
    queryKey: ["members", "duplicate-check", activeKey],
    queryFn: async () => {
      const [memberNoPart, , phonePart] = activeKey.split("|");
      const phoneResult = await searchMembers({
        query: phonePart,
        page: 1,
        pageSize: 20,
      });
      if (!memberNoPart) {
        return phoneResult.items;
      }
      const noResult = await searchMembers({
        query: memberNoPart,
        page: 1,
        pageSize: 10,
      });
      const merged = new Map(phoneResult.items.map((item) => [item.id, item]));
      for (const item of noResult.items) {
        merged.set(item.id, item);
      }
      return [...merged.values()];
    },
    enabled: ready && activeKey !== "",
    staleTime: 10_000,
  });

  if (!ready) {
    return { status: "idle" };
  }
  if (isWaitingDebounce || query.isPending) {
    return { status: "checking" };
  }
  if (query.isError || !query.data) {
    return { status: "idle" };
  }

  const match = findDuplicateMember(query.data, values);
  if (match) {
    return { status: "duplicate", match };
  }
  return { status: "clear" };
}
