/**
 * 게임 실행, 토글, 실행 제외 목록, 원본 사이트 열기 핸들러
 *
 * - 게임 실행 (프로세스 모니터링 포함)
 * - 즐겨찾기/숨김/클리어 토글
 * - 배치 토글
 * - 실행 제외 목록 관리
 * - 실행 파일 경로 직접 지정
 * - 원본 사이트 열기
 */

import { spawn } from "child_process";
import { readdir, access } from "fs/promises";
import { extname, join } from "path";
import type { IpcMainInvokeEvent } from "electron";
import { shell } from "electron";
import { db } from "../db/db-manager.js";
import type { IpcMainEventMap, IpcRendererEventMap } from "../events.js";
import { processMonitor } from "../services/ProcessMonitor.js";
import { getOrCreateUserGameData } from "../services/user-game-data.js";
import {
  addExcludedExecutable,
  getExcludedExecutables as getExcludedExecutablesFromStore,
  getMediaPlayerSettings,
  removeExcludedExecutable,
} from "../store.js";
import { getOfflineLibraryPaths } from "../services/library-paths.js";
import { validateDirectoryPath, validatePath } from "../utils/validator.js";
import { wrapIpcHandler } from "../utils/ipc-wrapper.js";
import { createLogger } from "../utils/logger.js";
import { findExecutables, selectBestExecutable } from "./home-scan.js";

const log = createLogger("GameLaunch");

const AUDIO_EXTENSIONS = [".mp3", ".wav", ".flac", ".ogg", ".m4a"];
const VIDEO_EXTENSIONS = [".mp4", ".avi", ".mkv", ".wmv"];
const MEDIA_EXTENSIONS = [...AUDIO_EXTENSIONS, ...VIDEO_EXTENSIONS];

/**
 * 경로 존재 여부 확인 (async)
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
 * 폴더를 재귀 탐색하여 상대 경로 기준 사전순 첫 번째 미디어 파일 반환
 */
async function findFirstMediaFile(folderPath: string): Promise<string | null> {
  const mediaFiles: string[] = [];

  async function traverse(currentPath: string): Promise<void> {
    try {
      const entries = await readdir(currentPath, { withFileTypes: true });
      const sorted = [...entries].sort((a, b) => a.name.localeCompare(b.name));

      for (const entry of sorted) {
        if (entry.name.startsWith(".")) continue;
        const fullPath = join(currentPath, entry.name);

        if (entry.isFile()) {
          const ext = extname(entry.name).toLowerCase();
          if (MEDIA_EXTENSIONS.includes(ext)) {
            mediaFiles.push(fullPath);
            return;
          }
        } else if (entry.isDirectory()) {
          await traverse(fullPath);
          if (mediaFiles.length > 0) return;
        }
      }
    } catch {
      // 접근 불가 폴더 무시
    }
  }

  await traverse(folderPath);
  return mediaFiles[0] ?? null;
}

/**
 * 미디어 파일이 오디오인지 확인
 */
function isAudioFile(filePath: string): boolean {
  return AUDIO_EXTENSIONS.includes(extname(filePath).toLowerCase());
}

/** 실행 요청을 처리 중인 게임 (검사와 세션 등록 사이의 await 동안 연타로 두 번 뜨는 것 방지) */
const launchingPaths = new Set<string>();

/**
 * 실행 중인 게임이면 거부
 * @throws {Error} 플레이 타임을 추적 중이거나 실행 요청을 처리 중인 게임인 경우
 */
export function assertNotRunning(path: string): void {
  if (launchingPaths.has(path) || processMonitor.hasActiveSession(path)) {
    throw new Error("이미 실행 중인 게임입니다.");
  }
}

/**
 * 실행 예약을 잡은 채로 fn 실행
 *
 * 검사 직후 동기적으로 예약해야 사이에 끼어든 두 번째 요청이 검사를 통과하지 못한다.
 */
export async function withLaunchReservation<T>(
  path: string,
  fn: () => Promise<T>,
): Promise<T> {
  assertNotRunning(path);
  launchingPaths.add(path);
  try {
    return await fn();
  } finally {
    launchingPaths.delete(path);
  }
}

export function executeGameLaunch(
  path: string,
  isCheatMode = false,
): Promise<IpcMainEventMap["gamePlayed"]> {
  return withLaunchReservation(path, () => launchGame(path, isCheatMode));
}

/**
 * 게임 실행 공통 로직 (playGame / playGameWithCheat 공유)
 *
 * 호출자가 withLaunchReservation으로 예약을 잡은 상태여야 한다.
 */
export async function launchGame(
  path: string,
  isCheatMode = false,
): Promise<IpcMainEventMap["gamePlayed"]> {
  log.info(`게임 실행 요청: ${path}${isCheatMode ? " (치트 모드)" : ""}`);

  // 오프라인 경로 안내: 경로가 존재하지 않고 오프라인 경로인 경우 친화적 메시지
  if (!(await pathExists(path))) {
    const offlinePaths = await getOfflineLibraryPaths();
    const game = await db("games").where("path", path).select("source").first();
    if (
      game &&
      offlinePaths.some((p) => p.toLowerCase() === game.source.toLowerCase())
    ) {
      log.warn(`오프라인 드라이브의 게임: ${path} (source: ${game.source})`);
      throw new Error("이 게임이 있는 드라이브가 연결되지 않았습니다");
    }
  }

  // 경로 유효성 검증
  await validatePath(path, { mustExist: true });

  // DB에서 게임 정보 조회
  const game = await db("games").where("path", path).first();
  if (!game) {
    throw new Error("게임을 찾을 수 없습니다.");
  }

  const isCompressFile = Boolean(game.isCompressFile);
  const isShortcutFile = path.toLowerCase().endsWith(".lnk");
  let executablePath: string | null = null;

  // 압축파일이거나 바로가기 파일인 경우 파일 자체를 실행
  if (isCompressFile || isShortcutFile) {
    executablePath = path;
    log.debug(
      `실행 대상 결정: 파일 자체 (${isCompressFile ? "압축" : "바로가기"})`,
    );
  } else if (game.executablePath) {
    // 직접 지정한 실행 파일이 있으면 사용
    executablePath = game.executablePath;
    log.debug(`실행 대상 결정: 사용자 지정 경로 ${executablePath}`);
  } else {
    // 폴더에서 실행 파일 찾기
    const executables = await findExecutables(path);
    executablePath = selectBestExecutable(executables);
    log.debug(
      `실행 대상 결정: 자동 탐색 (후보 ${executables.length}개 → ${executablePath ?? "없음"})`,
    );
  }

  // 종료를 감지할 세션이 없으면 치트 파일을 되돌릴 시점도 없다
  if (isCheatMode) {
    if (!executablePath) {
      throw new Error("실행 파일을 찾을 수 없습니다.");
    }
    if (!processMonitor.isExeFile(executablePath)) {
      throw new Error(
        "치트 모드는 .exe 실행 파일로만 실행할 수 있습니다. 바로가기 등은 일반 실행을 이용해 주세요.",
      );
    }
  }

  if (!executablePath) {
    // 미디어 재생 fallback
    const mediaFile = await findFirstMediaFile(path);
    if (!mediaFile) {
      log.warn(`실행 파일도 미디어 파일도 없음: ${path}`);
      throw new Error("실행 파일을 찾을 수 없습니다.");
    }
    log.info(`실행 파일이 없어 미디어 재생으로 대체: ${mediaFile}`);

    const playerSettings = await getMediaPlayerSettings();
    const isAudio = isAudioFile(mediaFile);
    const playerPath = isAudio
      ? playerSettings.audioPlayerPath
      : playerSettings.videoPlayerPath;

    if (playerPath && (await pathExists(playerPath))) {
      spawn(playerPath, [mediaFile], {
        detached: true,
        stdio: "ignore",
      }).unref();
    } else {
      const openResult = await shell.openPath(mediaFile);
      if (openResult) {
        log.error(`미디어 파일 열기 실패: ${mediaFile} — ${openResult}`);
        throw new Error(`미디어 파일을 열 수 없습니다: ${openResult}`);
      }
    }

    // lastPlayedAt 업데이트
    const userGameDataId = await getOrCreateUserGameData(path);
    await db("userGameData").where("id", userGameDataId).update({
      lastPlayedAt: new Date(),
    });
    await db("games").where("path", path).update({ updatedAt: new Date() });

    return { executablePath: mediaFile };
  }

  // .exe 파일인 경우 ProcessMonitor로 실행 (플레이 타임 추적)
  if (processMonitor.isExeFile(executablePath)) {
    const started = await processMonitor.startSession(
      path,
      executablePath,
      isCheatMode,
    );
    if (started) {
      log.info(`게임 실행 (플레이 타임 추적): ${executablePath}`);
      return { executablePath };
    }
    if (isCheatMode) {
      throw new Error(
        "치트 모드로 게임을 실행하지 못했습니다. 일반 실행으로 시도해 주세요.",
      );
    }
    // 관리자 권한이 필요한 exe는 spawn이 EACCES로 실패하므로 셸 실행(UAC 표시)으로 대체
    log.warn(`프로세스 모니터 시작 실패, 셸 실행으로 대체: ${executablePath}`);
  }

  // 게임 실행 (shell.openPath 사용)
  const openResult = await shell.openPath(executablePath);
  if (openResult) {
    log.error(`게임 실행 실패: ${executablePath} — ${openResult}`);
    throw new Error(`게임을 실행할 수 없습니다: ${openResult}`);
  }

  // 마지막 플레이 시간 업데이트 (.exe가 아니거나 spawn 실패 시)
  const userGameDataId = await getOrCreateUserGameData(path);
  await db("userGameData").where("id", userGameDataId).update({
    lastPlayedAt: new Date(),
  });
  await db("games").where("path", path).update({ updatedAt: new Date() });

  log.info(`게임 실행 (셸): ${executablePath}`);
  return { executablePath };
}

/**
 * 게임 실행 핸들러
 */
export const playGameHandler = wrapIpcHandler(
  "playGame",
  async (
    _event: IpcMainInvokeEvent,
    payload: IpcRendererEventMap["playGame"],
  ): Promise<IpcMainEventMap["gamePlayed"]> => {
    return executeGameLaunch(payload.path);
  },
);

/**
 * 게임 토글 핸들러 (즐겨찾기/숨김/클리어)
 */
export async function toggleGameHandler(
  _event: IpcMainInvokeEvent,
  payload: { path: string },
  field: "is_favorite" | "is_hidden" | "is_clear",
): Promise<IpcMainEventMap["gameToggled"]> {
  const { path } = payload;

  if (field === "is_hidden") {
    // isHidden은 games 테이블에 유지
    const game = await db("games")
      .where("path", path)
      .select("path", "isHidden")
      .first();
    if (!game) throw new Error("게임을 찾을 수 없습니다.");
    const newValue = !(game.isHidden === 1);
    await db("games")
      .where("path", path)
      .update({
        isHidden: newValue ? 1 : 0,
        updatedAt: new Date(),
      });
    return { path, field, value: newValue };
  }

  // isFavorite, isClear → user_game_data
  const userGameDataId = await getOrCreateUserGameData(path);
  const userData = await db("userGameData").where("id", userGameDataId).first();

  const fieldMap = {
    is_favorite: "isFavorite" as const,
    is_clear: "isClear" as const,
  };
  const camelField = fieldMap[field as "is_favorite" | "is_clear"];
  const currentValue = userData?.[camelField] === 1;
  const newValue = !currentValue;

  await db("userGameData")
    .where("id", userGameDataId)
    .update({
      [camelField]: newValue ? 1 : 0,
    });

  return { path, field, value: newValue };
}

/**
 * 게임 배치 토글 핸들러 (여러 게임 일괄 즐겨찾기/숨김/클리어)
 */
export async function batchToggleGamesHandler(
  _event: IpcMainInvokeEvent,
  payload: IpcRendererEventMap["batchToggleGames"],
): Promise<IpcMainEventMap["batchToggled"]> {
  const { paths, field, value } = payload;

  if (paths.length === 0) {
    return { field, updatedCount: 0 };
  }

  if (field === "is_hidden") {
    // isHidden은 games 테이블
    const updatedCount = await db("games")
      .whereIn("path", paths)
      .update({
        isHidden: value ? 1 : 0,
        updatedAt: new Date(),
      });
    log.info(`배치 토글 ${field}=${value}: ${updatedCount}/${paths.length}개`);
    return { field, updatedCount };
  }

  // isFavorite, isClear → user_game_data
  const fieldMap = {
    is_favorite: "isFavorite" as const,
    is_clear: "isClear" as const,
  };
  const camelField = fieldMap[field as "is_favorite" | "is_clear"];

  // 각 게임의 userGameData를 생성/확보
  const userGameDataIds: number[] = [];
  for (const path of paths) {
    const id = await getOrCreateUserGameData(path);
    userGameDataIds.push(id);
  }

  const updatedCount = await db("userGameData")
    .whereIn("id", userGameDataIds)
    .update({
      [camelField]: value ? 1 : 0,
    });

  log.info(`배치 토글 ${field}=${value}: ${updatedCount}/${paths.length}개`);
  return { field, updatedCount };
}

/**
 * 실행 제외 목록 조회 핸들러
 */
export async function getExcludedExecutablesHandler(
  _event: IpcMainInvokeEvent,
  _payload: IpcRendererEventMap["getExcludedExecutables"],
): Promise<IpcMainEventMap["excludedExecutables"]> {
  const executables = await getExcludedExecutablesFromStore();
  return { executables };
}

/**
 * 실행 제외 항목은 파일명만 저장한다 (경로가 섞여 들어와도 정규화)
 */
export function toExecutableFileName(executable: string): string {
  return executable.split(/[/\\]/).pop() || executable;
}

/**
 * 실행 제외 목록에 추가 핸들러
 */
export async function addExcludedExecutableHandler(
  _event: IpcMainInvokeEvent,
  payload: IpcRendererEventMap["addExcludedExecutable"],
): Promise<IpcMainEventMap["excludedExecutableAdded"]> {
  const { executable } = payload;

  const fileName = toExecutableFileName(executable);

  await addExcludedExecutable(fileName);
  return { executable: fileName };
}

/**
 * 실행 제외 목록에서 제거 핸들러
 */
export async function removeExcludedExecutableHandler(
  _event: IpcMainInvokeEvent,
  payload: IpcRendererEventMap["removeExcludedExecutable"],
): Promise<IpcMainEventMap["excludedExecutableRemoved"]> {
  const { executable } = payload;
  await removeExcludedExecutable(executable);
  return { executable };
}

/**
 * 실행 파일 경로 직접 지정 (IPC와 MCP가 공유)
 */
export async function setExecutablePath(
  path: string,
  executablePath: string,
): Promise<IpcMainEventMap["executablePathSet"]> {
  // 경로 유효성 검증
  await validateDirectoryPath(path);

  // 게임 존재 확인
  const game = await db("games").where("path", path).first();
  if (!game) {
    throw new Error("게임을 찾을 수 없습니다.");
  }

  // 실행 파일 경로 업데이트
  await db("games").where("path", path).update({
    executablePath,
    updatedAt: new Date(),
  });

  log.info(`실행 파일 경로 지정: ${path} → ${executablePath}`);
  return { path, executablePath };
}

/**
 * 실행 파일 경로 직접 지정 핸들러
 */
export async function setExecutablePathHandler(
  _event: IpcMainInvokeEvent,
  payload: IpcRendererEventMap["setExecutablePath"],
): Promise<IpcMainEventMap["executablePathSet"]> {
  return setExecutablePath(payload.path, payload.executablePath);
}

/**
 * 원본 사이트 열기 핸들러
 */
export async function openOriginalSiteHandler(
  _event: IpcMainInvokeEvent,
  payload: IpcRendererEventMap["openOriginalSite"],
): Promise<void> {
  const { path } = payload;

  // DB에서 게임 정보 조회
  const game = await db("games")
    .select("provider", "externalId")
    .where({ path })
    .first();

  if (!game?.provider || !game?.externalId) {
    throw new Error("원본 사이트 정보가 없습니다.");
  }

  // getCollectorUrl 함수를 사용하여 URL 생성
  const { getCollectorUrl } = await import("../collectors/registry.js");
  const url = getCollectorUrl(game.provider, game.externalId);
  if (!url) {
    throw new Error("원본 사이트 URL을 생성할 수 없습니다.");
  }

  shell.openExternal(url);
}
