/**
 * 라이브러리 경로 관리, 스캔 기록, 자동 스캔 핸들러
 *
 * - 라이브러리 경로 추가/제거/조회
 * - 마지막 갱신 시간 관리
 * - 라이브러리 변경 감지 및 자동 스캔
 * - 스캔 기록 관리
 */

import type { IpcMainInvokeEvent } from "electron";
import { access, stat } from "fs/promises";
import { db } from "../db/db-manager.js";
import type { IpcMainEventMap, IpcRendererEventMap } from "../events.js";
import { normalizePath } from "../lib/normalize-path.js";
import { isJobRunning } from "../services/job-registry.js";
import {
  addLibraryPath as addLibraryPathToDb,
  getAllLibraryScanHistory,
  getLibraryPaths,
  getLibraryScanHistory,
  listLibraryPaths,
  removeLibraryPath as removeLibraryPathFromDb,
} from "../services/library-paths.js";
import { getLastRefreshedAt, setLastRefreshedAt } from "../store.js";
import { deleteImage } from "../utils/downloader.js";
import { toAbsolutePath } from "../utils/image-path.js";
import { wrapIpcHandler } from "../utils/ipc-wrapper.js";
import { createLogger } from "../utils/logger.js";
import { scanFolder } from "./home-scan.js";

const log = createLogger("Library");

/**
 * 경로 존재 여부를 비동기로 확인 (타임아웃 포함)
 * 연결 해제된 네트워크 드라이브에서 블로킹 방지
 */
async function pathExists(
  filePath: string,
  timeoutMs = 3000,
): Promise<boolean> {
  try {
    await Promise.race([
      access(filePath),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("timeout")), timeoutMs),
      ),
    ]);
    return true;
  } catch {
    return false;
  }
}

/**
 * 라이브러리 경로 목록 조회 핸들러
 */
export async function getLibraryPathsHandler(
  _event: IpcMainInvokeEvent,
  _payload: IpcRendererEventMap["getLibraryPaths"],
): Promise<IpcMainEventMap["libraryPaths"]> {
  const paths = await getLibraryPaths();
  return { paths };
}

/**
 * 라이브러리 경로를 정규화해 등록 (IPC와 MCP가 공유)
 */
export async function registerLibraryPath(
  path: string,
): Promise<{ path: string }> {
  const normalizedPath = normalizePath(path);
  await addLibraryPathToDb(normalizedPath);
  return { path: normalizedPath };
}

/**
 * 라이브러리 경로 추가 핸들러
 */
export const addLibraryPathHandler = wrapIpcHandler(
  "addLibraryPath",
  async (
    _event: IpcMainInvokeEvent,
    payload: IpcRendererEventMap["addLibraryPath"],
  ): Promise<IpcMainEventMap["libraryPathAdded"]> => {
    return registerLibraryPath(payload.path);
  },
);

/**
 * 라이브러리 경로 제거 핸들러
 * 해당 경로의 게임도 함께 삭제 (DB만, 실제 파일은 유지)
 */
export const removeLibraryPathHandler = wrapIpcHandler(
  "removeLibraryPath",
  async (
    _event: IpcMainInvokeEvent,
    payload: IpcRendererEventMap["removeLibraryPath"],
  ): Promise<IpcMainEventMap["libraryPathRemoved"]> => {
    const { path } = payload;
    const normalizedPath = normalizePath(path);

    // 해당 경로 하위의 게임 조회
    const gamesToDelete = await db("games")
      .where("source", normalizedPath)
      .select("path", "thumbnail");

    const gamePaths = gamesToDelete.map((g) => g.path);
    const deletedGameCount = gamePaths.length;

    if (deletedGameCount > 0) {
      // 썸네일 경로 조회
      const thumbnailsToDelete = gamesToDelete
        .map((g) => g.thumbnail)
        .filter((t): t is string => t !== null);

      // 이미지 경로 조회
      const imagesToDelete = await db("gameImages")
        .whereIn("gamePath", gamePaths)
        .pluck("path");

      // 관계 데이터 삭제 (gamePath 기반)
      await db("gameMakers").whereIn("gamePath", gamePaths).delete();
      await db("gameCategories").whereIn("gamePath", gamePaths).delete();
      await db("gameTags").whereIn("gamePath", gamePaths).delete();
      await db("gameImages").whereIn("gamePath", gamePaths).delete();

      // 게임 레코드 삭제 (userGameData는 보존됨)
      await db("games").whereIn("path", gamePaths).delete();

      // 썸네일 및 이미지 파일 삭제
      for (const thumbnail of thumbnailsToDelete) {
        await deleteImage(toAbsolutePath(thumbnail) ?? thumbnail);
      }
      for (const imagePath of imagesToDelete) {
        await deleteImage(toAbsolutePath(imagePath) ?? imagePath);
      }
    }

    // 경로 제거 (비활성·오프라인·스캔 기록도 함께 삭제됨)
    await removeLibraryPathFromDb(normalizedPath);

    return { path: normalizedPath, deletedGameCount };
  },
);

/**
 * 마지막 갱신 시간 저장 핸들러
 */
export async function setLastRefreshedHandler(
  _event: IpcMainInvokeEvent,
  payload: IpcRendererEventMap["lastRefreshedSet"],
): Promise<void> {
  await setLastRefreshedAt(payload.timestamp);
}

/**
 * 마지막 갱신 시간 조회 핸들러
 */
export async function getLastRefreshedHandler(
  _event: IpcMainInvokeEvent,
  _payload: IpcRendererEventMap["lastRefreshedGet"],
): Promise<IpcMainEventMap["lastRefreshedLoaded"]> {
  const timestamp = await getLastRefreshedAt();
  return { timestamp: timestamp ?? null };
}

// ========== 라이브러리 스캔 기록 관리 ==========

/**
 * 라이브러리 변경 감지
 * 폴더 mtime으로 빠르게 변경 여부 확인
 */
async function hasLibraryChanges(libraryPath: string): Promise<boolean> {
  const history = await getLibraryScanHistory(libraryPath);

  // 기록이 없으면 변경 있음 (처음 스캔)
  if (!history) return true;

  try {
    const fileStat = await stat(libraryPath);
    return fileStat.mtime > new Date(history.lastScannedAt);
  } catch {
    return false;
  }
}

/**
 * 라이브러리 스캔 기록 조회 핸들러
 */
export async function getLibraryScanHistoryHandler(
  _event: IpcMainInvokeEvent,
  payload: IpcRendererEventMap["getLibraryScanHistory"],
): Promise<IpcMainEventMap["libraryScanHistory"]> {
  const { path } = payload;
  const history = await getLibraryScanHistory(path);
  return { path, history: history ?? null };
}

/**
 * 모든 라이브러리 스캔 기록 조회 핸들러
 */
export async function getAllLibraryScanHistoryHandler(
  _event: IpcMainInvokeEvent,
  _payload: IpcRendererEventMap["getAllLibraryScanHistory"],
): Promise<IpcMainEventMap["allLibraryScanHistory"]> {
  const history = await getAllLibraryScanHistory();
  return { history };
}

/**
 * 자동 스캔 실행 중 플래그 (동시 실행 방지)
 */
let isAutoScanning = false;

/**
 * 자동 스캔 결과 타입
 */
export interface AutoScanResult {
  addedCount: number;
  deletedCount: number;
  skippedNonGameCount: number;
}

const EMPTY_AUTO_SCAN_RESULT: AutoScanResult = {
  addedCount: 0,
  deletedCount: 0,
  skippedNonGameCount: 0,
};

/**
 * 라이브러리 자동 스캔 (변경 있는 폴더만)
 * 앱 시작 시, 포커스 시 호출됨
 * 동시 실행을 방지하여 중복 스캔/알림 방지
 */
export async function autoScanLibraries(): Promise<AutoScanResult> {
  // 동기화·수집·번역 중에는 게임 목록이 바뀌지 않도록 건너뛴다
  if (isJobRunning()) return { ...EMPTY_AUTO_SCAN_RESULT };
  // 이미 스캔 중이면 스킵
  if (isAutoScanning) return { ...EMPTY_AUTO_SCAN_RESULT };
  isAutoScanning = true;

  const startTime = performance.now();

  try {
    const rows = await listLibraryPaths();
    if (rows.length === 0) return { ...EMPTY_AUTO_SCAN_RESULT };

    let totalAdded = 0;
    let totalDeleted = 0;
    let totalSkippedNonGame = 0;
    for (const { path, offline } of rows) {
      // 오프라인 경로는 자동 스캔에서 제외
      if (offline) {
        log.debug(`자동 스캔 스킵: 오프라인 경로 — ${path}`);
        continue;
      }

      // 드라이브/경로 존재 여부 비동기 확인 (타임아웃 포함)
      // 연결 해제된 네트워크 드라이브에서 블로킹 방지
      const exists = await pathExists(path);
      if (!exists) {
        log.debug(`자동 스캔 스킵: 경로 없음 (또는 응답 없음) — ${path}`);
        continue;
      }

      const checkStart = performance.now();
      const hasChanges = await hasLibraryChanges(path);
      log.info(
        `변경 감지 (${path}): ${hasChanges ? "변경 있음" : "변경 없음"} — ${(performance.now() - checkStart).toFixed(1)}ms`,
      );

      if (hasChanges) {
        const scanStart = performance.now();
        const result = await scanFolder(path);
        log.info(
          `스캔 완료 (${path}): +${result.addedCount} -${result.deletedCount} — ${(performance.now() - scanStart).toFixed(1)}ms`,
        );
        totalAdded += result.addedCount;
        totalDeleted += result.deletedCount;
        totalSkippedNonGame += result.skippedNonGameCount;
      }
    }

    // 변경 사항 있으면 마지막 갱신 시간 업데이트
    if (totalAdded > 0 || totalDeleted > 0) {
      await setLastRefreshedAt(new Date().toISOString());
    }

    const elapsed = performance.now() - startTime;
    log.info(
      `전체 완료: +${totalAdded} -${totalDeleted} — ${elapsed.toFixed(1)}ms`,
    );

    // 포커스 스캔에서는 안내하지 않으므로 알림은 호출하는 쪽에서 한다
    return {
      addedCount: totalAdded,
      deletedCount: totalDeleted,
      skippedNonGameCount: totalSkippedNonGame,
    };
  } finally {
    isAutoScanning = false;
  }
}
