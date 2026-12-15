/**
 * 게임 핸들러 공통 유틸리티
 *
 * - 관계 데이터 조회 및 맵 생성
 * - 제목 정렬 ORDER BY 구문 생성
 * - Knex 결과 → GameItem 변환
 */

import type { Knex } from "knex";
import { db } from "../db/db-manager.js";
import type { SqliteBoolean } from "../db/db.js";
import type { GameItem } from "../events.js";
import { parseDbDate, type DbDateValue } from "../lib/date.js";
import type { TitleDisplayMode } from "../store.js";
import { DEFAULT_TITLE_DISPLAY_PRIORITY } from "../store.js";
import { toAbsolutePath } from "../utils/image-path.js";

/**
 * 관계 데이터 조회 및 맵 생성
 */
export async function loadRelationsAndGroup(gamePaths: string[]): Promise<{
  makers: Map<string, string[]>;
  categories: Map<string, string[]>;
  tags: Map<string, string[]>;
}> {
  // 관계 데이터 병렬 조회
  const [makers, categories, tags] = await Promise.all([
    db("gameMakers")
      .join("makers", "gameMakers.makerId", "makers.id")
      .whereIn("gameMakers.gamePath", gamePaths)
      .select("gameMakers.gamePath", "makers.name"),
    db("gameCategories")
      .join("categories", "gameCategories.categoryId", "categories.id")
      .whereIn("gameCategories.gamePath", gamePaths)
      .select("gameCategories.gamePath", "categories.name"),
    db("gameTags")
      .join("tags", "gameTags.tagId", "tags.id")
      .whereIn("gameTags.gamePath", gamePaths)
      .select("gameTags.gamePath", "tags.name"),
  ]);

  // 게임별로 그룹화
  const groupByPath = (
    relations: Array<{ gamePath: string; name: string }>,
  ) => {
    const map = new Map<string, string[]>();
    for (const r of relations) {
      if (!map.has(r.gamePath)) map.set(r.gamePath, []);
      map.get(r.gamePath)!.push(r.name);
    }
    return map;
  };

  return {
    makers: groupByPath(makers as Array<{ gamePath: string; name: string }>),
    categories: groupByPath(
      categories as Array<{ gamePath: string; name: string }>,
    ),
    tags: groupByPath(tags as Array<{ gamePath: string; name: string }>),
  };
}

/**
 * titleDisplayPriority에 따른 ORDER BY COALESCE 구문 생성
 *
 * @param priority - 제목 표시 우선순위 배열
 * @returns ORDER BY에 사용할 COALESCE 표현식
 *
 * @example
 * // ["translated", "collected", "original"]
 * // → "COALESCE(NULLIF(translated_title, ''), NULLIF(title, ''), original_title)"
 */
export function buildTitleOrderParts(priority: TitleDisplayMode[]): string {
  const columnMap: Record<TitleDisplayMode, string> = {
    translated: "translated_title",
    collected: "title",
    original: "original_title",
  };

  // 빈 배열이면 기본 우선순위 사용
  if (priority.length === 0) {
    priority = [...DEFAULT_TITLE_DISPLAY_PRIORITY];
  }

  const parts = priority.map((mode, index, arr) => {
    const column = columnMap[mode];
    // 마지막 항목은 NULLIF 없이 (기본값 역할)
    if (index === arr.length - 1) {
      return column;
    }
    return `NULLIF(${column}, '')`;
  });

  return `COALESCE(${parts.join(", ")})`;
}

/**
 * Knex 결과를 GameItem으로 변환
 */
export function buildGameItems(
  games: Array<{
    path: string;
    title: string;
    originalTitle: string;
    source: string;
    thumbnail: string | null;
    executablePath: string | null;
    isCompressFile: SqliteBoolean;
    hasExecutable?: number | boolean;
    publishDate: DbDateValue;
    translatedTitle: string | null;
    translationSource: string | null;
    rating: number | null;
    externalRating?: number | null;
    externalReviewCount?: number | null;
    downloadCount?: number | null;
    sizeBytes?: number | null;
    totalPlayTime?: number | null;
    isFavorite?: SqliteBoolean;
    isHidden?: SqliteBoolean;
    isClear?: SqliteBoolean;
    provider?: string | null;
    externalId?: string | null;
    // DB 원본 값: epoch ms 정수 또는 'YYYY-MM-DD HH:MM:SS'(UTC) 문자열
    lastPlayedAt?: DbDateValue;
    createdAt?: DbDateValue;
    updatedAt?: DbDateValue;
    pathMatched?: SqliteBoolean;
  }>,
  relations: {
    makers: Map<string, string[]>;
    categories: Map<string, string[]>;
    tags: Map<string, string[]>;
  },
): GameItem[] {
  return games.map((g) => ({
    path: g.path,
    title: g.title,
    originalTitle: g.originalTitle,
    source: g.source,
    thumbnail: toAbsolutePath(g.thumbnail),
    executablePath: g.executablePath || null,
    isCompressFile: Boolean(g.isCompressFile),
    hasExecutable:
      g.hasExecutable !== undefined ? Boolean(g.hasExecutable) : true,
    publishDate: parseDbDate(g.publishDate),
    translatedTitle: g.translatedTitle || null,
    translationSource: g.translationSource || null,
    rating: g.rating,
    externalRating: g.externalRating ?? null,
    externalReviewCount: g.externalReviewCount ?? null,
    downloadCount: g.downloadCount ?? null,
    sizeBytes: g.sizeBytes ?? null,
    totalPlayTime: g.totalPlayTime ?? undefined,
    isFavorite: g.isFavorite !== undefined ? Boolean(g.isFavorite) : undefined,
    isHidden: g.isHidden !== undefined ? Boolean(g.isHidden) : undefined,
    isClear: g.isClear !== undefined ? Boolean(g.isClear) : undefined,
    provider: g.provider || null,
    externalId: g.externalId || null,
    lastPlayedAt: parseDbDate(g.lastPlayedAt),
    createdAt: parseDbDate(g.createdAt),
    updatedAt: parseDbDate(g.updatedAt),
    pathMatched:
      g.pathMatched !== undefined && g.pathMatched !== null
        ? Boolean(g.pathMatched)
        : undefined,
    makers: relations.makers.get(g.path) || [],
    categories: relations.categories.get(g.path) || [],
    tags: relations.tags.get(g.path) || [],
  }));
}

/**
 * games ↔ user_game_data LEFT JOIN 헬퍼
 *
 * 조회 우선순위 (getOrCreateUserGameData와 동일):
 *   1. external_key 매칭 (provider || ':' || external_id)
 *   2. fingerprint 매칭
 */
export function leftJoinUserGameData(
  query: Knex.QueryBuilder,
): Knex.QueryBuilder {
  return query.joinRaw(`
    LEFT JOIN user_game_data ON user_game_data.id = COALESCE(
      (SELECT id FROM user_game_data
       WHERE external_key = games.provider || ':' || games.external_id
         AND games.provider IS NOT NULL
         AND games.external_id IS NOT NULL
         AND games.external_id != ''
       LIMIT 1),
      (SELECT id FROM user_game_data
       WHERE fingerprint = games.fingerprint
         AND games.fingerprint IS NOT NULL
       LIMIT 1)
    )
  `);
}
