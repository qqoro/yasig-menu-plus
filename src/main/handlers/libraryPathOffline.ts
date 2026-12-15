/**
 * 라이브러리 경로 오프라인 토글 핸들러
 */

import type { IpcMainInvokeEvent } from "electron";
import { resolvePathLexically } from "../lib/normalize-path.js";
import {
  getOfflineLibraryPaths,
  toggleLibraryPathOffline,
} from "../services/library-paths.js";

/**
 * 오프라인 라이브러리 경로 목록 조회 핸들러
 */
export async function getOfflineLibraryPathsHandler(
  _event: IpcMainInvokeEvent,
): Promise<{ paths: string[] }> {
  const paths = await getOfflineLibraryPaths();
  return { paths };
}

/**
 * 라이브러리 경로 오프라인 토글 핸들러
 */
export async function toggleLibraryPathOfflineHandler(
  _event: IpcMainInvokeEvent,
  { path }: { path: string },
): Promise<{ path: string; isOffline: boolean }> {
  const normalizedPath = resolvePathLexically(path);
  const isOffline = await toggleLibraryPathOffline(normalizedPath);
  return { path: normalizedPath, isOffline };
}
