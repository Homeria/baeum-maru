import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { HostError } from "../../../api/client";
import type { AdditionalOutcomeResponse } from "../../../api/generated/AdditionalOutcomeResponse";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { RuleViolationResponse } from "../../../api/generated/RuleViolationResponse";
import { useToast } from "../../../components/overlay/useToast";
import type { ChosenPriorities } from "../applications";
import {
  createMember,
  firstErrorField,
  memberAddedToast,
  toMemberRequest,
  type MemberField,
  type MemberFormErrors,
  type MemberFormValues,
} from "../members";
import { submitIntake } from "./api";
import {
  intakeFormErrorsFrom,
  splitIntakeSubmittedNotices,
  toIntakeRequest,
} from "./intakeData";

const INTAKE_SUBMIT_ERROR_KEY = "intake:submit";

interface UseIntakeSubmitParams {
  termId: number | null;
  priorities: ChosenPriorities;
  canAssign: boolean;
  courses: readonly CourseResponse[];
  onResetForm: () => void;
  onErrors: (errors: MemberFormErrors) => void;
  onFocusField: (field: MemberField) => void;
}

export interface IntakeSubmitInput {
  member: MemberFormValues;
  courseIds: readonly number[];
  overrideReason: string | null;
  previews: ReadonlyMap<number, AdditionalOutcomeResponse>;
}

/**
 * 신규 접수 저장(강좌 1개 이상)과 회원만 추가(강좌 0개) 및 규칙 위반 예외 처리 흐름.
 *
 * 규칙에 걸리면 예외 사유 대화상자를 열고, 입력 오류가 나면 첫 오류 칸으로 커서를 옮긴다.
 */
export function useIntakeSubmit({
  termId,
  priorities,
  canAssign,
  courses,
  onResetForm,
  onErrors,
  onFocusField,
}: UseIntakeSubmitParams) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [violations, setViolations] = useState<
    readonly RuleViolationResponse[] | null
  >(null);
  const [reasonError, setReasonError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async ({
      member,
      courseIds,
      overrideReason,
      previews,
    }: IntakeSubmitInput) => {
      if (courseIds.length === 0) {
        await createMember(toMemberRequest(member));
        return { kind: "memberOnly" as const };
      }
      const response = await submitIntake(
        termId ?? 0,
        toIntakeRequest({
          member,
          courseIds,
          priorities,
          overrideReason,
          canAssign,
          additional: previews,
        }),
      );
      return { kind: "intake" as const, response };
    },
    onMutate: () => {
      toast.dismissByKey(INTAKE_SUBMIT_ERROR_KEY);
    },
    onSuccess: (result, { member, previews }) => {
      setViolations(null);
      setReasonError(null);
      onResetForm();
      if (result.kind === "memberOnly") {
        toast.ok(memberAddedToast(member));
      } else {
        const notices = splitIntakeSubmittedNotices(
          member.name,
          member.memberNo,
          result.response.items,
          previews,
          courses,
        );
        if (notices.auto !== null) {
          toast.ok(notices.auto);
        }
        for (const manualNotice of notices.manual) {
          toast.manual(manualNotice, { tone: "info" });
        }
      }
      onFocusField("memberNo");
      void queryClient.invalidateQueries({ queryKey: ["members"] });
      if (result.kind === "intake") {
        void queryClient.invalidateQueries({
          queryKey: ["course-statuses", termId],
        });
      }
    },
    onError: (failure) => {
      if (failure instanceof HostError && failure.code === "RULES_BROKEN") {
        setViolations(failure.violations);
        setReasonError(null);
        onErrors({ fields: {}, form: null });
        return;
      }
      if (violations !== null && failure instanceof HostError) {
        const overrideField = failure.fields.find(
          (entry) => entry.field === "overrideReason",
        );
        if (overrideField) {
          setReasonError(overrideField.message);
          return;
        }
      }
      setViolations(null);
      setReasonError(null);
      const next = intakeFormErrorsFrom(failure);
      onErrors({ fields: next.fields, form: null });
      if (next.form !== null) {
        toast.error(
          { title: "신규 접수 실패", detail: next.form },
          { dedupeKey: INTAKE_SUBMIT_ERROR_KEY },
        );
      }
      const field = firstErrorField(next.fields);
      if (field) {
        onFocusField(field);
      }
    },
  });

  const clearViolations = () => {
    setViolations(null);
    setReasonError(null);
  };

  return {
    mutate: mutation.mutate,
    isPending: mutation.isPending,
    violations,
    reasonError,
    clearViolations,
  };
}
