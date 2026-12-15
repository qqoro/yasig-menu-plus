/**
 * MCP 응답용 게임 요약 변환
 *
 * GameItem에는 UI 전용 필드(pathMatched, sessionStartAt 등)가 섞여 있어
 * AI가 읽을 필드만 추려 돌려준다. 날짜는 ISO 8601 문자열로 통일한다.
 */

import type { GameDetailItem, GameItem } from "../events.js";
import { formatLocalDate } from "../lib/date.js";

export interface GameSummary {
  path: string;
  title: string;
  originalTitle: string;
  translatedTitle: string | null;
  publishDate: string | null; // 로컬 기준 YYYY-MM-DD
  provider: string | null;
  externalId: string | null;
  makers: string[];
  categories: string[];
  tags: string[];
  rating: number | null;
  isFavorite: boolean;
  isHidden: boolean;
  isClear: boolean;
  totalPlayTime: number; // 초
  lastPlayedAt: string | null;
  hasExecutable: boolean;
  executablePath: string | null;
  thumbnail: boolean; // 썸네일 유무
  sizeBytes: number | null; // 게임 용량 (바이트, 미측정 시 null)
}

export interface GameDetailSummary extends GameSummary {
  memo: string | null;
  source: string;
  isCompressFile: boolean;
  createdAt: string | null;
  updatedAt: string | null;
  externalRating: number | null;
  externalReviewCount: number | null;
  downloadCount: number | null;
}

/**
 * Date → ISO 문자열 (null 유지)
 */
function toIso(value: Date | null | undefined): string | null {
  if (!value) return null;
  return new Date(value).toISOString();
}

// 발매일은 로컬 자정으로 저장되므로 UTC로 바꾸면 동쪽 시간대에서 하루 앞당겨진다
function toLocalDay(value: Date | null | undefined): string | null {
  if (!value) return null;
  return formatLocalDate(new Date(value));
}

export function toGameSummary(game: GameItem): GameSummary {
  return {
    path: game.path,
    title: game.title,
    originalTitle: game.originalTitle,
    translatedTitle: game.translatedTitle ?? null,
    publishDate: toLocalDay(game.publishDate),
    provider: game.provider ?? null,
    externalId: game.externalId ?? null,
    makers: game.makers,
    categories: game.categories,
    tags: game.tags,
    rating: game.rating ?? null,
    isFavorite: Boolean(game.isFavorite),
    isHidden: Boolean(game.isHidden),
    isClear: Boolean(game.isClear),
    totalPlayTime: game.totalPlayTime ?? 0,
    lastPlayedAt: toIso(game.lastPlayedAt),
    hasExecutable: game.hasExecutable,
    executablePath: game.executablePath,
    thumbnail: game.thumbnail !== null,
    sizeBytes: game.sizeBytes ?? null,
  };
}

export function toGameDetailSummary(game: GameDetailItem): GameDetailSummary {
  return {
    ...toGameSummary(game),
    memo: game.memo,
    source: game.source,
    isCompressFile: game.isCompressFile,
    createdAt: toIso(game.createdAt),
    updatedAt: toIso(game.updatedAt),
    externalRating: game.externalRating ?? null,
    externalReviewCount: game.externalReviewCount ?? null,
    downloadCount: game.downloadCount ?? null,
  };
}

// YYYY-MM-DD 또는 날짜+시각(+오프셋)만 허용
const ISO_DATE_PATTERN =
  /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?)?$/;

/**
 * ISO 8601 문자열을 Date로 변환
 *
 * updateGameMetadata는 받은 값을 그대로 저장하므로, 수집기와 같은 epoch ms로
 * 저장되도록 Date로 바꿔 넘긴다.
 * @throws {Error} 형식이 틀리거나 존재하지 않는 날짜
 */
export function parseIsoDate(value: string): Date {
  const message = "발매일 형식이 올바르지 않습니다 (YYYY-MM-DD 또는 ISO 8601).";
  if (!ISO_DATE_PATTERN.test(value)) {
    throw new Error(message);
  }
  const [datePart, timePart] = value.split("T");
  const [year, month, day] = datePart.split("-").map(Number);
  // 날짜만 오면 수집기와 같은 로컬 자정으로 저장해야 응답(로컬 YYYY-MM-DD)과 왕복이 맞는다
  const date =
    timePart === undefined ? new Date(year, month - 1, day) : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error(message);
  }
  // "2024-13-45", "2024-02-30T10:00:00Z"처럼 Date가 관대하게 받아들이는 값을 걸러낸다
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new Error(message);
  }
  return date;
}
