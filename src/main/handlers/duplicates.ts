/**
 * 중복 게임 관리 핸들러
 *
 * - provider + externalId 기준 중복 감지
 * - originalTitle 기준 중복 감지
 * - 선택한 게임 삭제 (DB + 파일 시스템)
 */

import { shell } from "electron";
import { stat, access, rm } from "fs/promises";
import type { IpcMainInvokeEvent } from "electron";
import type { Knex } from "knex";
import { db } from "../db/db-manager.js";
import type {
  DuplicateGroup,
  DuplicateSearchOptions,
  GameItem,
  IpcMainEventMap,
  IpcRendererEventMap,
} from "../events.js";
import { deleteImage } from "../utils/downloader.js";
import { loadGameItems } from "../services/game-items.js";
import { toAbsolutePath } from "../utils/image-path.js";
import { createLogger } from "../utils/logger.js";

const log = createLogger("Duplicates");

/**
 * 경로 존재 여부 확인 (fs/promises 기반)
 */
async function pathExists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

/**
 * 파일 시스템에서 파일 생성/수정일 조회
 */
async function getFileStats(filePath: string): Promise<{
  fileCreatedAt: Date | null;
  fileModifiedAt: Date | null;
}> {
  try {
    if (await pathExists(filePath)) {
      const stats = await stat(filePath);
      return {
        fileCreatedAt: stats.birthtime,
        fileModifiedAt: stats.mtime,
      };
    }
  } catch (error) {
    log.error(`파일 정보 조회 실패: ${filePath}`, error);
  }
  return { fileCreatedAt: null, fileModifiedAt: null };
}

/**
 * 중복 게임 그룹 조회 (IPC와 MCP가 공유)
 *
 * 중복 기준:
 * 1. provider + externalId 동일
 * 2. fingerprint 동일 (같은 실행파일 구성)
 * 3. originalTitle 정확히 일치
 *
 * 앞 기준에서 묶인 게임은 뒤 기준에서 제외한다.
 * 기준을 끄면 그 기준으로 묶였을 게임이 다음 기준에서 검사된다.
 * excludedSources에 든 라이브러리의 게임은 아예 비교 대상에서 뺀다.
 */
export async function findDuplicates(
  options: DuplicateSearchOptions = {},
): Promise<IpcMainEventMap["duplicatesFound"]> {
  const { excludedSources = [], criteria } = options;
  const enabled = new Set<DuplicateGroup["type"]>(
    criteria ?? ["externalId", "fingerprint", "originalTitle"],
  );
  if (enabled.size === 0) {
    return { groups: [] };
  }

  // 모든 게임 조회 (숨김 포함)
  const excludeSources = (q: Knex.QueryBuilder) =>
    excludedSources.length > 0
      ? q.whereNotIn("games.source", excludedSources)
      : q;
  const gameItems = await loadGameItems((q) =>
    excludeSources(q).orderBy("games.createdAt", "asc"),
  );

  if (gameItems.length === 0) {
    return { groups: [] };
  }

  // 중복 그룹화
  const groups: DuplicateGroup[] = [];
  const processedPaths = new Set<string>();

  // 1. provider + externalId 기준 그룹화
  const externalIdGroups = new Map<string, GameItem[]>();
  for (const game of gameItems) {
    if (enabled.has("externalId") && game.provider && game.externalId) {
      const key = `${game.provider}:${game.externalId}`;
      if (!externalIdGroups.has(key)) {
        externalIdGroups.set(key, []);
      }
      externalIdGroups.get(key)!.push(game);
    }
  }

  // 2개 이상인 그룹만 추가
  for (const [key, groupGames] of externalIdGroups) {
    if (groupGames.length >= 2) {
      const [provider, _externalId] = key.split(":");
      groups.push({
        id: key,
        type: "externalId",
        provider,
        games: groupGames,
      });
      for (const g of groupGames) {
        processedPaths.add(g.path);
      }
    }
  }

  // 2. fingerprint 기준 그룹화 (이미 처리된 경로 제외)
  const fingerprintRows: Array<{ path: string; fingerprint: string }> =
    enabled.has("fingerprint")
      ? await excludeSources(db("games"))
          .whereNotNull("games.fingerprint")
          .select("games.path", "games.fingerprint")
      : [];
  const fingerprintByPath = new Map(
    fingerprintRows.map((r) => [r.path, r.fingerprint]),
  );

  const fingerprintGroups = new Map<string, GameItem[]>();
  for (const game of gameItems) {
    const fp = fingerprintByPath.get(game.path);
    if (enabled.has("fingerprint") && !processedPaths.has(game.path) && fp) {
      if (!fingerprintGroups.has(fp)) {
        fingerprintGroups.set(fp, []);
      }
      fingerprintGroups.get(fp)!.push(game);
    }
  }

  for (const [fp, groupGames] of fingerprintGroups) {
    if (groupGames.length >= 2) {
      groups.push({
        id: fp,
        type: "fingerprint",
        games: groupGames,
      });
      for (const g of groupGames) {
        processedPaths.add(g.path);
      }
    }
  }

  // 3. originalTitle 기준 그룹화 (이미 처리된 경로 제외)
  const titleGroups = new Map<string, GameItem[]>();
  for (const game of gameItems) {
    if (enabled.has("originalTitle") && !processedPaths.has(game.path)) {
      const key = game.originalTitle;
      if (!titleGroups.has(key)) {
        titleGroups.set(key, []);
      }
      titleGroups.get(key)!.push(game);
    }
  }

  // 2개 이상인 그룹만 추가
  for (const [title, groupGames] of titleGroups) {
    if (groupGames.length >= 2) {
      groups.push({
        id: title,
        type: "originalTitle",
        games: groupGames,
      });
    }
  }

  // 파일 정보는 화면에 나오는 중복 게임에만 조회 (전체 게임 stat은 느림)
  await Promise.all(
    groups.flatMap((group) =>
      group.games.map(async (game) => {
        Object.assign(game, await getFileStats(game.path));
      }),
    ),
  );

  return { groups };
}

/**
 * 중복 게임 그룹 조회 핸들러
 */
export async function findDuplicatesHandler(
  _event: IpcMainInvokeEvent,
  payload: IpcRendererEventMap["findDuplicates"],
): Promise<IpcMainEventMap["duplicatesFound"]> {
  return findDuplicates(payload ?? {});
}

/**
 * 게임 삭제 핸들러 (DB + 파일 시스템)
 *
 * 삭제 대상:
 * - DB: games, gameMakers, gameCategories, gameTags, gameImages, playSessions
 * - 파일: 게임 폴더/파일, 썸네일, 이미지
 *
 * 휴지통 이동을 먼저 하고 성공한 게임만 DB에서 지운다.
 * 순서가 반대면 이동에 실패했을 때 폴더는 남았는데 목록에서만 사라진다.
 *
 * permanent가 true면 휴지통 없이 영구 삭제한다.
 * 네트워크 드라이브(SMB)에는 휴지통이 없어 trashItem이 실패하므로 그 대안으로 쓴다.
 */
export async function deleteGamesHandler(
  _event: IpcMainInvokeEvent,
  payload: IpcRendererEventMap["deleteGames"],
): Promise<IpcMainEventMap["gamesDeleted"]> {
  const { paths, permanent = false } = payload;

  if (paths.length === 0) {
    return { deletedCount: 0, failed: [] };
  }

  const gamesToDelete = await db("games")
    .whereIn("path", paths)
    .select("path", "thumbnail", "title");

  // 1. 실제 파일을 휴지통으로 이동 (복원 가능). 이미 없는 경로는 성공으로 본다
  const trashed: typeof gamesToDelete = [];
  const failed: IpcMainEventMap["gamesDeleted"]["failed"] = [];
  for (const game of gamesToDelete) {
    try {
      if (await pathExists(game.path)) {
        if (permanent) {
          await rm(game.path, { recursive: true });
        } else {
          await shell.trashItem(game.path);
        }
      }
      trashed.push(game);
    } catch (error) {
      log.error(`게임 폴더 삭제 실패: ${game.path}`, error);
      failed.push({
        path: game.path,
        title: game.title,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  if (trashed.length === 0) {
    return { deletedCount: 0, failed };
  }

  const trashedPaths = trashed.map((g) => g.path);

  // 2. DB 삭제 전에 썸네일 및 이미지 경로 조회
  const thumbnailsToDelete = trashed
    .map((g) => g.thumbnail)
    .filter((t): t is string => t !== null);

  const imagesToDelete = await db("gameImages")
    .whereIn("gamePath", trashedPaths)
    .pluck("path");

  // 3. 관계 데이터 삭제 (CASCADE로 자동 삭제되지만 명시적으로)
  await db("gameMakers").whereIn("gamePath", trashedPaths).delete();
  await db("gameCategories").whereIn("gamePath", trashedPaths).delete();
  await db("gameTags").whereIn("gamePath", trashedPaths).delete();
  await db("gameImages").whereIn("gamePath", trashedPaths).delete();
  // playSessions는 user_game_data에 속하므로 보존

  // 게임 레코드 삭제
  const deletedCount = await db("games").whereIn("path", trashedPaths).delete();

  // 4. 썸네일 및 이미지 파일 삭제 (상대 경로를 절대 경로로 변환)
  for (const thumbnail of thumbnailsToDelete) {
    await deleteImage(toAbsolutePath(thumbnail) ?? thumbnail);
  }
  for (const imagePath of imagesToDelete) {
    await deleteImage(toAbsolutePath(imagePath) ?? imagePath);
  }

  return { deletedCount, failed };
}
