import { useId, type Ref } from "react";
import { Checkbox } from "../../../components/ui/Checkbox";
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
  const maxId = useId();
  const hintId = `${maxId}-hint`;
  const errorId = maxApplicationsError ? `${maxId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ");

  return (
    <fieldset className={styles.sectionBox}>
      <legend className={styles.sectionLegend}>신청 규칙</legend>

      <div className={styles.ruleTopRow}>
        <div className={styles.maxField}>
          <label htmlFor={maxId} className={styles.fieldLabel}>
            회원당 최대 신청 수
          </label>
          <div
            className={[
              styles.suffixInput,
              maxApplicationsError ? styles.suffixInputError : "",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <input
              ref={maxApplicationsRef}
              id={maxId}
              type="number"
              inputMode="numeric"
              min={MAX_APPLICATIONS_MIN}
              max={MAX_APPLICATIONS_MAX}
              placeholder="제한 없음"
              aria-invalid={maxApplicationsError ? true : undefined}
              aria-describedby={describedBy}
              className={styles.maxInput}
              value={values.maxApplications}
              onChange={(event) => onChangeMaxApplications(event.target.value)}
            />
            <span className={styles.suffix} aria-hidden="true">
              개 강좌
            </span>
          </div>
          <p id={hintId} className={styles.fieldHint}>
            {`${MAX_APPLICATIONS_MIN}~${MAX_APPLICATIONS_MAX}, 비우면 제한 없음`}
          </p>
          {maxApplicationsError && (
            <p id={errorId} className={styles.fieldError} role="alert">
              {maxApplicationsError}
            </p>
          )}
        </div>

        <div className={styles.ruleRightCheck}>
          <Checkbox
            label="같은 과목 중복 신청 막기"
            checked={values.sameSubjectRule}
            disabled={disabled}
            onChange={(event) => onChangeSameSubject(event.target.checked)}
          />
        </div>
      </div>

      <Checkbox
        label="수업 시간이 겹치는 강좌는 함께 신청하지 못하게 막기"
        checked={values.timeOverlapRule}
        disabled={disabled}
        onChange={(event) => onChangeTimeOverlap(event.target.checked)}
      />
    </fieldset>
  );
}
