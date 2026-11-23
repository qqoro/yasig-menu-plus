/**
 * 기존 settings.json(electron-store) → DB 1회 이전
 *
 * - 완료 여부는 settings 테이블의 "settingsImportedAt" 행으로 판단한다
 *   ("테이블이 비었는지"로 판단하면, 이전 실패 후 사용자가 경로를 새로 추가했을 때 영영 이전하지 못한다)
 * - 항목 하나가 실패해도 로그만 남기고 계속한다. 이전 실패로 앱 시작을 막지 않는다
 * - 모든 쓰기는 upsert/ignore라 도중에 죽고 재실행돼도 같은 결과가 된다
 */

import { existsSync, readFileSync, renameSync } from "fs";
import { join } from "path";
import { db } from "../db/db-manager.js";
import { normalizePath } from "../lib/normalize-path.js";
import { SETTINGS_KEYS, setSetting } from "../store.js";
import { createLogger } from "../utils/logger.js";

const log = createLogger("SettingsImport");

const IMPORTED_MARKER_KEY = "settingsImportedAt";
const LIBRARY_TABLE = "libraryPaths";

/**
 * 옛 도움말 섹션 ID → 카드 ID 매핑 (viewedHelpSections → viewedHelpCards)
 */
const HELP_SECTION_TO_CARDS: Record<string, string[]> = {
  "getting-started": [
    "getting-started--library-path",
    "getting-started--first-scan",
    "getting-started--folder-structure",
    "getting-started--auto-collect",
  ],
  "game-management": [
    "game-management--launch",
    "game-management--status-toggle",
    "game-management--multi-select",
    "game-management--sort",
  ],
  collectors: [
    "collectors--auto-rules",
    "collectors--manual-refresh",
    "collectors--collect-results",
  ],
  "search-filter": [
    "search-filter--basic-search",
    "search-filter--special-query",
    "search-filter--autocomplete",
    "search-filter--exclude-search",
    "search-filter--filter-panel",
  ],
  "image-carousel": [
    "image-carousel--open",
    "image-carousel--navigation",
    "image-carousel--add-delete",
  ],
  "game-detail": [
    "game-detail--open",
    "game-detail--metadata-edit",
    "game-detail--tags",
    "game-detail--rating",
    "game-detail--thumbnail",
  ],
  "special-features": [
    "special-features--rpg-cheat",
    "special-features--offline-library",
    "special-features--random-select",
    "special-features--zoom-level",
    "special-features--play-time",
  ],
  dashboard: ["dashboard--overview", "dashboard--duplicates"],
  settings: [
    "settings--theme",
    "settings--translation",
    "settings--excluded-exe",
    "settings--auto-update",
    "settings--debug-export",
  ],
  shortcuts: ["shortcuts--keyboard", "shortcuts--mouse"],
};

type LegacySettings = Record<string, unknown>;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function isImported(): Promise<boolean> {
  return !!(await db("settings").where({ key: IMPORTED_MARKER_KEY }).first());
}

async function markImported(): Promise<void> {
  await db("settings")
    .insert({
      key: IMPORTED_MARKER_KEY,
      value: JSON.stringify(new Date().toISOString()),
    })
    .onConflict("key")
    .merge();
}

function renameQuietly(from: string, to: string): void {
  try {
    renameSync(from, to);
  } catch (error) {
    log.warn(`파일 이름 변경 실패: ${from} → ${to}`, error);
  }
}

/**
 * 일반 설정 이전 (StoreSchema 키만, 키마다 독립)
 */
async function importGeneralSettings(raw: LegacySettings): Promise<void> {
  for (const key of SETTINGS_KEYS) {
    const value = raw[key];
    if (value === undefined) continue;
    try {
      await setSetting(key, value as never);
    } catch (error) {
      log.warn(`설정 이전 실패, 기본값 사용: ${key}`, error);
    }
  }

  // 옛 섹션 기반 도움말 조회 이력 → 카드 기반
  const cards = raw.viewedHelpCards;
  const sections = raw.viewedHelpSections;
  const hasCards = Array.isArray(cards) && cards.length > 0;
  if (!hasCards && Array.isArray(sections) && sections.length > 0) {
    const cardIds = sections.flatMap((id) =>
      typeof id === "string" ? (HELP_SECTION_TO_CARDS[id] ?? []) : [],
    );
    try {
      await setSetting("viewedHelpCards", cardIds);
    } catch (error) {
      log.warn("도움말 조회 이력 이전 실패", error);
    }
  }
}

/**
 * 배열 키의 문자열 항목만 정규화해서 돌려준다. 배열이 아니면 키째 건너뜀
 */
function normalizedPathsOf(raw: LegacySettings, key: string): string[] {
  const value = raw[key];
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    log.warn(`배열이 아니어서 건너뜀: ${key}`);
    return [];
  }
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") {
      log.warn(`문자열이 아닌 경로 항목 건너뜀: ${key}`, item);
      continue;
    }
    try {
      result.push(normalizePath(item));
    } catch (error) {
      log.warn(`경로 정규화 실패, 건너뜀: ${item}`, error);
    }
  }
  return result;
}

async function setFlag(paths: string[], column: "disabled" | "offline") {
  for (const path of paths) {
    try {
      // COLLATE NOCASE라 표기가 달라도 같은 행에 적용, 없는 경로는 0행 갱신(버림)
      await db(LIBRARY_TABLE)
        .where({ path })
        .update({ [column]: 1 });
    } catch (error) {
      log.warn(`${column} 표시 이전 실패: ${path}`, error);
    }
  }
}

/**
 * 라이브러리 경로 이전: 경로 → 비활성 → 오프라인 → 스캔 기록
 */
async function importLibraryPaths(raw: LegacySettings): Promise<void> {
  // 1. 경로 (순서 유지, 대소문자만 다른 중복은 첫 표기 유지)
  for (const path of normalizedPathsOf(raw, "libraryPaths")) {
    try {
      await db(LIBRARY_TABLE).insert({ path }).onConflict("path").ignore();
    } catch (error) {
      log.warn(`라이브러리 경로 이전 실패: ${path}`, error);
    }
  }

  // 2~3. 비활성·오프라인
  await setFlag(normalizedPathsOf(raw, "disabledLibraryPaths"), "disabled");
  await setFlag(normalizedPathsOf(raw, "offlineLibraryPaths"), "offline");

  // 4. 스캔 기록 — 같은 경로로 묶이면 lastScannedAt 최신 1개
  const history = raw.libraryScanHistory;
  if (history === undefined) return;
  if (!isPlainObject(history)) {
    log.warn("객체가 아니어서 건너뜀: libraryScanHistory");
    return;
  }
  const latest = new Map<
    string,
    { path: string; lastScannedAt: string; lastGameCount: number | null }
  >();
  for (const [key, info] of Object.entries(history)) {
    if (!isPlainObject(info) || typeof info.lastScannedAt !== "string") {
      log.warn(`스캔 기록 항목 건너뜀: ${key}`);
      continue;
    }
    let path: string;
    try {
      path = normalizePath(key);
    } catch (error) {
      log.warn(`스캔 기록 경로 정규화 실패, 건너뜀: ${key}`, error);
      continue;
    }
    const groupKey = path.toLowerCase();
    const prev = latest.get(groupKey);
    if (!prev || info.lastScannedAt > prev.lastScannedAt) {
      latest.set(groupKey, {
        path,
        lastScannedAt: info.lastScannedAt,
        lastGameCount:
          typeof info.lastGameCount === "number" ? info.lastGameCount : null,
      });
    }
  }
  for (const { path, lastScannedAt, lastGameCount } of latest.values()) {
    try {
      await db(LIBRARY_TABLE)
        .where({ path })
        .update({ lastScannedAt, lastGameCount });
    } catch (error) {
      log.warn(`스캔 기록 이전 실패: ${path}`, error);
    }
  }
}

/**
 * 기존 settings.json을 DB로 1회 이전한다
 * @param userDataDir settings.json이 있는 디렉터리 (app.getPath("userData"))
 */
export async function importLegacySettings(userDataDir: string): Promise<void> {
  if (await isImported()) return;

  const settingsPath = join(userDataDir, "settings.json");
  if (!existsSync(settingsPath)) {
    await markImported();
    return;
  }

  let raw: unknown;
  try {
    // 메모장 등으로 저장해 UTF-8 BOM이 붙은 파일도 읽는다
    raw = JSON.parse(readFileSync(settingsPath, "utf-8").replace(/^﻿/, ""));
  } catch (error) {
    if (error instanceof SyntaxError) {
      raw = undefined;
    } else {
      // 읽기 자체 실패(권한 등)는 완료 표시 없이 다음 실행에 재시도
      log.error("settings.json 읽기 실패, 다음 실행에 재시도", error);
      return;
    }
  }

  if (!isPlainObject(raw)) {
    log.warn(
      "settings.json이 올바른 JSON 객체가 아님 — .corrupt로 보관하고 기본값으로 시작",
    );
    renameQuietly(settingsPath, `${settingsPath}.corrupt`);
    await markImported();
    return;
  }

  await importGeneralSettings(raw);
  await importLibraryPaths(raw);
  await markImported();
  renameQuietly(settingsPath, `${settingsPath}.bak`);
  log.info("settings.json → DB 이전 완료");
}
