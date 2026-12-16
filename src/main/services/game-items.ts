// DB 행은 이 모듈 밖으로 내보내지 않는다 — 변환을 빼먹은 사본이 날짜 버그를 남겼다
import { access } from "fs/promises";
import type { Knex } from "knex";
import { db } from "../db/db-manager.js";
import type { GameItem } from "../events.js";
import { parseDbDate } from "../lib/date.js";
import { leftJoinUserGameData } from "../handlers/home-utils.js";
import { toAbsolutePath } from "../utils/image-path.js";
import { getOfflineLibraryPaths } from "./library-paths.js";

/** 기본 쿼리(games ⟕ user_game_data)에 조건·정렬·페이지를 덧붙이는 함수 */
export type GameScope = (query: Knex.QueryBuilder) => Knex.QueryBuilder;

const GAME_ITEM_COLUMNS = [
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
];

const identity: GameScope = (q) => q;

function baseQuery(): Knex.QueryBuilder {
  return leftJoinUserGameData(db("games"));
}

async function loadRows(scope: GameScope, extraColumns: string[] = []) {
  return scope(baseQuery().select(...GAME_ITEM_COLUMNS, ...extraColumns));
}

async function loadRelations(gamePaths: string[]) {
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

  const groupByPath = (rows: Array<{ gamePath: string; name: string }>) => {
    const map = new Map<string, string[]>();
    for (const r of rows) {
      const list = map.get(r.gamePath);
      if (list) list.push(r.name);
      else map.set(r.gamePath, [r.name]);
    }
    return map;
  };

  return {
    makers: groupByPath(makers),
    categories: groupByPath(categories),
    tags: groupByPath(tags),
  };
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

/** 오프라인으로 지정됐고 지금 연결되지 않은 라이브러리 경로 (소문자) */
async function loadUnavailableSources(): Promise<Set<string>> {
  const offlinePaths = await getOfflineLibraryPaths();
  const exists = await Promise.all(offlinePaths.map((p) => pathExists(p)));
  return new Set(
    offlinePaths.filter((_, i) => !exists[i]).map((p) => p.toLowerCase()),
  );
}

async function toGameItems(rows: any[]): Promise<GameItem[]> {
  if (rows.length === 0) return [];

  const [relations, unavailableSources] = await Promise.all([
    loadRelations(rows.map((r) => r.path)),
    loadUnavailableSources(),
  ]);

  return rows.map((g) => ({
    path: g.path,
    title: g.title,
    originalTitle: g.originalTitle,
    source: g.source,
    thumbnail: toAbsolutePath(g.thumbnail),
    executablePath: g.executablePath || null,
    isCompressFile: Boolean(g.isCompressFile),
    hasExecutable: g.hasExecutable == null ? true : Boolean(g.hasExecutable),
    publishDate: parseDbDate(g.publishDate),
    translatedTitle: g.translatedTitle || null,
    translationSource: g.translationSource || null,
    rating: g.rating ?? null,
    externalRating: g.externalRating ?? null,
    externalReviewCount: g.externalReviewCount ?? null,
    downloadCount: g.downloadCount ?? null,
    sizeBytes: g.sizeBytes ?? null,
    totalPlayTime: g.totalPlayTime ?? undefined,
    isFavorite: Boolean(g.isFavorite),
    isHidden: Boolean(g.isHidden),
    isClear: Boolean(g.isClear),
    provider: g.provider || null,
    externalId: g.externalId || null,
    lastPlayedAt: parseDbDate(g.lastPlayedAt),
    createdAt: parseDbDate(g.createdAt),
    updatedAt: parseDbDate(g.updatedAt),
    isOffline: unavailableSources.has(String(g.source).toLowerCase()),
    pathMatched: g.pathMatched == null ? undefined : Boolean(g.pathMatched),
    makers: relations.makers.get(g.path) ?? [],
    categories: relations.categories.get(g.path) ?? [],
    tags: relations.tags.get(g.path) ?? [],
  }));
}

export async function loadGameItems(
  scope: GameScope = identity,
): Promise<GameItem[]> {
  return toGameItems(await loadRows(scope));
}

/** 조건에 맞는 게임 수 (scope에는 정렬·페이지를 넣지 않는다) */
export async function countGames(scope: GameScope = identity): Promise<number> {
  const row = (await scope(baseQuery()).count("* as count").first()) as
    { count: number | bigint } | undefined;
  return Number(row?.count ?? 0);
}

export async function loadGameDetail(
  path: string,
): Promise<(GameItem & { memo: string | null }) | null> {
  const rows = await loadRows(
    (q) => q.where("games.path", path),
    ["games.memo"],
  );
  if (rows.length === 0) return null;
  const [item] = await toGameItems(rows);
  return { ...item, memo: rows[0].memo ?? null };
}
