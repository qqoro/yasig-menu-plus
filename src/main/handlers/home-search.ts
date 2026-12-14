/**
 * 게임 검색, 필터링, 랜덤, 자동완성 핸들러
 *
 * - 검색 문법 적용 (home-search-compile.ts)
 * - 필터 및 정렬 적용
 * - 랜덤 게임 조회
 * - 자동완성 제안
 */

import type { IpcMainInvokeEvent } from "electron";
import type { Knex } from "knex";
import { db } from "../db/db-manager.js";
import type { IpcMainEventMap, IpcRendererEventMap } from "../events.js";
import {
  hasPositiveFlag,
  parseSearch,
  resolveField,
  suggestFieldNames,
  suggestFlagValues,
} from "../lib/search-query/index.js";
import { getOfflineLibraryPaths } from "../services/library-paths.js";
import {
  DEFAULT_TITLE_DISPLAY_PRIORITY,
  getTranslationSettings,
} from "../store.js";
import {
  validateDirectoryPath,
  validateSearchQuery,
} from "../utils/validator.js";
import { createLogger } from "../utils/logger.js";

const log = createLogger("Search");
import { access } from "fs/promises";

async function pathExists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}
import { applySearchTree } from "./home-search-compile.js";
import {
  buildGameItems,
  buildTitleOrderParts,
  leftJoinUserGameData,
  loadRelationsAndGroup,
} from "./home-utils.js";

type SearchQuery = IpcRendererEventMap["searchGames"]["searchQuery"];

/**
 * 필터 패널 조건과 검색어 조건을 함께 적용 (검색·랜덤 공용)
 */
function applyFiltersAndSearch(
  query: Knex.QueryBuilder,
  searchQuery: SearchQuery,
): { query: Knex.QueryBuilder; textTerm: string | undefined } {
  const { filters } = searchQuery;
  const { tree } = parseSearch(searchQuery.query ?? "");

  // 숨김: 패널 기본값은 숨김 제외, 검색어의 is:hidden은 그 기본값을 푼다
  if (filters.showHidden) {
    query = query.where("games.isHidden", 1);
  } else if (!hasPositiveFlag(tree, "is", "hidden")) {
    query = query.where("games.isHidden", 0);
  }

  if (filters.showFavorites && !filters.showNotFavorites) {
    query = query.where("userGameData.isFavorite", 1);
  } else if (!filters.showFavorites && filters.showNotFavorites) {
    query = query.where((qb) =>
      qb
        .where("userGameData.isFavorite", 0)
        .orWhereNull("userGameData.isFavorite"),
    );
  }

  if (filters.showCleared && !filters.showNotCleared) {
    query = query.where("userGameData.isClear", 1);
  } else if (!filters.showCleared && filters.showNotCleared) {
    // 유저 데이터가 없는 게임(NULL)도 클리어하지 않은 것으로 본다
    query = query.where((qb) =>
      qb.where("userGameData.isClear", 0).orWhereNull("userGameData.isClear"),
    );
  }

  if (filters.showCompressed && !filters.showNotCompressed) {
    query = query.where("isCompressFile", 1);
  } else if (!filters.showCompressed && filters.showNotCompressed) {
    query = query.where("isCompressFile", 0);
  }

  if (filters.showWithExternalId && !filters.showWithoutExternalId) {
    query = query.whereNotNull("externalId").where("externalId", "!=", "");
  } else if (!filters.showWithExternalId && filters.showWithoutExternalId) {
    query = query.where((qb) =>
      qb.whereNull("externalId").orWhere("externalId", "=", ""),
    );
  }

  // 선택이 없으면 미수집 포함 전체
  if (filters.providers && filters.providers.length > 0) {
    query = query.whereIn("provider", filters.providers);
  }

  return applySearchTree(query, tree);
}

/**
 * 게임 검색 (IPC와 MCP가 공유하는 본문)
 */
export async function searchGames(
  payload: IpcRendererEventMap["searchGames"],
): Promise<IpcMainEventMap["searchedGames"]> {
  const { sourcePaths, searchQuery } = payload;

  // 검색어 유효성 검증
  if (searchQuery.query) {
    validateSearchQuery(searchQuery.query);
  }

  // 오프라인 경로는 존재 여부 검증 우회
  const offlinePaths = await getOfflineLibraryPaths();
  const validPaths: string[] = [];
  for (const p of sourcePaths) {
    if (offlinePaths.some((op) => op.toLowerCase() === p.toLowerCase())) {
      validPaths.push(p);
      continue;
    }
    try {
      await validateDirectoryPath(p);
      validPaths.push(p);
    } catch {
      // 유효하지 않은 경로는 제외
    }
  }

  // 기본 쿼리 빌더
  let query = leftJoinUserGameData(db("games"))
    .whereIn("games.source", validPaths)
    .select(
      "games.path",
      "games.title",
      "games.originalTitle",
      "games.source",
      "games.thumbnail",
      "games.executablePath",
      "games.isCompressFile",
      "games.hasExecutable",
      "games.publishDate",
      "games.externalRating",
      "games.externalReviewCount",
      "games.downloadCount",
      "games.sizeBytes",
      "games.isHidden",
      "games.provider",
      "games.externalId",
      "games.createdAt",
      "games.updatedAt",
      "games.translatedTitle",
      "games.translationSource",
      "userGameData.isFavorite",
      "userGameData.isClear",
      "userGameData.lastPlayedAt",
      "userGameData.rating",
      "userGameData.totalPlayTime",
    );

  const { sortBy, sortOrder } = searchQuery;
  const applied = applyFiltersAndSearch(query, searchQuery);
  query = applied.query;
  const textSearchTerm = applied.textTerm;

  // 정렬 적용
  const order = sortOrder === "asc" ? "asc" : "desc";

  // 제목 매칭 게임을 경로로만 매칭된 게임보다 앞에 정렬 (그룹 내에서는 기존 정렬 유지)
  if (textSearchTerm) {
    query = query.orderByRaw(
      "CASE WHEN translated_title LIKE ? OR title LIKE ? OR original_title LIKE ? THEN 0 ELSE 1 END",
      [textSearchTerm, textSearchTerm, textSearchTerm],
    );
  }

  switch (sortBy) {
    case "title": {
      const priority =
        (await getTranslationSettings()).titleDisplayPriority ??
        DEFAULT_TITLE_DISPLAY_PRIORITY;
      const orderExpr = buildTitleOrderParts(priority);
      query = query.orderByRaw(`${orderExpr} ${order}`);
      break;
    }
    case "publishDate":
      query = query.orderByRaw(`publish_date IS NULL, publish_date ${order}`);
      break;
    case "lastPlayedAt":
      query = query.orderByRaw(
        `user_game_data.last_played_at IS NULL, user_game_data.last_played_at ${order}`,
      );
      break;
    case "createdAt":
      query = query.orderBy("games.createdAt", order);
      break;
    case "rating":
      // 별점 순으로 정렬 (별점 없는 게임은 뒤로)
      query = query.orderByRaw(
        "user_game_data.rating IS NULL, user_game_data.rating " + order,
      );
      break;
    case "externalRating":
      // 사이트 평점 순으로 정렬 (평점 없는 게임은 뒤로)
      query = query.orderByRaw(
        "external_rating IS NULL, external_rating " + order,
      );
      break;
    case "downloadCount":
      // 다운로드 수 순으로 정렬 (수치 없는 게임은 뒤로)
      query = query.orderByRaw(
        "download_count IS NULL, download_count " + order,
      );
      break;
    case "size":
      // 용량 순으로 정렬 (용량 미측정 게임은 뒤로)
      query = query.orderByRaw("size_bytes IS NULL, size_bytes " + order);
      break;
    case "playTime":
      // 플레이 시간 순으로 정렬 (플레이 시간 없는 게임은 뒤로)
      query = query.orderByRaw(
        `user_game_data.total_play_time IS NULL OR user_game_data.total_play_time = 0, user_game_data.total_play_time ${order}`,
      );
      break;
    case "maker":
      // 서클명 정렬 (서클 없는 게임은 뒤로)
      query = query.orderByRaw(
        `(SELECT MIN(m.name) FROM game_makers gm JOIN makers m ON gm.maker_id = m.id WHERE gm.game_path = games.path) IS NULL, ` +
          `(SELECT MIN(m.name) FROM game_makers gm JOIN makers m ON gm.maker_id = m.id WHERE gm.game_path = games.path) ${order}`,
      );
      break;
    default:
      query = query.orderBy("title", "asc");
  }

  // 페이지네이션 파라미터 설정
  const offset = searchQuery.offset ?? 0;
  const limit = searchQuery.limit ?? 20;

  // 전체 개수 조회 (복제해서)
  const countQuery = query.clone();
  const totalCountResult = (await countQuery.count("* as count").first()) as
    { count: bigint } | undefined;
  const totalCount = Number(totalCountResult?.count ?? 0);

  // 타이틀바용 전체 등록 개수는 검색 조건 및 라이브러리 선택과 분리한다.
  const libraryTotalCountResult = (await db("games")
    .count("* as count")
    .first()) as { count: number } | undefined;
  const libraryTotalCount = Number(libraryTotalCountResult?.count ?? 0);

  // 페이지네이션 적용하여 게임 목록 조회
  const games = await query.offset(offset).limit(limit);

  // 관계 데이터 조회 및 그룹화
  const gamePaths = games.map((g) => g.path);
  const relations = await loadRelationsAndGroup(gamePaths);

  // GameItem으로 변환
  const plainGames = buildGameItems(games, relations);

  // 오프라인 경로 중 현재 연결되지 않은 경로 계산
  const existsResults = await Promise.all(
    offlinePaths.map((p) => pathExists(p)),
  );
  const unavailableOfflinePaths = offlinePaths.filter(
    (_, i) => !existsResults[i],
  );

  // 각 게임에 isOffline 필드 설정
  for (const game of plainGames) {
    game.isOffline = unavailableOfflinePaths.some(
      (p) => p.toLowerCase() === game.source.toLowerCase(),
    );
  }

  // 더 로드할 데이터가 있는지 확인
  const hasMore = offset + limit < totalCount;

  return { games: plainGames, totalCount, libraryTotalCount, hasMore };
}

/**
 * 게임 검색 핸들러
 */
export async function searchGamesHandler(
  _event: IpcMainInvokeEvent,
  payload: IpcRendererEventMap["searchGames"],
): Promise<IpcMainEventMap["searchedGames"]> {
  return searchGames(payload);
}

/**
 * 랜덤 게임 조회 핸들러
 */
export async function getRandomGameHandler(
  _event: IpcMainInvokeEvent,
  payload: IpcRendererEventMap["getRandomGame"],
): Promise<IpcMainEventMap["randomGame"]> {
  const { sourcePaths, searchQuery } = payload;

  // 오프라인 경로는 존재 여부 검증 우회
  const offlinePaths = await getOfflineLibraryPaths();
  const validPaths: string[] = [];
  for (const p of sourcePaths) {
    if (offlinePaths.some((op) => op.toLowerCase() === p.toLowerCase())) {
      validPaths.push(p);
      continue;
    }
    try {
      await validateDirectoryPath(p);
      validPaths.push(p);
    } catch {
      // 유효하지 않은 경로는 제외
    }
  }

  // 기본 쿼리 빌더
  let query = leftJoinUserGameData(db("games"))
    .whereIn("games.source", validPaths)
    .select(
      "games.path",
      "games.title",
      "games.originalTitle",
      "games.source",
      "games.thumbnail",
      "games.executablePath",
      "games.isCompressFile",
      "games.hasExecutable",
      "games.publishDate",
      "games.externalRating",
      "games.externalReviewCount",
      "games.downloadCount",
      "games.isHidden",
      "games.provider",
      "games.externalId",
      "games.createdAt",
      "games.translatedTitle",
      "games.translationSource",
      "userGameData.isFavorite",
      "userGameData.isClear",
      "userGameData.lastPlayedAt",
      "userGameData.rating",
    );

  query = applyFiltersAndSearch(query, searchQuery).query;

  // 전체 개수 조회
  const countQuery = query.clone();
  const totalCountResult = (await countQuery.count("* as count").first()) as
    { count: bigint } | undefined;
  const totalCount = Number(totalCountResult?.count ?? 0);

  // 결과가 없으면 null 반환
  if (totalCount === 0) {
    return { game: null };
  }

  // 랜덤 위치 계산
  const randomOffset = Math.floor(Math.random() * totalCount);

  // 랜덤 게임 1개 조회 (정렬은 title 기준으로 일관성 유지)
  const games = await query
    .orderBy("title", "asc")
    .limit(1)
    .offset(randomOffset);

  if (games.length === 0) {
    return { game: null };
  }

  // 관계 데이터 조회
  const relations = await loadRelationsAndGroup([games[0].path]);

  // GameItem으로 변환
  const plainGames = buildGameItems(games, relations);

  // 오프라인 경로 중 현재 연결되지 않은 경로 계산
  const existsResults = await Promise.all(
    offlinePaths.map((p) => pathExists(p)),
  );
  const unavailableOfflinePaths = offlinePaths.filter(
    (_, i) => !existsResults[i],
  );

  // 각 게임에 isOffline 필드 설정
  for (const game of plainGames) {
    game.isOffline = unavailableOfflinePaths.some(
      (p) => p.toLowerCase() === game.source.toLowerCase(),
    );
  }

  return { game: plainGames[0] };
}

// 앞부분 일치를 먼저 올려야 20개 제한에 정확히 맞는 값이 잘리지 않는다. raw SQL이라 컬럼은 snake_case
function prefixFirstOrder(column: string, query: string): [string, string[]] {
  return [
    `CASE WHEN ${column} LIKE ? THEN 0 ELSE 1 END, ${column} ASC`,
    [`${query}%`],
  ];
}

/**
 * 자동완성 제안 핸들러
 * 두 단계 자동완성:
 * 1. prefix가 비면 필드 이름 목록 반환 (do → download:)
 * 2. prefix가 있으면 해당 필드의 값 목록 반환
 */
export async function getAutocompleteSuggestionsHandler(
  _event: IpcMainInvokeEvent,
  payload: IpcRendererEventMap["getAutocompleteSuggestions"],
): Promise<IpcMainEventMap["autocompleteSuggestions"]> {
  const { prefix, query } = payload;

  // 디버깅: 입력값 확인
  log.debug("Autocomplete prefix:", prefix, "query:", query);

  // 필드 이름 제안
  if (!prefix) {
    return { prefix: "", query, suggestions: suggestFieldNames(query.trim()) };
  }

  const field = resolveField(prefix);
  let suggestions: string[] = [];

  if (field) {
    switch (field.id) {
      case "tag": {
        // 태그 자동완성
        const tags = await db("tags")
          .where("name", "LIKE", `%${query}%`)
          .orderByRaw(...prefixFirstOrder("name", query))
          .limit(20)
          .select("name");
        suggestions = tags.map((t) => t.name);
        break;
      }
      case "circle": {
        // 서클 자동완성
        const circles = await db("makers")
          .where("name", "LIKE", `%${query}%`)
          .orderByRaw(...prefixFirstOrder("name", query))
          .limit(20)
          .select("name");
        suggestions = circles.map((c) => c.name);
        break;
      }
      case "category": {
        // 카테고리 자동완성
        const categories = await db("categories")
          .where("name", "LIKE", `%${query}%`)
          .orderByRaw(...prefixFirstOrder("name", query))
          .limit(20)
          .select("name");
        suggestions = categories.map((c) => c.name);
        break;
      }
      case "provider": {
        const providers = [
          "dlsite",
          "steam",
          "getchu",
          "fanza",
          "itch",
          "cien",
          "vndb",
        ];
        suggestions = providers.filter((p) =>
          p.startsWith(query.trim().toLowerCase()),
        );
        break;
      }
      case "is":
      case "has":
        suggestions = suggestFlagValues(field, query);
        break;
      case "id": {
        // 외부 ID 자동완성
        const ids = await db("games")
          .whereNotNull("externalId")
          .where("externalId", "!=", "")
          .where("externalId", "LIKE", `%${query}%`)
          .orderByRaw(...prefixFirstOrder("external_id", query))
          .limit(20)
          .select("externalId");
        suggestions = [
          ...new Set(
            ids
              .map((i) => i.externalId)
              .filter((id): id is string => id !== null),
          ),
        ]; // 중복 제거 및 null 필터링
        break;
      }
    }
  }

  return {
    prefix,
    query,
    suggestions,
  };
}
