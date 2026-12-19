/** 이 PC의 오늘 날짜 `YYYY-MM-DD`. */
export function todayText(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/** 이 PC의 날짜를 한국어 표기로. 예: `2026. 12. 5.` */
export function formatKoreanDate(now: Date = new Date()): string {
  return now.toLocaleDateString("ko-KR");
}

/** 호스트의 UTC 시각을 이 PC의 시각 `YYYY-MM-DD HH:mm:ss`로. */
export function formatLocalDateTime(iso: string): string {
  const time = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  const date = `${time.getFullYear()}-${pad(time.getMonth() + 1)}-${pad(time.getDate())}`;
  const clock = `${pad(time.getHours())}:${pad(time.getMinutes())}:${pad(time.getSeconds())}`;
  return `${date} ${clock}`;
}

/** 호스트의 UTC 시각을 이 PC의 시각 `YYYY-MM-DD HH:mm`으로. 잘못된 값이면 `-`. */
export function formatLocalDateMinute(iso: string): string {
  const time = new Date(iso);
  if (Number.isNaN(time.getTime())) {
    return "-";
  }
  const pad = (value: number) => String(value).padStart(2, "0");
  const date = `${time.getFullYear()}-${pad(time.getMonth() + 1)}-${pad(time.getDate())}`;
  const clock = `${pad(time.getHours())}:${pad(time.getMinutes())}`;
  return `${date} ${clock}`;
}

/** 호스트 지역 시각 `2026-11-23T09:05:00`을 `2026-11-23 09:05`로. */
export function formatHostDateTime(local: string): string {
  return local.replace("T", " ").slice(0, 16);
}

/**
 * 호스트의 UTC 시각을 목록용 상대·날짜 표기로 바꾼다.
 *
 * 2분 이내면 `방금 전`, 오늘이면 `오늘 HH:mm`, 어제면 `어제 HH:mm`, 그 이전은 `YYYY-MM-DD`.
 */
export function formatRelativeDateTime(
  iso: string,
  now: Date = new Date(),
): string {
  const time = new Date(iso);
  if (Number.isNaN(time.getTime())) {
    return "-";
  }
  const diffMs = now.getTime() - time.getTime();
  if (diffMs >= 0 && diffMs < 2 * 60 * 1000) {
    return "방금 전";
  }
  const pad = (value: number) => String(value).padStart(2, "0");
  const clock = `${pad(time.getHours())}:${pad(time.getMinutes())}`;
  const targetDay = todayText(time);
  if (targetDay === todayText(now)) {
    return `오늘 ${clock}`;
  }
  const yesterday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - 1,
  );
  if (targetDay === todayText(yesterday)) {
    return `어제 ${clock}`;
  }
  return targetDay;
}
