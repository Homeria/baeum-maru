import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ContactResultCode } from "../../../api/generated/ContactResultCode";
import type { ResultMemberResponse } from "../../../api/generated/ResultMemberResponse";
import {
  NO_FORM_ERRORS,
  formErrorsFrom,
  type FormErrors,
} from "../../../api/formErrors";
import {
  confirmApplication,
  correctConfirmation,
  correctWithdrawal,
  getCourseResult,
  recordContact,
  withdraw,
} from "./api";
import type { ChangeChoice, ChangeRequest } from "./ChangeDialog";

/** 보낼 바뀜 하나. 알림에 이름을 쓰려고 회원을 함께 둔다. */
interface Change {
  member: ResultMemberResponse;
  choice: ChangeChoice;
}

/** 카드에서 바로 보내는 연락 결과 하나. */
interface DirectContact {
  member: ResultMemberResponse;
  result: ContactResultCode;
}

/** 창에서 고른 것을 호스트에 보낸다. */
function send(applicationId: number, choice: ChangeChoice): Promise<void> {
  switch (choice.kind) {
    case "withdraw":
      return withdraw(applicationId, choice.reason);
    case "contact":
      return recordContact(applicationId, choice.result);
    case "correct":
      return correctWithdrawal(applicationId, choice.reason);
    case "correctConfirmation":
      return correctConfirmation(applicationId, choice.reason);
  }
}

type DoneKey =
  | "withdraw"
  | "accepted"
  | "declined"
  | "unreachable"
  | "correct"
  | "correctConfirmation";

function doneKey(choice: ChangeChoice): DoneKey {
  return choice.kind === "contact" ? choice.result : choice.kind;
}

/** 저장한 뒤 알림. 이름 뒤에 붙인다. */
const DONE: Record<DoneKey, string> = {
  withdraw: " 님을 포기로 바꿨습니다.",
  accepted: " 님이 수락해 당첨으로 바꿨습니다.",
  declined: " 님이 거절해 포기로 바꿨습니다.",
  unreachable: " 님은 연락 안 됨으로 남겼습니다. 대기 그대로입니다.",
  correct: " 님의 포기를 바로잡았습니다.",
  correctConfirmation: " 님의 확정을 바로잡았습니다.",
};

/**
 * 마감한 강좌 하나의 선발 결과 조회와 포기·연락·확정·바로잡기 변이 흐름.
 */
export function useCourseResultActions(courseId: number) {
  const result = useQuery({
    queryKey: ["selection-result", courseId],
    queryFn: () => getCourseResult(courseId),
  });
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState<ChangeRequest | null>(null);
  const [errors, setErrors] = useState<FormErrors<"reason">>(NO_FORM_ERRORS);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const open = (request: ChangeRequest) => {
    setActionError(null);
    setErrors(NO_FORM_ERRORS);
    setAsking(request);
  };
  const close = () => {
    setErrors(NO_FORM_ERRORS);
    setAsking(null);
  };

  const invalidateAfterChange = () => {
    // 다른 직원이 먼저 바꿨을 수도 있어 실패해도 새로 받는다
    void queryClient.invalidateQueries({
      queryKey: ["selection-result", courseId],
    });
    void queryClient.invalidateQueries({ queryKey: ["course-statuses"] });
    void queryClient.invalidateQueries({ queryKey: ["closed-courses"] });
    // 신청 탭의 신청 상태와 인원, 추첨 탭의 결과가 바뀐다
    void queryClient.invalidateQueries({ queryKey: ["applications"] });
    void queryClient.invalidateQueries({ queryKey: ["applicationCounts"] });
    void queryClient.invalidateQueries({ queryKey: ["lottery", courseId] });
  };

  const change = useMutation({
    mutationFn: ({ member, choice }: Change) =>
      send(member.applicationId, choice),
    onSuccess: (_, { member, choice }) => {
      setActionError(null);
      setNotice(`${member.memberName}${DONE[doneKey(choice)]}`);
      close();
    },
    onError: (failure) => {
      setErrors(formErrorsFrom(failure, ["reason"] as const));
    },
    onSettled: invalidateAfterChange,
  });

  const confirm = useMutation({
    mutationFn: (member: ResultMemberResponse) =>
      confirmApplication(member.applicationId),
    onSuccess: (_, member) => {
      setActionError(null);
      setNotice(`${member.memberName} 님을 확정했습니다.`);
    },
    onError: (failure) => {
      setActionError(
        failure instanceof Error
          ? failure.message
          : "확정하지 못했습니다. 다시 해 주세요.",
      );
    },
    onSettled: invalidateAfterChange,
  });

  const directContact = useMutation({
    mutationFn: ({ member, result: contactResult }: DirectContact) =>
      recordContact(member.applicationId, contactResult),
    onSuccess: (_, { member, result: contactResult }) => {
      setActionError(null);
      setNotice(`${member.memberName}${DONE[contactResult]}`);
    },
    onError: (failure) => {
      setActionError(
        failure instanceof Error
          ? failure.message
          : "연락 결과를 기록하지 못했습니다. 다시 해 주세요.",
      );
    },
    onSettled: invalidateAfterChange,
  });

  const choose = (member: ResultMemberResponse, choice: ChangeChoice) => {
    setNotice(null);
    change.mutate({ member, choice });
  };

  const confirmMember = (member: ResultMemberResponse) => {
    setNotice(null);
    setActionError(null);
    confirm.mutate(member);
  };

  const recordDirectContact = (
    member: ResultMemberResponse,
    contactResult: ContactResultCode,
  ) => {
    setNotice(null);
    setActionError(null);
    directContact.mutate({ member, result: contactResult });
  };

  const busyAny =
    change.isPending || confirm.isPending || directContact.isPending;

  return {
    result,
    asking,
    errors,
    notice,
    actionError,
    open,
    close,
    choose,
    confirmMember,
    recordDirectContact,
    changing: change.isPending,
    confirming: confirm.isPending,
    confirmingId: confirm.isPending
      ? (confirm.variables?.applicationId ?? null)
      : null,
    contacting: directContact.isPending,
    contactingId: directContact.isPending
      ? (directContact.variables?.member.applicationId ?? null)
      : null,
    contactingResult: directContact.isPending
      ? (directContact.variables?.result ?? null)
      : null,
    busyAny,
  };
}
