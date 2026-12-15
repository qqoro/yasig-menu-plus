export type DbDateValue = Date | number | string | null | undefined;

// SQLite CURRENT_TIMESTAMP 형식 ('YYYY-MM-DD HH:MM:SS', UTC)
const SQLITE_UTC_PATTERN = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/;

/**
 * DB 날짜 컬럼 값 → Date
 *
 * 같은 컬럼에 Knex가 쓴 epoch ms 정수와 DEFAULT CURRENT_TIMESTAMP 문자열이 섞여 있다.
 * 문자열은 UTC인데 new Date()는 오프셋 없는 문자열을 로컬로 읽으므로 'Z'를 붙여 파싱한다
 * (검색의 added:/release: 필터도 strftime('%s')로 UTC 해석).
 */
export function parseDbDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === "") return null;
  let date: Date;
  if (value instanceof Date) {
    date = value;
  } else if (typeof value === "number") {
    date = new Date(value);
  } else if (typeof value === "string") {
    date = SQLITE_UTC_PATTERN.test(value)
      ? new Date(`${value.replace(" ", "T")}Z`)
      : new Date(value);
  } else {
    return null;
  }
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Date → 로컬 기준 YYYY-MM-DD */
export function formatLocalDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
