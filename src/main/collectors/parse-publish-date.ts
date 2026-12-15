import dayjs from "dayjs";

/** 페이지에서 읽은 발매일 문자열을 Date로. dayjs(undefined)는 현재 시각이 되므로 빈 값은 먼저 걸러낸다 */
export function parsePublishDate(text: string | null | undefined): Date | null {
  const trimmed = text?.trim();
  if (!trimmed) return null;
  const date = dayjs(trimmed);
  return date.isValid() ? date.toDate() : null;
}
