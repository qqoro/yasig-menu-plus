/**
 * 게임 폴더 스캔 및 목록 새로고침 핸들러
 *
 * - 실행 파일 탐색
 * - 폴더 스캔 및 DB 동기화
 * - 목록 새로고침
 * - 폴더 열기
 */

import type { IpcMainInvokeEvent } from "electron";
import { shell } from "electron";
import { access, readdir } from "fs/promises";
import { dirname, join } from "path";
import { COMPRESS_FILE_TYPE } from "../constants.js";
import { db } from "../db/db-manager.js";
import type { IpcMainEventMap, IpcRendererEventMap } from "../events.js";
import type { InsertGame, UpdateGame } from "../db/db.js";
import { computeFingerprint } from "../lib/fingerprint.js";
import { getGameSize } from "../lib/folder-size.js";
import { classifyCandidate, type ExistingGameRow } from "../lib/scan-diff.js";
import {
  EXECUTABLE_EXTENSIONS,
  splitNonGameCandidates,
} from "../lib/scan-logic.js";
import {
  getEnableNonGameContent,
  getExcludedExecutables as getExcludedExecutablesFromStore,
  getScanDepth,
} from "../store.js";
import {
  getOfflineLibraryPaths,
  updateLibraryScanHistory,
} from "../services/library-paths.js";
import { notifyNonGameContentSkipped } from "../services/non-game-hint.js";
import { deleteImage } from "../utils/downloader.js";
import { toAbsolutePath } from "../utils/image-path.js";
import { wrapIpcHandler } from "../utils/ipc-wrapper.js";
import { validateDirectoryPath } from "../utils/validator.js";
import { createLogger } from "../utils/logger.js";

const log = createLogger("Scan");
import { runScanWorker } from "../workers/run-scan-worker.js";
import {
  buildGameItems,
  leftJoinUserGameData,
  loadRelationsAndGroup,
} from "./home-utils.js";

/**
 * 경로 존재 여부 비동기 확인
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
 * 게임 경로에서 실행 파일 후보들을 찾음
 */
export async function findExecutables(folderPath: string): Promise<string[]> {
  if (!(await pathExists(folderPath))) {
    return [];
  }

  try {
    const entries = await readdir(folderPath, { withFileTypes: true });
    const executables: string[] = [];

    // 스토어에서 실행 제외 목록 가져오기
    const excludedList = await getExcludedExecutablesFromStore();

    for (const entry of entries) {
      if (!entry.isFile()) continue;

      const ext = entry.name.toLowerCase();
      if (!EXECUTABLE_EXTENSIONS.some((e) => ext.endsWith(e))) continue;

      // 실행 제외 목록 체크
      if (
        excludedList.some(
          (excluded) => entry.name.toLowerCase() === excluded.toLowerCase(),
        )
      ) {
        continue;
      }

      executables.push(join(folderPath, entry.name));
    }

    return executables;
  } catch {
    return [];
  }
}

/**
 * 게임 경로에서 가장 가능성 높은 실행 파일 선택
 */
export function selectBestExecutable(executables: string[]): string | null {
  if (executables.length === 0) return null;
  if (executables.length === 1) return executables[0];

  // 우선순위: .exe > .lnk
  for (const ext of [".exe", ".lnk"]) {
    const exactMatch = executables.find((e) => e.toLowerCase().endsWith(ext));
    if (exactMatch) return exactMatch;
  }

  return executables[0];
}

/**
 * 폴더를 스캔하여 게임을 DB에 등록
 * - 새 게임 추가
 * - 기존 게임 정보 업데이트
 * - 존재하지 않는 게임 DB에서 삭제
 * - 재귀적으로 하위 폴더를 스캔하여 게임 폴더 자동 탐지
 */
export async function scanFolder(sourcePath: string): Promise<{
  addedCount: number;
  deletedCount: number;
  skippedNonGameCount: number;
}> {
  if (!(await pathExists(sourcePath))) {
    log.warn(`스캔 스킵: 경로에 접근할 수 없음 — ${sourcePath}`);
    return { addedCount: 0, deletedCount: 0, skippedNonGameCount: 0 };
  }

  try {
    const startedAt = Date.now();
    log.info(`스캔 시작: ${sourcePath}`);

    // 전체 games를 1회 조회하여 경로 → 행 Map 구성
    // (source 무관 전체 조회: 라이브러리 간 게임 이동 감지용.
    //  필요한 컬럼만 선택하므로 1만 행 기준 수 MB/수 ms 수준)
    const allGames: Array<ExistingGameRow & { sizeBytes: number | null }> =
      await db("games").select(
        "path",
        "source",
        "fingerprint",
        "dirMtimeMs",
        "hasExecutable",
        "provider",
        "externalId",
        "sizeBytes",
      );
    const gameByPath = new Map(allGames.map((g) => [g.path, g]));

    // 스캔 전 DB에 있는 해당 라이브러리의 모든 게임 경로 (삭제 판정용)
    const existingPaths = new Set(
      allGames.filter((g) => g.source === sourcePath).map((g) => g.path),
    );
    const foundPaths = new Set<string>();

    // 비게임 콘텐츠 인식 설정 로드
    const enableNonGameContent = await getEnableNonGameContent();

    // Worker Thread에서 스캔 실행
    // 설정이 꺼져 있어도 건너뛴 폴더 수를 세려고 비게임 후보까지 모은다
    const { candidates, skippedNonGameCount } = splitNonGameCandidates(
      await runScanWorker(sourcePath, await getScanDepth(), true),
      enableNonGameContent,
    );

    // 1단계: 후보 분류 + 신규/변경 건만 fingerprint 계산 (fs 작업, DB 쓰기 없음)
    const inserts: InsertGame[] = [];
    const updates: Array<{
      path: string;
      oldFingerprint: string | null;
      newFingerprint: string | null;
      provider: string | null;
      externalId: string | null;
      data: UpdateGame;
    }> = [];
    // 변경 없음이지만 용량 미측정인 게임 (용량만 채움, updatedAt은 건드리지 않음)
    const sizeUpdates: Array<{ path: string; sizeBytes: number }> = [];
    let skippedCount = 0;

    for (const candidate of candidates) {
      const { path: fullPath, name, isCompressFile } = candidate;

      // 발견된 경로 기록
      foundPaths.add(fullPath);

      const existing = gameByPath.get(fullPath);
      const classification = classifyCandidate(existing, candidate, sourcePath);

      // 변경 없음: fingerprint 재계산과 UPDATE 모두 생략
      if (classification === "skip") {
        skippedCount++;
        if (existing!.sizeBytes == null) {
          const sizeBytes = await getGameSize(
            fullPath,
            Boolean(isCompressFile),
          );
          if (sizeBytes != null)
            sizeUpdates.push({ path: fullPath, sizeBytes });
        }
        continue;
      }

      // 압축파일인 경우 제목에서 확장자 제거
      let title = name;
      if (isCompressFile) {
        for (const ext of COMPRESS_FILE_TYPE) {
          if (title.toLowerCase().endsWith(ext)) {
            title = title.slice(0, -ext.length);
            break;
          }
        }
      }

      const fingerprint = await computeFingerprint(
        fullPath,
        Boolean(isCompressFile),
      );
      const sizeBytes = await getGameSize(fullPath, Boolean(isCompressFile));

      if (classification === "new") {
        inserts.push({
          path: fullPath,
          title: title,
          originalTitle: name,
          source: sourcePath,
          isCompressFile: Boolean(isCompressFile),
          hasExecutable: candidate.hasExecutable,
          fingerprint,
          dirMtimeMs: candidate.mtimeMs ?? null,
          sizeBytes,
        });
      } else {
        // 변경: title은 정보 수집으로 변경된 값을 유지하고, originalTitle만 업데이트
        const newFingerprint = fingerprint ?? existing!.fingerprint;
        updates.push({
          path: fullPath,
          oldFingerprint: existing!.fingerprint,
          newFingerprint,
          provider: existing!.provider,
          externalId: existing!.externalId,
          data: {
            originalTitle: name,
            source: sourcePath,
            fingerprint: newFingerprint,
            hasExecutable: candidate.hasExecutable,
            dirMtimeMs: candidate.mtimeMs ?? null,
            sizeBytes: sizeBytes ?? existing!.sizeBytes,
            updatedAt: new Date(),
          },
        });
      }
    }

    // 2단계: DB 쓰기 — 트랜잭션 1개로 배치 처리
    const INSERT_CHUNK_SIZE = 100;
    await db.transaction(async (trx) => {
      for (let i = 0; i < inserts.length; i += INSERT_CHUNK_SIZE) {
        await trx("games").insert(inserts.slice(i, i + INSERT_CHUNK_SIZE));
      }

      for (const u of updates) {
        // fingerprint 변경 시 user_game_data도 갱신
        if (u.newFingerprint && u.oldFingerprint !== u.newFingerprint) {
          if (u.oldFingerprint) {
            // fingerprint 변경: user_game_data도 같이 갱신
            await trx("userGameData")
              .where("fingerprint", u.oldFingerprint)
              .update({ fingerprint: u.newFingerprint });
          } else if (u.provider && u.externalId) {
            // fingerprint 최초 설정 (마이그레이션 후 첫 스캔):
            // external_key로 연결된 user_game_data의 fingerprint를 채운다
            const ek = `${u.provider}:${u.externalId}`;
            // UNIQUE 충돌 방지: 해당 fingerprint를 가진 다른 레코드가 없는 경우만 갱신
            const conflicting = await trx("userGameData")
              .where("fingerprint", u.newFingerprint)
              .first();
            if (!conflicting) {
              await trx("userGameData")
                .where("externalKey", ek)
                .whereNull("fingerprint")
                .update({ fingerprint: u.newFingerprint });
            }
          }
        }
        await trx("games").where("path", u.path).update(u.data);
      }

      for (const s of sizeUpdates) {
        await trx("games")
          .where("path", s.path)
          .update({ sizeBytes: s.sizeBytes });
      }
    });

    const addedCount = inserts.length;

    // 오프라인 경로는 삭제 로직 스킵 (일시적 접근 불가로 인한 삭제 방지)
    const offlinePaths = await getOfflineLibraryPaths();
    if (
      offlinePaths.some((op) => op.toLowerCase() === sourcePath.toLowerCase())
    ) {
      return { addedCount, deletedCount: 0, skippedNonGameCount };
    }

    // DB에 있지만 실제로는 존재하지 않는 게임 삭제
    const deletedPaths = [...existingPaths].filter(
      (path) => !foundPaths.has(path),
    );
    let deletedCount = 0;
    if (deletedPaths.length > 0) {
      // 삭제 전 썸네일 및 이미지 경로 조회 (파일 삭제용)
      const gamesToDelete = await db("games")
        .whereIn("path", deletedPaths)
        .select("path", "thumbnail");
      const thumbnailsToDelete = gamesToDelete
        .map((g) => g.thumbnail)
        .filter((t): t is string => t !== null);

      const imagesToDelete = await db("gameImages")
        .whereIn("gamePath", deletedPaths)
        .pluck("path");

      // 관계 데이터 먼저 삭제
      await db("gameMakers").whereIn("gamePath", deletedPaths).delete();
      await db("gameCategories").whereIn("gamePath", deletedPaths).delete();
      await db("gameTags").whereIn("gamePath", deletedPaths).delete();
      await db("gameImages").whereIn("gamePath", deletedPaths).delete();

      // 게임 삭제 (userGameData는 의도적으로 보존 — 재스캔 시 플레이 시간·메모 등 복원용)
      deletedCount = await db("games").whereIn("path", deletedPaths).delete();

      // 실제 이미지 파일 삭제 (상대 경로를 절대 경로로 변환)
      for (const thumbnail of thumbnailsToDelete) {
        await deleteImage(toAbsolutePath(thumbnail) ?? thumbnail);
      }
      for (const imagePath of imagesToDelete) {
        await deleteImage(toAbsolutePath(imagePath) ?? imagePath);
      }
    }

    // 스캔 완료 후 기록 업데이트 (DB에 있는 총 게임 수)
    const totalGames = (await db("games")
      .where("source", sourcePath)
      .count("* as count")
      .first()) as { count: bigint } | undefined;
    await updateLibraryScanHistory(sourcePath, Number(totalGames?.count ?? 0));

    log.info(
      `스캔 완료 (${sourcePath}): 신규 ${addedCount}, 변경 ${updates.length}, 스킵 ${skippedCount}(용량 측정 ${sizeUpdates.length}), 삭제 ${deletedCount}, ${Date.now() - startedAt}ms`,
    );

    return { addedCount, deletedCount, skippedNonGameCount };
  } catch (error) {
    log.error("폴더 스캔 오류:", error);
    return { addedCount: 0, deletedCount: 0, skippedNonGameCount: 0 };
  }
}

/**
 * 여러 라이브러리 경로를 순서대로 스캔하고 추가/삭제 수를 합산
 * (IPC 재스캔과 MCP refresh_library가 공유)
 */
export async function scanLibraryPaths(
  sourcePaths: string[],
): Promise<{ addedCount: number; deletedCount: number }> {
  let addedCount = 0;
  let deletedCount = 0;
  let skippedNonGameCount = 0;
  for (const sourcePath of sourcePaths) {
    const result = await scanFolder(sourcePath);
    addedCount += result.addedCount;
    deletedCount += result.deletedCount;
    skippedNonGameCount += result.skippedNonGameCount;
  }
  await notifyNonGameContentSkipped(skippedNonGameCount);
  return { addedCount, deletedCount };
}

/**
 * 게임 목록 새로고침 핸들러 (폴더 재스캔)
 */
export const refreshListHandler = wrapIpcHandler(
  "refreshList",
  async (
    _event: IpcMainInvokeEvent,
    payload: IpcRendererEventMap["refreshList"],
  ): Promise<IpcMainEventMap["listRefreshed"]> => {
    const { sourcePaths } = payload;

    // 각 경로 스캔 (존재하지 않는 경로는 scanFolder가 스킵)
    const { addedCount: totalAdded, deletedCount: totalDeleted } =
      await scanLibraryPaths(sourcePaths);

    // sourcePaths 중 존재하는 경로만 필터링
    const sourcePathsExist = await Promise.all(
      sourcePaths.map(async (p) => ({ p, exists: await pathExists(p) })),
    );

    // 스캔 후 다시 목록 로드
    const games = await leftJoinUserGameData(db("games"))
      .whereIn(
        "games.source",
        sourcePathsExist.filter((r) => r.exists).map((r) => r.p),
      )
      .where("games.isHidden", 0)
      .orderBy("games.title", "asc")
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
        "games.translatedTitle",
        "games.translationSource",
        "userGameData.rating",
      );

    // 관계 데이터 조회 및 그룹화
    const gamePaths = games.map((g) => g.path);
    const relations = await loadRelationsAndGroup(gamePaths);

    // GameItem으로 변환
    const plainGames = buildGameItems(games, relations);

    return {
      games: plainGames,
      addedCount: totalAdded,
      deletedCount: totalDeleted,
    };
  },
);

/**
 * 용량 미측정 게임 수 조회
 * 오프라인 라이브러리는 재스캔해도 측정할 수 없으므로 제외
 */
export async function countUnmeasuredSizeGames(
  sourcePaths: string[],
): Promise<number> {
  const offlinePaths = (await getOfflineLibraryPaths()).map((p) =>
    p.toLowerCase(),
  );
  const targetPaths = sourcePaths.filter(
    (p) => !offlinePaths.includes(p.toLowerCase()),
  );
  if (targetPaths.length === 0) return 0;

  const row = (await db("games")
    .whereIn("source", targetPaths)
    .whereNull("sizeBytes")
    .count("* as count")
    .first()) as { count: number | bigint } | undefined;
  return Number(row?.count ?? 0);
}

/**
 * 용량 미측정 게임 수 조회 핸들러 (용량순 정렬 안내용)
 */
export const countUnmeasuredSizeHandler = wrapIpcHandler(
  "countUnmeasuredSize",
  async (
    _event: IpcMainInvokeEvent,
    payload: IpcRendererEventMap["countUnmeasuredSize"],
  ): Promise<IpcMainEventMap["unmeasuredSizeCount"]> => {
    const count = await countUnmeasuredSizeGames(payload.sourcePaths);
    return { count };
  },
);

/**
 * 폴더 열기 핸들러
 */
export const openFolderHandler = wrapIpcHandler(
  "openFolder",
  async (
    _event: IpcMainInvokeEvent,
    payload: IpcRendererEventMap["openFolder"],
  ): Promise<void> => {
    const { path } = payload;

    // DB에서 게임 정보 조회 (압축파일 확인용)
    const game = await db("games").where("path", path).first();

    // 게임이 없으면 일반 폴더로 처리
    if (!game) {
      await validateDirectoryPath(path);
      const openResult = await shell.openPath(path);
      if (openResult) {
        throw new Error(`폴더를 열 수 없습니다: ${openResult}`);
      }
      return;
    }

    const isCompressFile = Boolean(game.isCompressFile);
    const isShortcutFile = path.toLowerCase().endsWith(".lnk");

    if (isCompressFile || isShortcutFile) {
      // 압축파일이거나 바로가기 파일인 경우 파일이 있는 폴더에서 파일 선택
      if (await pathExists(path)) {
        shell.showItemInFolder(path);
      } else {
        // 파일이 삭제된 경우 상위 폴더 열기
        const parentDir = dirname(path);
        const openResult = await shell.openPath(parentDir);
        if (openResult) {
          throw new Error(`폴더를 열 수 없습니다: ${openResult}`);
        }
      }
    } else {
      // 폴더인 경우 해당 폴더 열기
      await validateDirectoryPath(path);
      const openResult = await shell.openPath(path);
      if (openResult) {
        throw new Error(`폴더를 열 수 없습니다: ${openResult}`);
      }
    }
  },
);
