/**
 * 게임 핸들러 공통 유틸리티
 *
 * - 제목 정렬 ORDER BY 구문 생성
 * - games ↔ user_game_data 조인
 */

import type { Knex } from "knex";
import type { TitleDisplayMode } from "../store.js";
import { DEFAULT_TITLE_DISPLAY_PRIORITY } from "../store.js";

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
