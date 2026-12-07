import { useId } from "react";
import type { Gender } from "../../../api/generated/Gender";
import { DateField } from "../../../components/ui/DateField";
import { TextField } from "../../../components/ui/TextField";
import type { MemberField, MemberFormValues } from "./memberFormData";
import styles from "./MemberForm.module.css";

const GENDER_OPTIONS: readonly { value: Gender | ""; label: string }[] = [
  { value: "", label: "선택 안 함" },
  { value: "female", label: "여성" },
  { value: "male", label: "남성" },
];

/** {@link MemberFields}의 속성. */
export interface MemberFieldsProps {
  values: MemberFormValues;
  /** 칸별 오류 문구. */
  fieldErrors: Partial<Record<MemberField, string>>;
  /** 입력 값이 바뀔 때 호출된다. */
  onChange: (field: MemberField, value: string) => void;
  /** 오류가 난 첫 칸 등에 커서를 옮길 수 있게 입력 칸 참조를 받는다. */
  onInputRef?: (field: MemberField, element: HTMLInputElement | null) => void;
  /** 저장 중 등으로 입력을 막을지. */
  disabled?: boolean;
  /** 입력 칸 배치. 모달은 2열(`"two-column"`), 좁은 세로 카드는 1열(`"stack"`). */
  layout?: "two-column" | "stack";
}

/**
 * 회원 추가·고치기 대화상자와 신규 접수 탭이 함께 쓰는 회원 입력 칸 묶음.
 *
 * 필수 세 칸(회원번호·이름·연락처)과 선택 두 칸(생년월일·성별)을 같은 순서와
 * 오류 표시 방식으로 보여 준다.
 */
export function MemberFields({
  values,
  fieldErrors,
  onChange,
  onInputRef,
  disabled = false,
  layout = "two-column",
}: MemberFieldsProps) {
  const genderName = useId();
  const genderLabelId = useId();
  const rowClass = layout === "stack" ? styles.stackCol : styles.twoCol;

  return (
    <>
      <div className={rowClass}>
        <TextField
          ref={(element) => onInputRef?.("memberNo", element)}
          label="회원번호"
          required
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          disabled={disabled}
          value={values.memberNo}
          onChange={(event) => onChange("memberNo", event.target.value)}
          error={fieldErrors.memberNo}
        />

        <TextField
          ref={(element) => onInputRef?.("name", element)}
          label="이름"
          required
          autoComplete="off"
          disabled={disabled}
          value={values.name}
          onChange={(event) => onChange("name", event.target.value)}
          error={fieldErrors.name}
        />
      </div>

      <div className={rowClass}>
        <TextField
          ref={(element) => onInputRef?.("phoneNumber", element)}
          label="연락처"
          required
          inputMode="tel"
          autoComplete="off"
          disabled={disabled}
          value={values.phoneNumber}
          onChange={(event) => onChange("phoneNumber", event.target.value)}
          error={fieldErrors.phoneNumber}
        />

        <DateField
          ref={(element) => onInputRef?.("birthDate", element)}
          label="생년월일"
          hint=""
          placeholder="예: 1955-03-15"
          disabled={disabled}
          value={values.birthDate}
          onChange={(value) => onChange("birthDate", value)}
          error={fieldErrors.birthDate}
        />
      </div>

      <div
        role="radiogroup"
        aria-labelledby={genderLabelId}
        className={styles.genderGroup}
      >
        <p id={genderLabelId} className={styles.genderLabel}>
          성별
        </p>
        <div className={styles.genderOptions}>
          {GENDER_OPTIONS.map((option, index) => {
            const selected = values.gender === option.value;
            return (
              <label
                key={option.value || "none"}
                className={[
                  styles.genderOption,
                  selected ? styles.genderOptionSelected : "",
                  disabled ? styles.genderOptionDisabled : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <input
                  ref={
                    index === 0
                      ? (element) => onInputRef?.("gender", element)
                      : undefined
                  }
                  type="radio"
                  name={genderName}
                  value={option.value}
                  checked={selected}
                  disabled={disabled}
                  className={styles.genderInput}
                  onChange={() => onChange("gender", option.value)}
                />
                {option.label}
              </label>
            );
          })}
        </div>
        {fieldErrors.gender && (
          <p className={styles.fieldError} role="alert">
            {fieldErrors.gender}
          </p>
        )}
      </div>
    </>
  );
}
