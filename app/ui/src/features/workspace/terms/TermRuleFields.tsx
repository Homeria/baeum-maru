import type { Ref } from "react";
import { Checkbox } from "../../../components/ui/Checkbox";
import { TextField } from "../../../components/ui/TextField";
import {
  MAX_APPLICATIONS_MAX,
  MAX_APPLICATIONS_MIN,
  type TermSettings,
} from "./termFormData";
import styles from "./TermForm.module.css";

/** {@link TermRuleFields}의 속성. */
export interface TermRuleFieldsProps {
  values: Pick<
    TermSettings,
    "timeOverlapRule" | "sameSubjectRule" | "maxApplications"
  >;
  maxApplicationsError?: string;
  /** 체크박스 조작 잠금 여부. 숫자 칸은 오류 시 초점 이동이 되도록 열어 둔다. */
  disabled?: boolean;
  maxApplicationsRef?: Ref<HTMLInputElement>;
  onChangeTimeOverlap: (checked: boolean) => void;
  onChangeSameSubject: (checked: boolean) => void;
  onChangeMaxApplications: (value: string) => void;
}

/** 학기별 신청 규칙 세 가지(BR-A1~A3)를 묶어 입력하는 공통 묶음. */
export function TermRuleFields({
  values,
  maxApplicationsError,
  disabled = false,
  maxApplicationsRef,
  onChangeTimeOverlap,
  onChangeSameSubject,
  onChangeMaxApplications,
}: TermRuleFieldsProps) {
  return (
    <fieldset className={styles.ruleGroup}>
      <legend className={styles.ruleLegend}>신청 규칙</legend>

      <Checkbox
        label="시간 겹침 금지"
        description="수업 시간이 겹치는 강좌를 함께 신청하지 못하게 합니다."
        checked={values.timeOverlapRule}
        disabled={disabled}
        onChange={(event) => onChangeTimeOverlap(event.target.checked)}
      />

      <Checkbox
        label="같은 과목 중복 금지"
        description="같은 과목은 수준이나 반이 달라도 하나만 신청하게 합니다."
        checked={values.sameSubjectRule}
        disabled={disabled}
        onChange={(event) => onChangeSameSubject(event.target.checked)}
      />

      <TextField
        ref={maxApplicationsRef}
        label="최대 신청 개수"
        type="number"
        inputMode="numeric"
        min={MAX_APPLICATIONS_MIN}
        max={MAX_APPLICATIONS_MAX}
        placeholder="제한 없음"
        hint={`한 회원이 이 학기에 신청할 수 있는 강좌 수(${MAX_APPLICATIONS_MIN}~${MAX_APPLICATIONS_MAX}). 비워 두면 제한 없음입니다.`}
        value={values.maxApplications}
        onChange={(event) => onChangeMaxApplications(event.target.value)}
        error={maxApplicationsError}
      />
    </fieldset>
  );
}
