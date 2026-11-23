/**
 * 파일시스템 스캔 로직
 *
 * Worker Thread에서 import할 순수 파일시스템 스캔 로직.
 * DB 의존성 없이 fs 작업만 수행합니다.
 */

import { existsSync, readdirSync, statSync } from "fs";
import { join } from "path";
import { COMPRESS_FILE_TYPE } from "../constants.js";
import { hasExternalId } from "./external-id.js";

/**
 * 실행 가능한 파일 확장자
 * 웹 바로가기(.url)는 제외 — DLsite 등 다운로드 폴더에 딸려 오는 사이트 링크가 실행 파일로 잡혀
 * 음성/영상 폴더가 게임으로 등록되고 실행 시 사이트가 열림 (필요하면 실행 파일 수동 지정으로 선택)
 */
export const EXECUTABLE_EXTENSIONS = [".exe", ".lnk"];

/**
 * 스캔 제외 폴더명 (대소문자 무시)
 */
export const EXCLUDED_FOLDER_NAMES = new Set([
  // Windows 시스템
  "$recycle.bin",
  "system volume information",
  // 개발 도구
  "node_modules",
  "__pycache__",
  // 게임 재배포 패키지
  "_commonredist",
  "directx",
  "redist",
  // 임시/캐시
  "temp",
  "tmp",
  "cache",
  "logs",
]);

/**
 * 게임 후보 (폴더 또는 압축파일)
 */
export interface GameCandidate {
  path: string;
  name: string;
  isCompressFile: boolean;
  hasExecutable: boolean;
  mtimeMs?: number; // 경로의 mtime(ms) — 증분 스캔 판정용, stat 실패 시 undefined
}

/**
 * 폴더에 실행 파일이 있는지 확인
 */
export function hasExecutableFile(folderPath: string): boolean {
  try {
    const entries = readdirSync(folderPath, { withFileTypes: true });
    return entries.some(
      (entry) =>
        entry.isFile() &&
        EXECUTABLE_EXTENSIONS.some((ext) =>
          entry.name.toLowerCase().endsWith(ext),
        ),
    );
  } catch {
    return false;
  }
}

/**
 * 경로의 mtime(ms)을 조회 — 실패 시 undefined (증분 스캔에서 항상 재계산 대상이 됨)
 */
function getMtimeMs(path: string): number | undefined {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return undefined;
  }
}

/**
 * 단일 폴더를 스캔하여 게임 후보와 하위 폴더 목록 반환
 *
 * 폴더 하나가 깨져도 스캔 전체를 멈추지 않고 failed로 표시해 계속 진행한다.
 */
export function scanSingleFolder(folderPath: string): {
  candidates: GameCandidate[];
  subFolders: string[];
  failed: boolean;
} {
  const candidates: GameCandidate[] = [];
  const subFolders: string[] = [];

  if (!existsSync(folderPath)) {
    return { candidates, subFolders, failed: false };
  }

  try {
    const entries = readdirSync(folderPath, { withFileTypes: true });

    for (const entry of entries) {
      // 숨김 파일/폴더 제외
      if (entry.name.startsWith(".")) continue;

      const fullPath = join(folderPath, entry.name);

      // 압축파일 확인
      const isCompressFile = COMPRESS_FILE_TYPE.some((ext) =>
        entry.name.toLowerCase().endsWith(ext),
      );

      // 실행파일(.exe, .lnk) 확인
      const isExecutableFile =
        entry.isFile() &&
        EXECUTABLE_EXTENSIONS.some((ext) =>
          entry.name.toLowerCase().endsWith(ext),
        );

      if (entry.isDirectory()) {
        if (EXCLUDED_FOLDER_NAMES.has(entry.name.toLowerCase())) continue;
        const hasExecutable = hasExecutableFile(fullPath);

        if (hasExecutable) {
          candidates.push({
            path: fullPath,
            name: entry.name,
            isCompressFile: false,
            hasExecutable: true,
            mtimeMs: getMtimeMs(fullPath),
          });
        } else {
          // 실행파일 없으면 하위 폴더로 스캔 예약
          // (작품 코드 폴더도 하위 스캔을 먼저 진행, scanFolderRecursive에서 후처리)
          subFolders.push(fullPath);
        }
      } else if (isCompressFile) {
        // 압축파일은 게임 후보
        candidates.push({
          path: fullPath,
          name: entry.name,
          isCompressFile: true,
          hasExecutable: true,
          mtimeMs: getMtimeMs(fullPath),
        });
      } else if (isExecutableFile) {
        // 실행파일(.exe, .lnk)도 게임 후보
        candidates.push({
          path: fullPath,
          name: entry.name,
          isCompressFile: false,
          hasExecutable: true,
          mtimeMs: getMtimeMs(fullPath),
        });
      }
    }
  } catch (error) {
    // 접근 권한/잠긴 폴더 등. 스캔은 계속되므로 warn.
    console.warn(`폴더 스캔 실패: ${folderPath}`, error);
    return { candidates, subFolders, failed: true };
  }

  return { candidates, subFolders, failed: false };
}

/**
 * 설정이 꺼져 있으면 비게임 후보를 빼고 개수만 센다
 * (hasExecutable=false 후보는 비게임 후처리에서만 만들어진다)
 */
export function splitNonGameCandidates(
  candidates: GameCandidate[],
  enableNonGameContent: boolean,
): { candidates: GameCandidate[]; skippedNonGameCount: number } {
  if (enableNonGameContent) {
    return { candidates, skippedNonGameCount: 0 };
  }
  const games = candidates.filter((c) => c.hasExecutable);
  return {
    candidates: games,
    skippedNonGameCount: candidates.length - games.length,
  };
}

/**
 * 폴더를 재귀적으로 스캔하여 모든 게임 후보 수집
 */
export function scanFolderRecursive(
  startPath: string,
  maxDepth: number,
  enableNonGameContent = false,
): GameCandidate[] {
  const allCandidates: GameCandidate[] = [];
  // 작품 코드 폴더 후보: 하위 스캔 후 게임이 없으면 비게임 콘텐츠로 등록
  const codeFolders: string[] = [];
  const queue: Array<{ path: string; depth: number }> = [
    { path: startPath, depth: 0 },
  ];

  // 폴더 단위 로그는 배치 규모에서 폭발하므로 집계만 하고 끝에 한 줄로 남긴다
  const startedAt = Date.now();
  let scannedCount = 0;
  let failedCount = 0;
  let depthSkipped = 0;

  while (queue.length > 0) {
    const { path: currentPath, depth } = queue.shift()!;

    // 최대 깊이 초과 시 스킵
    if (depth > maxDepth) {
      // 깊은 라이브러리에서는 수천 줄이 나올 수 있어 debug로만 남긴다
      console.debug(`최대 깊이 초과로 스킵: ${currentPath}`);
      depthSkipped++;
      continue;
    }

    const { candidates, subFolders, failed } = scanSingleFolder(currentPath);
    scannedCount++;
    if (failed) {
      failedCount++;
    }

    // 게임 후보 수집
    allCandidates.push(...candidates);

    // 하위 폴더를 큐에 추가 + 작품 코드 폴더 기록
    for (const subFolder of subFolders) {
      queue.push({ path: subFolder, depth: depth + 1 });

      if (enableNonGameContent) {
        // 상위 폴더 코드로 하위 폴더까지 등록되지 않도록 폴더명만 본다
        const folderName = subFolder.split(/[\\/]/).pop() || "";
        if (hasExternalId(folderName)) {
          codeFolders.push(subFolder);
        }
      }
    }
  }

  // 비게임 콘텐츠 후처리: 하위에 게임 후보가 없는 작품 코드 폴더만 등록
  // 깊은 폴더부터 처리하여 중첩 코드 폴더를 올바르게 판별
  // 모든 스캔이 이 단계를 거치므로 후보마다 전체를 훑지 않도록 상위 경로를 미리 모은다
  if (enableNonGameContent) {
    const ancestorPaths = new Set<string>();
    const addAncestors = (path: string) => {
      for (let i = path.length - 1; i > 0; i--) {
        if (path[i] === "/" || path[i] === "\\") {
          ancestorPaths.add(path.slice(0, i));
        }
      }
    };
    for (const c of allCandidates) addAncestors(c.path);

    codeFolders.sort((a, b) => b.length - a.length);
    for (const codeFolder of codeFolders) {
      if (ancestorPaths.has(codeFolder)) continue;
      allCandidates.push({
        path: codeFolder,
        name: codeFolder.split(/[\\/]/).pop() || "",
        isCompressFile: false,
        hasExecutable: false,
        mtimeMs: getMtimeMs(codeFolder),
      });
      // 중첩된 바깥 코드 폴더가 이 폴더를 하위 후보로 보게 한다
      addAncestors(codeFolder);
    }
  }

  console.info(
    `스캔 완료: ${startPath} — 폴더 ${scannedCount}개, 후보 ${allCandidates.length}개, 실패 ${failedCount}개, 깊이 초과 ${depthSkipped}개 (${Date.now() - startedAt}ms)`,
  );

  return allCandidates;
}
