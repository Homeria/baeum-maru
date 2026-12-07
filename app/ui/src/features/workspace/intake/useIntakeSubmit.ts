import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { HostError } from "../../../api/client";
import type { AdditionalOutcomeResponse } from "../../../api/generated/AdditionalOutcomeResponse";
import type { CourseResponse } from "../../../api/generated/CourseResponse";
import type { RuleViolationResponse } from "../../../api/generated/RuleViolationResponse";
import type { ChosenPriorities } from "../applications";
import {
  firstErrorField,
  type MemberField,
  type MemberFormErrors,
  type MemberFormValues,
} from "../members";
import { submitIntake } from "./api";
import {
  intakeFormErrorsFrom,
  intakeSubmittedNotice,
  toIntakeRequest,
} from "./intakeData";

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
 * 신규 접수 저장과 규칙 위반 예외 처리 흐름.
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
  const queryClient = useQueryClient();
  const [violations, setViolations] = useState<
    readonly RuleViolationResponse[] | null
  >(null);
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [notice, setNotice] = useState<readonly string[] | null>(null);

  const mutation = useMutation({
    mutationFn: ({
      member,
      courseIds,
      overrideReason,
      previews,
    }: IntakeSubmitInput) =>
      submitIntake(
        termId ?? 0,
        toIntakeRequest({
          member,
          courseIds,
          priorities,
          overrideReason,
          canAssign,
          additional: previews,
        }),
      ),
    onSuccess: (response, { member, previews }) => {
      setViolations(null);
      setReasonError(null);
      onResetForm();
      setNotice(
        intakeSubmittedNotice(
          member.name,
          member.memberNo,
          response.items,
          previews,
          courses,
        ),
      );
      onFocusField("memberNo");
      void queryClient.invalidateQueries({ queryKey: ["members"] });
      void queryClient.invalidateQueries({
        queryKey: ["course-statuses", termId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["applicationCounts", termId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["closed-courses", termId],
      });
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
      onErrors(next);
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

  const clearNotice = () => setNotice(null);

  return {
    mutate: mutation.mutate,
    isPending: mutation.isPending,
    violations,
    reasonError,
    notice,
    clearViolations,
    clearNotice,
  };
}
