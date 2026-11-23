/**
 * 게임 검색, 필터링, 랜덤, 자동완성 핸들러
 *
 * - 고급 검색 파싱 (tag:, circle:, category:, provider:, id:)
 * - 필터 및 정렬 적용
 * - 랜덤 게임 조회
 * - 자동완성 제안
 */

import type { IpcMainInvokeEvent } from "electron";
import { db } from "../db/db-manager.js";
import type { IpcMainEventMap, IpcRendererEventMap } from "../events.js";
import {
  ENGLISH_PREFIXES,
  KOREAN_PREFIX_PARTIALS,
  KOREAN_PREFIXES,
  normalizeToEnglish,
} from "../lib/search-prefix.js";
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
import {
  buildGameItems,
  buildTitleOrderParts,
  leftJoinUserGameData,
  loadRelationsAndGroup,
} from "./home-utils.js";

/**
 * 고급 검색 파싱 결과
 */
interface ParsedSearchQuery {
  textQuery?: string;
  provider?: string;
  externalId?: string;
  circles: string[];
  tags: string[];
  categories: string[];
  excludeCircles: string[];
  excludeTags: string[];
  excludeCategories: string[];
}

/**
 * 고급 검색 문법 파싱
 * - provider:dlsite / 제공자:dlsite
 * - id:RJ123456 / 아이디:RJ123456
 * - circle:name / 서클:name
 * - tag:value / 태그:value
 * - category:RPG / 카테고리:RPG
 * - -tag:RPG / -circle:name / -category:Action (제외 검색)
 */
export function parseSearchQuery(query: string): ParsedSearchQuery {
  const result: ParsedSearchQuery = {
    circles: [],
    tags: [],
    categories: [],
    excludeCircles: [],
    excludeTags: [],
    excludeCategories: [],
  };

  // 한글+영문 prefix 패턴 생성
  const allPrefixes = [...ENGLISH_PREFIXES, ...KOREAN_PREFIXES];
  const prefixPattern = allPrefixes.join("|");
  const prefixRegex = new RegExp(String.raw`-?(${prefixPattern}):(\S+)`, "g");

  let remainingQuery = query;
  let match;

  while ((match = prefixRegex.exec(query)) !== null) {
    const fullMatch = match[0];
    const rawPrefix = match[1];
    const value = match[2];
    const isExclude = fullMatch.startsWith("-");
    if (!value) continue;

    // 한글/영문을 영문으로 정규화
    const normalizedPrefix = normalizeToEnglish(rawPrefix);
    if (!normalizedPrefix) continue;

    if (
      normalizedPrefix === "circle" ||
      normalizedPrefix === "tag" ||
      normalizedPrefix === "category"
    ) {
      const fieldMap: Record<string, "circles" | "tags" | "categories"> = {
        circle: "circles",
        tag: "tags",
        category: "categories",
      };
      const field = fieldMap[normalizedPrefix];
      if (isExclude) {
        const excludeField =
          `exclude${field.charAt(0).toUpperCase() + field.slice(1)}` as
            "excludeCircles" | "excludeTags" | "excludeCategories";
        result[excludeField].push(value);
      } else {
        result[field].push(value);
      }
    } else if (normalizedPrefix === "provider") {
      result.provider = value;
    } else if (normalizedPrefix === "id") {
      result.externalId = value;
    }

    // 매칭된 부분을 제거
    remainingQuery = remainingQuery.replace(fullMatch, "");
  }

  // 불완전한 prefix: 형태 제거 (값이 없는 경우)
  remainingQuery = remainingQuery
    .replaceAll(new RegExp(String.raw`-?(?:${prefixPattern}):(\s|$)`, "g"), "")
    .trim();

  // 남은 텍스트 (공백 제거)
  const trimmed = remainingQuery.trim();
  if (trimmed) {
    result.textQuery = trimmed;
  }

  return result;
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

  // 필터 적용
  const { filters, sortBy, sortOrder } = searchQuery;

  // 숨김 게임 필터 (기본: 숨김 게임 제외, true면 숨겨진 게임만)
  if (filters.showHidden) {
    query = query.where("games.isHidden", 1);
  } else {
    query = query.where("games.isHidden", 0);
  }

  // 즐겨찾기 필터
  if (filters.showFavorites && !filters.showNotFavorites) {
    query = query.where("userGameData.isFavorite", 1);
  } else if (!filters.showFavorites && filters.showNotFavorites) {
    query = query.where((qb) =>
      qb
        .where("userGameData.isFavorite", 0)
        .orWhereNull("userGameData.isFavorite"),
    );
  }

  // 클리어 필터
  if (filters.showCleared && !filters.showNotCleared) {
    query = query.where("userGameData.isClear", 1);
  } else if (!filters.showCleared && filters.showNotCleared) {
    // 클리어하지 않음: isClear = 0 또는 유저 데이터 없음 (NULL)
    query = query.where((qb) =>
      qb.where("userGameData.isClear", 0).orWhereNull("userGameData.isClear"),
    );
  }
  // 둘 다 true면 필터 적용 안 함 (모두 표시)

  // 압축 파일 필터
  if (filters.showCompressed && !filters.showNotCompressed) {
    query = query.where("isCompressFile", 1);
  } else if (!filters.showCompressed && filters.showNotCompressed) {
    query = query.where("isCompressFile", 0);
  }

  // 외부 ID 필터
  if (filters.showWithExternalId && !filters.showWithoutExternalId) {
    query = query.whereNotNull("externalId").where("externalId", "!=", "");
  } else if (!filters.showWithExternalId && filters.showWithoutExternalId) {
    query = query.where((qb) =>
      qb.whereNull("externalId").orWhere("externalId", "=", ""),
    );
  }

  // 제공자 필터 (다중 선택 — 선택이 없으면 미수집 포함 전체)
  if (filters.providers && filters.providers.length > 0) {
    query = query.whereIn("provider", filters.providers);
  }

  // 텍스트 검색어 (정렬 우선순위 계산에도 사용)
  let textSearchTerm: string | undefined;

  // 검색어 파싱 및 적용
  if (searchQuery.query) {
    const parsed = parseSearchQuery(searchQuery.query);

    // 텍스트 검색 (번역제목/제목/원본이름 + 라이브러리 루트 제외 상대 경로)
    if (parsed.textQuery) {
      const searchTerm = `%${parsed.textQuery}%`;
      textSearchTerm = searchTerm;
      query = query.where((qb) => {
        qb.where("translatedTitle", "LIKE", searchTerm)
          .orWhere("title", "LIKE", searchTerm)
          .orWhere("originalTitle", "LIKE", searchTerm)
          .orWhereRaw("substr(games.path, length(games.source) + 1) LIKE ?", [
            searchTerm,
          ]);
      });
      // 경로로만 매칭된 게임 표시용 플래그 (UI에서 매칭 이유 안내)
      query = query.select(
        db.raw(
          "CASE WHEN translated_title LIKE ? OR title LIKE ? OR original_title LIKE ? THEN 0 ELSE 1 END as path_matched",
          [searchTerm, searchTerm, searchTerm],
        ),
      );
    }

    // 제공자 필터
    if (parsed.provider) {
      query = query.where("provider", parsed.provider);
    }

    // 외부 ID 필터
    if (parsed.externalId) {
      // RJ 접두사가 있으면 제거하고 비교
      const id = parsed.externalId.replace(/^RJ/i, "");
      query = query.where((qb) => {
        qb.where("externalId", "LIKE", `%${parsed.externalId}%`).orWhere(
          "externalId",
          "LIKE",
          `%${id}%`,
        );
      });
    }

    // 서클/태그/카테고리 필터는 서브쿼리 또는 JOIN으로 처리
    if (
      parsed.circles.length > 0 ||
      parsed.tags.length > 0 ||
      parsed.categories.length > 0
    ) {
      // 관계 데이터 필터링을 위한 서브쿼리
      for (const circle of parsed.circles) {
        query = query.whereExists(
          db("gameMakers")
            .join("makers", "gameMakers.makerId", "makers.id")
            .where("gameMakers.gamePath", db.ref("games.path"))
            .where("makers.name", "LIKE", `%${circle}%`),
        );
      }

      for (const tag of parsed.tags) {
        query = query.whereExists(
          db("gameTags")
            .join("tags", "gameTags.tagId", "tags.id")
            .where("gameTags.gamePath", db.ref("games.path"))
            .where("tags.name", "LIKE", `%${tag}%`),
        );
      }

      for (const category of parsed.categories) {
        query = query.whereExists(
          db("gameCategories")
            .join("categories", "gameCategories.categoryId", "categories.id")
            .where("gameCategories.gamePath", db.ref("games.path"))
            .where("categories.name", "LIKE", `%${category}%`),
        );
      }
    }

    // 제외 서클/태그/카테고리 필터 (whereNotExists)
    if (
      parsed.excludeCircles.length > 0 ||
      parsed.excludeTags.length > 0 ||
      parsed.excludeCategories.length > 0
    ) {
      for (const circle of parsed.excludeCircles) {
        query = query.whereNotExists(
          db("gameMakers")
            .join("makers", "gameMakers.makerId", "makers.id")
            .where("gameMakers.gamePath", db.ref("games.path"))
            .where("makers.name", "LIKE", `%${circle}%`),
        );
      }

      for (const tag of parsed.excludeTags) {
        query = query.whereNotExists(
          db("gameTags")
            .join("tags", "gameTags.tagId", "tags.id")
            .where("gameTags.gamePath", db.ref("games.path"))
            .where("tags.name", "LIKE", `%${tag}%`),
        );
      }

      for (const category of parsed.excludeCategories) {
        query = query.whereNotExists(
          db("gameCategories")
            .join("categories", "gameCategories.categoryId", "categories.id")
            .where("gameCategories.gamePath", db.ref("games.path"))
            .where("categories.name", "LIKE", `%${category}%`),
        );
      }
    }
  }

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

  // 필터 적용
  const { filters } = searchQuery;

  // 숨김 게임 필터 (기본: 숨김 게임 제외, true면 숨겨진 게임만)
  if (filters.showHidden) {
    query = query.where("games.isHidden", 1);
  } else {
    query = query.where("games.isHidden", 0);
  }

  // 즐겨찾기 필터
  if (filters.showFavorites && !filters.showNotFavorites) {
    query = query.where("userGameData.isFavorite", 1);
  } else if (!filters.showFavorites && filters.showNotFavorites) {
    query = query.where((qb) =>
      qb
        .where("userGameData.isFavorite", 0)
        .orWhereNull("userGameData.isFavorite"),
    );
  }

  // 클리어 필터
  if (filters.showCleared && !filters.showNotCleared) {
    query = query.where("userGameData.isClear", 1);
  } else if (!filters.showCleared && filters.showNotCleared) {
    // 클리어하지 않음: isClear = 0 또는 유저 데이터 없음 (NULL)
    query = query.where((qb) =>
      qb.where("userGameData.isClear", 0).orWhereNull("userGameData.isClear"),
    );
  }

  // 압축 파일 필터
  if (filters.showCompressed && !filters.showNotCompressed) {
    query = query.where("isCompressFile", 1);
  } else if (!filters.showCompressed && filters.showNotCompressed) {
    query = query.where("isCompressFile", 0);
  }

  // 외부 ID 필터
  if (filters.showWithExternalId && !filters.showWithoutExternalId) {
    query = query.whereNotNull("externalId").where("externalId", "!=", "");
  } else if (!filters.showWithExternalId && filters.showWithoutExternalId) {
    query = query.where((qb) =>
      qb.whereNull("externalId").orWhere("externalId", "=", ""),
    );
  }

  // 제공자 필터 (다중 선택 — 선택이 없으면 미수집 포함 전체)
  if (filters.providers && filters.providers.length > 0) {
    query = query.whereIn("provider", filters.providers);
  }

  // 검색어 파싱 및 적용
  if (searchQuery.query) {
    const parsed = parseSearchQuery(searchQuery.query);

    // 텍스트 검색 (번역제목 > 제목 > 원본이름 순서)
    if (parsed.textQuery) {
      const searchTerm = `%${parsed.textQuery}%`;
      query = query.where((qb) => {
        qb.where("translatedTitle", "LIKE", searchTerm)
          .orWhere("title", "LIKE", searchTerm)
          .orWhere("originalTitle", "LIKE", searchTerm);
      });
    }

    // 제공자 필터
    if (parsed.provider) {
      query = query.where("provider", parsed.provider);
    }

    // 외부 ID 필터
    if (parsed.externalId) {
      const id = parsed.externalId.replace(/^RJ/i, "");
      query = query.where((qb) => {
        qb.where("externalId", "LIKE", `%${parsed.externalId}%`).orWhere(
          "externalId",
          "LIKE",
          `%${id}%`,
        );
      });
    }

    // 서클/태그/카테고리 필터
    if (
      parsed.circles.length > 0 ||
      parsed.tags.length > 0 ||
      parsed.categories.length > 0
    ) {
      for (const circle of parsed.circles) {
        query = query.whereExists(
          db("gameMakers")
            .join("makers", "gameMakers.makerId", "makers.id")
            .where("gameMakers.gamePath", db.ref("games.path"))
            .where("makers.name", "LIKE", `%${circle}%`),
        );
      }

      for (const tag of parsed.tags) {
        query = query.whereExists(
          db("gameTags")
            .join("tags", "gameTags.tagId", "tags.id")
            .where("gameTags.gamePath", db.ref("games.path"))
            .where("tags.name", "LIKE", `%${tag}%`),
        );
      }

      for (const category of parsed.categories) {
        query = query.whereExists(
          db("gameCategories")
            .join("categories", "gameCategories.categoryId", "categories.id")
            .where("gameCategories.gamePath", db.ref("games.path"))
            .where("categories.name", "LIKE", `%${category}%`),
        );
      }
    }

    // 제외 서클/태그/카테고리 필터 (whereNotExists)
    if (
      parsed.excludeCircles.length > 0 ||
      parsed.excludeTags.length > 0 ||
      parsed.excludeCategories.length > 0
    ) {
      for (const circle of parsed.excludeCircles) {
        query = query.whereNotExists(
          db("gameMakers")
            .join("makers", "gameMakers.makerId", "makers.id")
            .where("gameMakers.gamePath", db.ref("games.path"))
            .where("makers.name", "LIKE", `%${circle}%`),
        );
      }

      for (const tag of parsed.excludeTags) {
        query = query.whereNotExists(
          db("gameTags")
            .join("tags", "gameTags.tagId", "tags.id")
            .where("gameTags.gamePath", db.ref("games.path"))
            .where("tags.name", "LIKE", `%${tag}%`),
        );
      }

      for (const category of parsed.excludeCategories) {
        query = query.whereNotExists(
          db("gameCategories")
            .join("categories", "gameCategories.categoryId", "categories.id")
            .where("gameCategories.gamePath", db.ref("games.path"))
            .where("categories.name", "LIKE", `%${category}%`),
        );
      }
    }
  }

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

/**
 * 자동완성 제안 핸들러
 * 두 단계 자동완성:
 * 1. 부분 입력 시 prefix 목록 반환 (t → tag:, 태 → 태그:)
 * 2. prefix 선택 후 해당 값 목록 반환
 */
export async function getAutocompleteSuggestionsHandler(
  _event: IpcMainInvokeEvent,
  payload: IpcRendererEventMap["getAutocompleteSuggestions"],
): Promise<IpcMainEventMap["autocompleteSuggestions"]> {
  const { prefix, query } = payload;

  // 디버깅: 입력값 확인
  log.debug("Autocomplete prefix:", prefix, "query:", query);

  // prefix가 지정되지 않은 경우 (부분 입력 매칭)
  const trimmedQuery = query.trim();

  // 부분 입력 시 prefix 목록 반환
  if (!prefix) {
    const prefixes: string[] = [];

    // 빈 쿼리이면 모든 prefix 반환 (Ctrl+Space)
    if (!trimmedQuery) {
      return {
        prefix: "",
        query,
        suggestions: [
          "tag:",
          "태그:",
          "circle:",
          "서클:",
          "category:",
          "카테고리:",
          "provider:",
          "제공자:",
          "id:",
          "아이디:",
        ],
      };
    }

    const lowerQuery = trimmedQuery.toLowerCase();

    // 영문 부분 매칭 → 영문 prefix 제안 (startsWith로 간단하게)
    for (const eng of ENGLISH_PREFIXES) {
      if (eng.startsWith(lowerQuery)) {
        prefixes.push(`${eng}:`);
      }
    }

    // 한글 부분 매칭 → 한글 prefix 제안 (자소 분리 포함)
    for (const [korean, parts] of Object.entries(KOREAN_PREFIX_PARTIALS)) {
      if (parts.some((p) => trimmedQuery.endsWith(p))) {
        prefixes.push(`${korean}:`);
      }
    }

    return {
      prefix: "",
      query,
      suggestions: prefixes,
    };
  }

  // prefix가 지정된 경우 해당 값 목록 반환
  // 한글 prefix를 영문으로 정규화
  const normalizedPrefix = normalizeToEnglish(prefix);
  let suggestions: string[] = [];

  if (normalizedPrefix) {
    switch (normalizedPrefix) {
      case "tag": {
        // 태그 자동완성
        const tags = await db("tags")
          .where("name", "LIKE", `%${query}%`)
          .orderBy("name", "asc")
          .limit(20)
          .select("name");
        suggestions = tags.map((t) => t.name);
        break;
      }
      case "circle": {
        // 서클 자동완성
        const circles = await db("makers")
          .where("name", "LIKE", `%${query}%`)
          .orderBy("name", "asc")
          .limit(20)
          .select("name");
        suggestions = circles.map((c) => c.name);
        break;
      }
      case "category": {
        // 카테고리 자동완성
        const categories = await db("categories")
          .where("name", "LIKE", `%${query}%`)
          .orderBy("name", "asc")
          .limit(20)
          .select("name");
        suggestions = categories.map((c) => c.name);
        break;
      }
      case "provider": {
        // 제공자는 고정값
        const providers = ["dlsite", "steam", "getchu", "cien", "itch", "vndb"];
        suggestions = providers.filter((p) =>
          p.toLowerCase().startsWith(query.toLowerCase()),
        );
        break;
      }
      case "id": {
        // 외부 ID 자동완성
        const ids = await db("games")
          .whereNotNull("externalId")
          .where("externalId", "!=", "")
          .where("externalId", "LIKE", `%${query}%`)
          .orderBy("externalId", "asc")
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
