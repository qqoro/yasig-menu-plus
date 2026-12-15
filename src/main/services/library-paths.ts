/**
 * 라이브러리 경로 관리 모듈
 *
 * library_paths 테이블 한 행이 경로 하나와 그 경로의 상태(비활성/오프라인/스캔 기록)를 담는다.
 * 경로 비교는 컬럼의 COLLATE NOCASE가 담당하므로 여기서 대소문자를 직접 다루지 않는다.
 * DB 에러는 그대로 던진다 — 빈 목록으로 대체하면 라이브러리가 사라진 것처럼 보이기 때문.
 */

import type { Knex } from "knex";
import { db } from "../db/db-manager.js";
import { resolvePathLexically } from "../lib/normalize-path.js";

/**
 * 라이브러리 스캔 정보
 */
export interface LibraryScanInfo {
  lastScannedAt: string; // 마지막 스캔 시간 (ISO 8601 형식)
  lastGameCount: number; // 마지막 스캔 시 게임 수
}

/**
 * 라이브러리 경로 한 행
 */
export interface LibraryPathRow {
  path: string;
  disabled: boolean;
  offline: boolean;
  lastScannedAt: string | null;
  lastGameCount: number | null;
}

interface LibraryPathDbRow {
  path: string;
  disabled: number;
  offline: number;
  lastScannedAt: string | null;
  lastGameCount: number | null;
}

const TABLE = "libraryPaths";

function toRow(row: LibraryPathDbRow): LibraryPathRow {
  return {
    path: row.path,
    disabled: Boolean(row.disabled),
    offline: Boolean(row.offline),
    lastScannedAt: row.lastScannedAt,
    lastGameCount: row.lastGameCount,
  };
}

/**
 * 전체 경로 목록 (추가 순서)
 */
export async function listLibraryPaths(): Promise<LibraryPathRow[]> {
  const rows: LibraryPathDbRow[] = await db(TABLE)
    .select("*")
    .orderByRaw("rowid");
  return rows.map(toRow);
}

export async function getLibraryPaths(): Promise<string[]> {
  return (await listLibraryPaths()).map((r) => r.path);
}

export async function getDisabledLibraryPaths(): Promise<string[]> {
  return (await listLibraryPaths())
    .filter((r) => r.disabled)
    .map((r) => r.path);
}

export async function getOfflineLibraryPaths(): Promise<string[]> {
  return (await listLibraryPaths()).filter((r) => r.offline).map((r) => r.path);
}

/**
 * 경로 추가 (호출부에서 정규화된 경로를 전달). 대소문자만 다른 경로가 이미 있으면 무시
 */
export async function addLibraryPath(normalizedPath: string): Promise<void> {
  await db(TABLE).insert({ path: normalizedPath }).onConflict("path").ignore();
}

/**
 * 경로 삭제 — 비활성·오프라인·스캔 기록도 행과 함께 사라진다
 */
export async function removeLibraryPath(
  normalizedPath: string,
  trx: Knex = db,
): Promise<void> {
  await trx(TABLE).where({ path: normalizedPath }).delete();
}

/**
 * 플래그 컬럼 토글. 미등록 경로면 에러
 * 읽기·쓰기를 UPDATE 한 문장으로 처리해, 연달아 두 번 눌러도 서로 덮어쓰지 않게 한다
 */
async function toggleFlag(
  inputPath: string,
  column: "disabled" | "offline",
): Promise<boolean> {
  const normalized = resolvePathLexically(inputPath);
  // raw SQL이라 snake_case 테이블명 그대로 사용
  const rows: Pick<LibraryPathDbRow, "disabled" | "offline">[] = await db.raw(
    `UPDATE library_paths SET ${column} = 1 - ${column} WHERE path = ? RETURNING ${column}`,
    [normalized],
  );
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error(`등록되지 않은 라이브러리 경로: ${normalized}`);
  }
  return Boolean(rows[0][column]);
}

/**
 * 비활성화 토글
 * @returns 토글 후 비활성화 여부
 */
export function toggleLibraryPathDisabled(inputPath: string): Promise<boolean> {
  return toggleFlag(inputPath, "disabled");
}

/**
 * 오프라인 토글
 * @returns 토글 후 오프라인 여부
 */
export function toggleLibraryPathOffline(inputPath: string): Promise<boolean> {
  return toggleFlag(inputPath, "offline");
}

/**
 * 모든 경로 일괄 활성화(true)/비활성화(false)
 * @returns 변경 후 비활성화된 경로 목록
 */
export async function setAllLibraryPathsDisabled(
  enabled: boolean,
): Promise<string[]> {
  await db(TABLE).update({ disabled: enabled ? 0 : 1 });
  return getDisabledLibraryPaths();
}

export async function getLibraryScanHistory(
  inputPath: string,
): Promise<LibraryScanInfo | undefined> {
  const row: LibraryPathDbRow | undefined = await db(TABLE)
    .where({ path: resolvePathLexically(inputPath) })
    .first();
  if (!row || row.lastScannedAt === null) return undefined;
  return {
    lastScannedAt: row.lastScannedAt,
    lastGameCount: row.lastGameCount ?? 0,
  };
}

/**
 * 스캔 기록이 있는 경로만, 키는 저장된 경로 표기
 */
export async function getAllLibraryScanHistory(): Promise<
  Record<string, LibraryScanInfo>
> {
  const history: Record<string, LibraryScanInfo> = {};
  for (const row of await listLibraryPaths()) {
    if (row.lastScannedAt === null) continue;
    history[row.path] = {
      lastScannedAt: row.lastScannedAt,
      lastGameCount: row.lastGameCount ?? 0,
    };
  }
  return history;
}

/**
 * 스캔 기록 갱신. 미등록 경로면 아무것도 하지 않는다
 */
export async function updateLibraryScanHistory(
  inputPath: string,
  gameCount: number,
): Promise<void> {
  await db(TABLE)
    .where({ path: resolvePathLexically(inputPath) })
    .update({
      lastScannedAt: new Date().toISOString(),
      lastGameCount: gameCount,
    });
}
