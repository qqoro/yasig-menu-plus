import type { IpcMainInvokeEvent } from "electron";
import { readdir, stat, unlink, readFile, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { db } from "../db/db-manager.js";
import type { IpcMainEventMap, IpcRendererEventMap } from "../events.js";
import {
  copyImage,
  downloadImage,
  getThumbnailDir,
  optimizeImage,
} from "../utils/downloader.js";
import { toAbsolutePath, toRelativePath } from "../utils/image-path.js";
import { isJobRunning } from "../services/job-registry.js";
import { requireGame } from "../utils/require-game.js";
import { createLogger } from "../utils/logger.js";
import { isSingleCollectRunning } from "./collector.js";
import { deleteImageFileIfUnused } from "./gameImages.js";

const log = createLogger("Thumbnail");

/** thumbnails 폴더는 첫 다운로드 때 생기므로, 없으면 빈 폴더로 본다 */
async function readThumbnailDir(dir: string): Promise<string[]> {
  try {
    return await readdir(dir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

/**
 * 썸네일 다운로드 핸들러
 */
export async function downloadThumbnailHandler(
  _event: IpcMainInvokeEvent,
  payload: IpcRendererEventMap["downloadThumbnail"],
): Promise<IpcMainEventMap["thumbnailDone"]> {
  const { gamePath, url } = payload;

  // 등록된 게임인지 확인
  await requireGame(gamePath);

  // 고유 이름으로 저장: 순번 파일(캐러셀 0번 이미지)을 덮어쓰지 않도록
  const filePath = await downloadImage(url, gamePath, "unique");
  const game = await db("games").where("path", gamePath).first("thumbnail");

  // DB 업데이트 (수동 수정 표시)
  await db("games")
    .where("path", gamePath)
    .update({ thumbnail: filePath, isLoadedInfo: true });

  if (game?.thumbnail) {
    await deleteImageFileIfUnused(game.thumbnail);
  }

  return { gamePath, thumbnailPath: filePath };
}

/**
 * 썸네일 삭제 핸들러
 */
export async function deleteThumbnailHandler(
  _event: IpcMainInvokeEvent,
  payload: IpcRendererEventMap["deleteThumbnail"],
): Promise<void> {
  const { gamePath } = payload;

  // 등록된 게임인지 확인
  await requireGame(gamePath);

  // DB에서 썸네일 경로 조회
  const game = await db("games").where("path", gamePath).first();

  // DB 업데이트
  await db("games").where("path", gamePath).update({ thumbnail: null });

  // 캐러셀 이미지와 같은 파일일 수 있으므로 참조가 없을 때만 삭제
  if (game?.thumbnail) {
    await deleteImageFileIfUnused(game.thumbnail);
  }
}

/**
 * 사용하지 않는 썸네일 삭제 핸들러
 */
export async function cleanUnusedThumbnailsHandler(
  _event: IpcMainInvokeEvent,
  _payload: IpcRendererEventMap["cleanUnusedThumbnails"],
): Promise<IpcMainEventMap["unusedThumbnailsCleaned"]> {
  // 수집은 이미지 파일을 먼저 쓰고 DB는 나중에 커밋해, 미커밋 파일이 '미참조'로 지워진다
  if (isJobRunning() || isSingleCollectRunning()) {
    throw new Error(
      "정보 수집이 진행 중입니다. 수집이 끝난 뒤 다시 시도해 주세요.",
    );
  }

  const thumbnailDir = getThumbnailDir();

  // 1. thumbnails 폴더의 모든 파일 가져오기
  const files = await readThumbnailDir(thumbnailDir);

  // 2. DB에서 사용 중인 썸네일 경로 가져오기
  const gameThumbnails = await db("games")
    .whereNotNull("thumbnail")
    .pluck("thumbnail")
    .select();

  // 3. game_images 테이블에서 사용 중인 이미지 경로도 가져오기
  const gameImages = await db("gameImages")
    .whereNotNull("path")
    .pluck("path")
    .select();

  // 4. DB에 있는 경로에서 파일명만 추출 (절대 경로로 변환)
  const nonNullThumbnails: string[] = gameThumbnails
    .filter((path: unknown): path is string => path !== null)
    .map((path: string) => toAbsolutePath(path) ?? path);
  const nonNullImages: string[] = gameImages
    .filter((path: unknown): path is string => path !== null)
    .map((path: string) => toAbsolutePath(path) ?? path);

  const usedFilenames = new Set([
    ...nonNullThumbnails.map((path: string) => basename(path)),
    ...nonNullImages.map((path: string) => basename(path)),
  ]);

  // 5. 사용하지 않는 파일 찾아 삭제
  let deletedCount = 0;
  let freedSpace = 0;

  for (const file of files) {
    if (!usedFilenames.has(file)) {
      const filePath = join(thumbnailDir, file);
      const stats = await stat(filePath);
      await unlink(filePath);
      deletedCount++;
      freedSpace += stats.size;
    }
  }

  return { deletedCount, freedSpace };
}

// 지원하는 이미지 확장자 (우선순위 순)
const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"];

/**
 * 이전 버전 썸네일 마이그레이션 핸들러
 */
export async function migrateThumbnailsHandler(
  _event: IpcMainInvokeEvent,
  payload: IpcRendererEventMap["migrateThumbnails"],
): Promise<IpcMainEventMap["thumbnailsMigrated"]> {
  const { sourceFolder } = payload;

  // sourceFolder 유효성 검증 (폴더인지 확인)
  try {
    const stats = await stat(sourceFolder);
    if (!stats.isDirectory()) {
      throw new Error("선택한 경로가 폴더가 아닙니다.");
    }
  } catch (error) {
    log.error("폴더 접근 실패:", sourceFolder, error);
    throw new Error("폴더에 접근할 수 없습니다.");
  }

  // 폴더 내 파일 목록 읽기
  const files = await readdir(sourceFolder);

  // 이미지 파일만 필터링
  const imageFiles = files.filter((file) => {
    const ext = extname(file).toLowerCase();
    return IMAGE_EXTENSIONS.includes(ext);
  });

  // 파일명(확장자 제외)으로 그룹핑 - 대소문자 무시
  const fileGroups = new Map<string, string[]>();
  for (const file of imageFiles) {
    const nameWithoutExt = basename(file, extname(file)).toLowerCase();
    const group = fileGroups.get(nameWithoutExt) || [];
    group.push(file);
    fileGroups.set(nameWithoutExt, group);
  }

  // 각 그룹에서 우선순위에 따라 하나 선택
  const selectedFiles = new Map<string, string>();
  for (const [name, groupFiles] of fileGroups) {
    // 우선순위 순으로 정렬된 첫 번째 매칭 선택
    for (const ext of IMAGE_EXTENSIONS) {
      const match = groupFiles.find((f) => extname(f).toLowerCase() === ext);
      if (match) {
        selectedFiles.set(name, join(sourceFolder, match));
        break;
      }
    }
  }

  let successCount = 0;
  let skipCount = 0;
  let failCount = 0;

  // DB에서 모든 게임 조회 (originalTitle 기준 매칭)
  const games = await db("games")
    .select("path", "originalTitle", "thumbnail")
    .whereNotNull("originalTitle");

  // originalTitle → game 매핑 (대소문자 무시, 파일이면 확장자 제거)
  const gameEntries = await Promise.all(
    games.map(async (game) => {
      let title = game.originalTitle ?? "";
      try {
        const stats = await stat(game.path);
        if (stats.isFile()) {
          title = basename(title, extname(title));
        }
      } catch {
        // 경로 접근 불가 시 원본 그대로 사용
      }
      return {
        key: title.toLowerCase(),
        path: game.path,
        thumbnail: game.thumbnail,
      };
    }),
  );
  const gameMap = new Map<string, { path: string; thumbnail: string | null }>();
  for (const entry of gameEntries) {
    if (entry.key) {
      gameMap.set(entry.key, { path: entry.path, thumbnail: entry.thumbnail });
    }
  }

  log.info(`DB에서 ${gameMap.size}개 게임 로드됨`);

  // 마이그레이션 수행
  for (const [nameWithoutExt, sourcePath] of selectedFiles) {
    const game = gameMap.get(nameWithoutExt.toLowerCase());

    if (!game) {
      log.debug(`매칭 실패: ${nameWithoutExt}`);
      failCount++;
      continue;
    }

    try {
      // 파일 복사
      const destPath = await copyImage(sourcePath, game.path);

      // DB 업데이트
      await db("games")
        .where("path", game.path)
        .update({ thumbnail: destPath });

      successCount++;
    } catch (error) {
      log.error(`복사 실패: ${nameWithoutExt}`, error);
      failCount++;
    }
  }

  log.info(
    `완료: 성공 ${successCount}, 건너뜀 ${skipCount}, 실패 ${failCount}`,
  );

  return { successCount, skipCount, failCount };
}

/**
 * 기존 이미지를 WebP로 일괄 변환
 */
export async function convertImagesToWebpHandler(
  _event: IpcMainInvokeEvent,
  _payload: IpcRendererEventMap["convertImagesToWebp"],
): Promise<IpcMainEventMap["imagesConvertedToWebp"]> {
  const thumbnailDir = getThumbnailDir();
  const files = await readThumbnailDir(thumbnailDir);

  // 변환 대상 파일 필터링 (jpg, jpeg, png, bmp)
  const targetExtensions = [".jpg", ".jpeg", ".png", ".bmp"];
  const targetFiles = files.filter((f) =>
    targetExtensions.includes(extname(f).toLowerCase()),
  );

  let converted = 0;
  let failed = 0;
  let freedBytes = 0;

  for (const file of targetFiles) {
    const sourcePath = join(thumbnailDir, file);
    const destPath = sourcePath.replace(/\.[^.]+$/, ".webp");

    try {
      const beforeStat = await stat(sourcePath);
      const buffer = await readFile(sourcePath);
      const optimized = await optimizeImage(buffer);
      await writeFile(destPath, optimized);
      const afterStat = await stat(destPath);

      // 원본 삭제
      await unlink(sourcePath);

      // DB 경로 업데이트 (games 테이블) - 상대 경로로 저장
      const relativeSource = toRelativePath(sourcePath) ?? sourcePath;
      const relativeDest = toRelativePath(destPath) ?? destPath;

      await db("games")
        .where("thumbnail", relativeSource)
        .update({ thumbnail: relativeDest });

      // DB 경로 업데이트 (gameImages 테이블) - 상대 경로로 저장
      await db("gameImages")
        .where("path", relativeSource)
        .update({ path: relativeDest });

      freedBytes += beforeStat.size - afterStat.size;
      converted++;
    } catch (error) {
      log.error(`WebP 변환 실패: ${file}`, error);
      failed++;
    }
  }

  log.info(
    `WebP 변환 완료: 변환 ${converted}, 실패 ${failed}, 절약 ${freedBytes} bytes`,
  );

  return { total: targetFiles.length, converted, failed, freedBytes };
}
