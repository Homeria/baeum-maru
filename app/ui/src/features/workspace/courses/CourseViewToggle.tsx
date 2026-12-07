import styles from "./CourseViewToggle.module.css";

/** 강좌 화면 보기 방식. */
export type CourseView = "list" | "timetable";

/** {@link CourseViewToggle}의 속성. */
export interface CourseViewToggleProps {
  value: CourseView;
  onChange: (next: CourseView) => void;
}

/** 목록 보기와 주간 시간표를 오가는 세그먼트 전환 버튼. */
export function CourseViewToggle({ value, onChange }: CourseViewToggleProps) {
  return (
    <div className={styles.group} role="group" aria-label="강좌 보기 방식">
      <button
        type="button"
        aria-pressed={value === "list"}
        className={[styles.button, value === "list" ? styles.active : ""]
          .filter(Boolean)
          .join(" ")}
        onClick={() => onChange("list")}
      >
        목록 보기
      </button>
      <button
        type="button"
        aria-pressed={value === "timetable"}
        className={[styles.button, value === "timetable" ? styles.active : ""]
          .filter(Boolean)
          .join(" ")}
        onClick={() => onChange("timetable")}
      >
        주간 시간표
      </button>
    </div>
  );
}
