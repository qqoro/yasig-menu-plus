/**
 * 설정 관리 모듈
 *
 * 애플리케이션 설정을 DB settings 테이블(key-value, value는 JSON 문자열)에 저장한다.
 * 행이 없으면 기본값을 돌려준다. 라이브러리 경로는 services/library-paths.ts가 담당한다.
 */

import { db } from "./db/db-manager.js";
import { createLogger } from "./utils/logger.js";

const log = createLogger("Store");

/**
 * AI 연동(MCP 서버) 설정
 */
export interface McpSettings {
  enabled: boolean; // 서버 켜기/끄기 (기본 꺼짐)
  port: number; // 127.0.0.1에 바인드할 포트
}

export const MCP_DEFAULT_PORT = 38210;

/**
 * 태그 숨기기 설정 (스포일러 방지, 표시에서만 제외)
 */
export interface HiddenTagSettings {
  hideAll: boolean; // 모든 태그 숨기기
  tags: string[]; // 숨길 태그 이름 목록 (정확히 일치)
}
export const MCP_PORT_MIN = 1024;
export const MCP_PORT_MAX = 65535;

/**
 * 자동 업데이트 설정
 */
export interface AutoUpdateSettings {
  checkOnStartup: boolean; // 앱 시작 시 자동 업데이트 확인
}

/**
 * 제목 표시 우선순위 타입
 * 배열 순서대로 표시할 제목을 결정 (앞쪽이 우선)
 * - original: 원본 (폴더명)
 * - collected: 원문 (정보 수집 제목)
 * - translated: 번역
 */
export type TitleDisplayMode = "original" | "collected" | "translated";

/**
 * 기본 제목 표시 우선순위 (번역 > 원문 > 원본)
 */
export const DEFAULT_TITLE_DISPLAY_PRIORITY: TitleDisplayMode[] = [
  "translated",
  "collected",
  "original",
];

/**
 * 설정 스키마 정의
 */
export interface StoreSchema {
  excludedExecutables: string[];
  googleCookie?: string; // Google NID 쿠키 (세이프서치 해제용)
  googleAbuseExemption?: string; // Google CAPTCHA 통과 후 발급되는 GOOGLE_ABUSE_EXEMPTION 쿠키
  googleCollectorIgnoreUntil?: string; // Google 컬렉터 봇 차단 일시 무시 만료 시간 (ISO 8601)
  translationSettings: {
    showTranslated: boolean; // 번역 제목 표시 여부 (하위 호환성 유지)
    autoTranslate: boolean; // 자동 번역 여부
    titleDisplayPriority?: TitleDisplayMode[]; // 제목 표시 우선순위
  };
  thumbnailSettings: {
    blurEnabled: boolean; // 썸네일 블러 활성화 여부
  };
  lastRefreshedAt?: string; // 마지막 게임 목록 갱신 시간 (ISO 8601 형식)
  autoScanOnStartup?: boolean; // 앱 시작 시 자동 스캔 여부
  scanOnFocus?: boolean; // 윈도우 포커스 시 자동 스캔 여부
  colorTheme?: string; // 컬러 테마 (예: "default", "catppuccin", "cyberpunk")
  autoUpdateSettings?: AutoUpdateSettings; // 자동 업데이트 설정
  scanDepth?: number; // 재귀 스캔 최대 깊이 (기본값: 5)
  enableNonGameContent?: boolean; // 비게임 콘텐츠 인식 활성화 여부
  enableGoogleCollector?: boolean; // Google 콜렉터 활성화 여부 (기본값: true)
  slowGoogleSearch?: boolean; // Google 검색 사이에 무작위로 대기 (기본값: false)
  mediaPlayerSettings?: {
    audioPlayerPath: string | null; // 오디오 플레이어 경로
    videoPlayerPath: string | null; // 비디오 플레이어 경로
  };
  viewedHelpCards?: string[]; // 사용자가 본 도움말 카드 ID 목록
  lastRenameTemplate?: string;
  mcpSettings?: McpSettings; // AI 연동(MCP 서버) 설정
  hiddenTagSettings?: HiddenTagSettings; // 태그 숨기기 설정
  nonGameContentHintDismissed?: boolean; // 건너뛴 영상·음성 폴더 안내에서 "다시 보지 않기"를 눌렀는지
}

/**
 * StoreSchema의 모든 키 — 키가 추가·삭제되면 이 객체에서 타입 에러가 나도록 Record로 선언
 */
const SETTINGS_KEY_MAP: Record<keyof StoreSchema, true> = {
  excludedExecutables: true,
  googleCookie: true,
  googleAbuseExemption: true,
  googleCollectorIgnoreUntil: true,
  translationSettings: true,
  thumbnailSettings: true,
  lastRefreshedAt: true,
  autoScanOnStartup: true,
  scanOnFocus: true,
  colorTheme: true,
  autoUpdateSettings: true,
  scanDepth: true,
  enableNonGameContent: true,
  enableGoogleCollector: true,
  slowGoogleSearch: true,
  mediaPlayerSettings: true,
  viewedHelpCards: true,
  lastRenameTemplate: true,
  mcpSettings: true,
  hiddenTagSettings: true,
  nonGameContentHintDismissed: true,
};

export const SETTINGS_KEYS = Object.keys(
  SETTINGS_KEY_MAP,
) as readonly (keyof StoreSchema)[];

function isSettingsKey(key: string): key is keyof StoreSchema {
  return Object.prototype.hasOwnProperty.call(SETTINGS_KEY_MAP, key);
}

/**
 * 기본 설정 값
 */
const DEFAULTS: StoreSchema = {
  excludedExecutables: [
    "notification_helper.exe",
    "unitycrashhandler64.exe",
    "dowser.exe",
  ],
  translationSettings: {
    showTranslated: true,
    autoTranslate: false,
    titleDisplayPriority: DEFAULT_TITLE_DISPLAY_PRIORITY,
  },
  thumbnailSettings: {
    blurEnabled: false,
  },
  autoScanOnStartup: false,
  scanOnFocus: true,
  colorTheme: "default",
  autoUpdateSettings: {
    checkOnStartup: true,
  },
  scanDepth: 5,
  enableNonGameContent: false,
  enableGoogleCollector: true, // 기본적으로 Google 콜렉터 활성화
  slowGoogleSearch: false,
  mediaPlayerSettings: {
    audioPlayerPath: null,
    videoPlayerPath: null,
  },
  viewedHelpCards: [],
  lastRenameTemplate: "[{externalId}] {title}",
  mcpSettings: { enabled: false, port: MCP_DEFAULT_PORT },
  hiddenTagSettings: { hideAll: false, tags: [] },
  nonGameContentHintDismissed: false,
};

/**
 * 기본값 사본 (호출부가 반환값을 고쳐도 DEFAULTS가 오염되지 않게)
 */
function defaultOf<K extends keyof StoreSchema>(key: K): StoreSchema[K] {
  const value = DEFAULTS[key];
  return value === undefined ? value : structuredClone(value);
}

function allDefaults(): StoreSchema {
  return structuredClone(DEFAULTS);
}

// ========== 공통 헬퍼 ==========

/**
 * 설정 값 조회. 행이 없으면 기본값, DB 에러면 로그 후 기본값
 * (DB 초기화가 실패해도 앱 시작 흐름이 끊기지 않게 하기 위함)
 */
export async function getSetting<K extends keyof StoreSchema>(
  key: K,
): Promise<StoreSchema[K]> {
  try {
    const row: { value: string } | undefined = await db("settings")
      .where({ key })
      .first("value");
    if (!row) return defaultOf(key);
    return JSON.parse(row.value) as StoreSchema[K];
  } catch (error) {
    log.error(`설정 조회 실패, 기본값 사용: ${key}`, error);
    return defaultOf(key);
  }
}

/**
 * 설정 값 저장. undefined면 행을 지워 기본값으로 되돌린다
 */
export async function setSetting<K extends keyof StoreSchema>(
  key: K,
  value: StoreSchema[K],
  trx: typeof db = db,
): Promise<void> {
  if (value === undefined) {
    await trx("settings").where({ key }).delete();
    return;
  }
  await trx("settings")
    .insert({ key, value: JSON.stringify(value) })
    .onConflict("key")
    .merge();
}

// ========== 실행 제외 목록 ==========

/**
 * 실행 제외 목록 가져오기
 */
export async function getExcludedExecutables(): Promise<string[]> {
  return (await getSetting("excludedExecutables")) || [];
}

/**
 * 실행 제외 목록 설정
 */
export async function setExcludedExecutables(
  executables: string[],
): Promise<void> {
  await setSetting("excludedExecutables", executables);
}

/**
 * 실행 제외 목록에 추가
 */
export async function addExcludedExecutable(executable: string): Promise<void> {
  const current = await getExcludedExecutables();
  if (!current.some((e) => e.toLowerCase() === executable.toLowerCase())) {
    await setExcludedExecutables([...current, executable]);
  }
}

/**
 * 실행 제외 목록에서 제거
 */
export async function removeExcludedExecutable(
  executable: string,
): Promise<void> {
  const current = await getExcludedExecutables();
  const filtered = current.filter(
    (e) => e.toLowerCase() !== executable.toLowerCase(),
  );
  await setExcludedExecutables(filtered);
}

// ========== Google 컬렉터 ==========

/**
 * Google 쿠키 가져오기
 */
export function getGoogleCookie(): Promise<string | undefined> {
  return getSetting("googleCookie");
}

/**
 * Google 쿠키 설정
 */
export async function setGoogleCookie(cookie: string): Promise<void> {
  await setSetting("googleCookie", cookie);
}

/**
 * Google CAPTCHA 통과 쿠키 가져오기
 */
export function getGoogleAbuseExemption(): Promise<string | undefined> {
  return getSetting("googleAbuseExemption");
}

/**
 * Google CAPTCHA 통과 쿠키 설정
 */
export async function setGoogleAbuseExemption(cookie: string): Promise<void> {
  await setSetting("googleAbuseExemption", cookie);
}

/**
 * Google CAPTCHA 통과 쿠키 삭제
 */
export async function clearGoogleAbuseExemption(): Promise<void> {
  await setSetting("googleAbuseExemption", undefined);
}

/**
 * Google 컬렉터 무시 만료 시간 가져오기
 */
export function getGoogleCollectorIgnoreUntil(): Promise<string | undefined> {
  return getSetting("googleCollectorIgnoreUntil");
}

/**
 * Google 컬렉터 무시 만료 시간 설정 (undefined면 삭제)
 */
export async function setGoogleCollectorIgnoreUntil(
  timestamp: string | undefined,
): Promise<void> {
  await setSetting("googleCollectorIgnoreUntil", timestamp);
}

// ========== 번역 ==========

/**
 * 번역 설정 가져오기
 */
export async function getTranslationSettings(): Promise<
  StoreSchema["translationSettings"]
> {
  const settings = await getSetting("translationSettings");

  // settings가 없거나 빈 객체이면 기본값 반환
  if (!settings || Object.keys(settings).length === 0) {
    return {
      showTranslated: true,
      autoTranslate: false,
      titleDisplayPriority: DEFAULT_TITLE_DISPLAY_PRIORITY,
    };
  }

  // titleDisplayPriority가 없으면 기본값 추가
  if (!settings.titleDisplayPriority) {
    settings.titleDisplayPriority = DEFAULT_TITLE_DISPLAY_PRIORITY;
  }

  return settings;
}

/**
 * 번역 설정 업데이트
 */
export async function setTranslationSettings(
  settings: Partial<StoreSchema["translationSettings"]>,
): Promise<void> {
  const current = await getTranslationSettings();
  const newSettings = { ...current, ...settings };
  await setSetting("translationSettings", newSettings);
}

// ========== 갱신 시각 ==========

/**
 * 마지막 갱신 시간 가져오기
 */
export function getLastRefreshedAt(): Promise<string | undefined> {
  return getSetting("lastRefreshedAt");
}

/**
 * 마지막 갱신 시간 설정
 */
export async function setLastRefreshedAt(timestamp: string): Promise<void> {
  await setSetting("lastRefreshedAt", timestamp);
}

// ========== 전체 설정 ==========

/**
 * 전체 설정 조회 (저장값 + 기본값). DB 에러면 기본값 전체
 */
export async function getAllSettings(
  conn: typeof db = db,
): Promise<StoreSchema> {
  const result = allDefaults();
  try {
    const rows: { key: string; value: string }[] = await conn(
      "settings",
    ).select("key", "value");
    for (const row of rows) {
      if (!isSettingsKey(row.key)) continue;
      (result as any)[row.key] = JSON.parse(row.value);
    }
  } catch (error) {
    log.error("전체 설정 조회 실패, 기본값 사용", error);
  }
  return result;
}

/**
 * Deep merge 유틸리티 함수
 */
function deepMerge<T extends Record<string, any>>(
  target: T,
  source: Partial<T>,
): T {
  const result = { ...target };
  for (const key in source) {
    if (Object.prototype.hasOwnProperty.call(source, key)) {
      const sourceValue = source[key];
      const targetValue = result[key];
      if (
        sourceValue &&
        typeof sourceValue === "object" &&
        !Array.isArray(sourceValue) &&
        targetValue &&
        typeof targetValue === "object" &&
        !Array.isArray(targetValue)
      ) {
        result[key] = deepMerge(targetValue, sourceValue);
      } else if (sourceValue !== undefined) {
        (result as any)[key] = sourceValue;
      }
    }
  }
  return result;
}

/**
 * 부분 업데이트 (deep merge). StoreSchema에 없는 키는 무시
 */
export async function updateSettings(
  settings: Partial<StoreSchema>,
): Promise<void> {
  const keys = Object.keys(settings).filter(isSettingsKey);

  // 읽기부터 트랜잭션 안에서 해야 동시에 들어온 갱신끼리 서로 덮어쓰지 않는다
  // (better-sqlite3 연결이 하나라 트랜잭션이 끝날 때까지 다른 쿼리는 대기)
  await db.transaction(async (trx) => {
    const current = await getAllSettings(trx);
    const merged = deepMerge(current, settings);
    for (const key of keys) {
      await setSetting(key, merged[key], trx);
    }
  });
}

// ========== 스캔 ==========

/**
 * 앱 시작 시 자동 스캔 여부 가져오기
 */
export async function getAutoScanOnStartup(): Promise<boolean> {
  return (await getSetting("autoScanOnStartup")) ?? false;
}

/**
 * 앱 시작 시 자동 스캔 여부 설정
 */
export async function setAutoScanOnStartup(value: boolean): Promise<void> {
  await setSetting("autoScanOnStartup", value);
}

/**
 * 윈도우 포커스 시 자동 스캔 여부 가져오기
 */
export async function getScanOnFocus(): Promise<boolean> {
  return (await getSetting("scanOnFocus")) ?? true;
}

/**
 * 윈도우 포커스 시 자동 스캔 여부 설정
 */
export async function setScanOnFocus(value: boolean): Promise<void> {
  await setSetting("scanOnFocus", value);
}

/**
 * 스캔 깊이 가져오기
 */
export async function getScanDepth(): Promise<number> {
  return (await getSetting("scanDepth")) ?? 5;
}

/**
 * 비게임 콘텐츠 인식 활성화 여부 가져오기
 */
export async function getEnableNonGameContent(): Promise<boolean> {
  return (
    (await getSetting("enableNonGameContent")) ?? DEFAULTS.enableNonGameContent!
  );
}

/**
 * 비게임 콘텐츠 인식 활성화 여부 설정
 */
export async function setEnableNonGameContent(enabled: boolean): Promise<void> {
  await setSetting("enableNonGameContent", enabled);
}

// ========== 자동 업데이트 ==========

/**
 * 자동 업데이트 설정 가져오기
 */
export async function getAutoUpdateSettings(): Promise<AutoUpdateSettings> {
  const settings = await getSetting("autoUpdateSettings");
  if (!settings) {
    return { checkOnStartup: true };
  }
  return settings;
}

/**
 * 자동 업데이트 설정 업데이트
 */
export async function setAutoUpdateSettings(
  settings: Partial<AutoUpdateSettings>,
): Promise<void> {
  const current = await getAutoUpdateSettings();
  const newSettings = { ...current, ...settings };
  await setSetting("autoUpdateSettings", newSettings);
}

// ========== 미디어 플레이어 ==========

/**
 * 미디어 플레이어 설정 가져오기
 */
export async function getMediaPlayerSettings(): Promise<
  NonNullable<StoreSchema["mediaPlayerSettings"]>
> {
  return (
    (await getSetting("mediaPlayerSettings")) ??
    defaultOf("mediaPlayerSettings")!
  );
}

/**
 * 미디어 플레이어 설정 저장
 */
export async function setMediaPlayerSettings(
  settings: NonNullable<StoreSchema["mediaPlayerSettings"]>,
): Promise<void> {
  await setSetting("mediaPlayerSettings", settings);
}

// ========== Google 컬렉터 옵션 ==========

/**
 * Google 콜렉터 활성화 여부 가져오기
 */
export async function getEnableGoogleCollector(): Promise<boolean> {
  return (
    (await getSetting("enableGoogleCollector")) ??
    DEFAULTS.enableGoogleCollector!
  );
}

/**
 * Google 콜렉터 활성화 여부 설정
 */
export async function setEnableGoogleCollector(
  enabled: boolean,
): Promise<void> {
  await setSetting("enableGoogleCollector", enabled);
}

/**
 * Google 검색 사이에 무작위로 대기할지 여부 가져오기
 */
export async function getSlowGoogleSearch(): Promise<boolean> {
  return (await getSetting("slowGoogleSearch")) ?? DEFAULTS.slowGoogleSearch!;
}

// ========== 도움말 ==========

/**
 * 본 도움말 카드 ID 목록 조회
 */
export async function getViewedHelpCards(): Promise<string[]> {
  return (await getSetting("viewedHelpCards")) || [];
}

/**
 * 도움말 카드 일괄 읽음 표시
 */
export async function markHelpCardsViewed(cardIds: string[]): Promise<void> {
  const viewed = await getViewedHelpCards();
  const newViewed = [...new Set([...viewed, ...cardIds])];
  await setSetting("viewedHelpCards", newViewed);
}

// ========== AI 연동 ==========

/**
 * AI 연동(MCP 서버) 설정 가져오기
 */
export async function getMcpSettings(): Promise<McpSettings> {
  return (await getSetting("mcpSettings")) ?? defaultOf("mcpSettings")!;
}

/**
 * AI 연동(MCP 서버) 설정 저장
 */
export async function setMcpSettings(settings: McpSettings): Promise<void> {
  await setSetting("mcpSettings", settings);
}
