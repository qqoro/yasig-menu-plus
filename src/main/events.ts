/**
 * IPC 이벤트 타입 정의
 *
 * Main Process ↔ Renderer Process 간 통신을 위한 타입 안전성 제공
 */

// StoreSchema 타입 import (순환 참조 방지를 위해 type import 사용)
import type { StoreSchema, TitleDisplayMode } from "./store.js";
import type { LibraryScanInfo } from "./services/library-paths.js";
import type { ExportColumnId } from "./lib/export-columns.js";
import type { ListCheckRow } from "./lib/list-check.js";

/** 목록 대조 결과 한 줄 (표시용 코드·작품 페이지 URL 포함) */
export interface ListCheckResultRow extends ListCheckRow {
  /** 표시용 코드 (RJ01089692, ST1145360, GC1234, CE12-34) */
  code: string | null;
  /** 원본 작품 페이지 URL */
  url: string | null;
}

/** 목록 대조 미리보기 정보 (컬렉터 조회 결과 / 보유 게임은 DB) */
export interface ListCheckPreviewInfo {
  title: string | null;
  /** 사이트 평균 평점 (0-5) */
  rating: number | null;
  reviewCount: number | null;
  /** 판매 수 (DLsite만) */
  downloadCount: number | null;
  /** ISO 문자열 */
  publishDate: string | null;
  makers: string[];
  tags: string[];
}

// ========== Renderer → Main 이벤트 ==========
export const enum IpcRendererSend {
  // 게임 목록 관련
  RefreshList = "refreshList", // 폴더 재스캔
  CountUnmeasuredSize = "countUnmeasuredSize", // 용량 미측정 게임 수 조회

  // 게임 실행 관련
  PlayGame = "playGame",
  OpenFolder = "openFolder",

  // 치트 플러그인 관련
  DetectRpgMaker = "detectRpgMaker", // RPG Maker 게임 감지
  PlayGameWithCheat = "playGameWithCheat", // 치트 모드로 게임 실행

  // 윈도우 제어
  MinimizeWindow = "minimizeWindow",
  MaximizeWindow = "maximizeWindow",
  CloseWindow = "closeWindow",

  // 다이얼로그
  SelectFolder = "selectFolder",
  SelectFile = "selectFile",
  SelectProgram = "selectProgram", // 프로그램(실행 파일) 선택 다이얼로그

  // 컬렉터 관련
  RunCollector = "runCollector", // 단일 게임 컬렉터 실행
  RunAllCollectors = "runAllCollectors", // 전체 게임 컬렉터 실행
  GetNewCookie = "getNewCookie", // Google 세이프서치 해제 쿠키 획득
  ResolveBotBlock = "resolveBotBlock", // 봇 차단 해결 완료/취소

  // 썸네일 관련
  DownloadThumbnail = "downloadThumbnail", // 썸네일 다운로드
  DeleteThumbnail = "deleteThumbnail", // 썸네일 삭제
  CleanUnusedThumbnails = "cleanUnusedThumbnails", // 사용하지 않는 썸네일 삭제
  GetGameImages = "getGameImages", // 게임 이미지 목록 조회
  AddGameImageFromUrl = "addGameImageFromUrl", // URL 이미지 추가
  AddGameImagesFromFiles = "addGameImagesFromFiles", // 로컬 이미지 파일 추가
  DeleteGameImage = "deleteGameImage", // 게임 이미지 삭제
  SetThumbnailFromImage = "setThumbnailFromImage", // 게임 이미지를 썸네일로 지정

  // 검색 및 필터링 관련
  SearchGames = "searchGames", // 게임 검색
  GetRandomGame = "getRandomGame", // 랜덤 게임 조회
  ToggleFavorite = "toggleFavorite", // 즐겨찾기 토글
  ToggleHidden = "toggleHidden", // 숨김 토글
  ToggleClear = "toggleClear", // 클리어 토글
  GetAutocompleteSuggestions = "getAutocompleteSuggestions", // 자동완성 제안

  // 게임 상세 정보 관련
  GetGameDetail = "getGameDetail", // 게임 상세 정보 조회
  OpenOriginalSite = "openOriginalSite", // 원본 사이트 열기

  // 메타데이터 수정
  UpdateGameMetadata = "updateGameMetadata", // 메타데이터 수정
  UpdateRating = "updateRating", // 별점 수정

  // 관계 데이터 관리
  AddMaker = "addMaker", // 제작사 추가
  RemoveMaker = "removeMaker", // 제작사 제거
  AddCategory = "addCategory", // 카테고리 추가
  RemoveCategory = "removeCategory", // 카테고리 제거
  AddTag = "addTag", // 태그 추가
  RemoveTag = "removeTag", // 태그 제거

  // 썸네일 관리
  SetThumbnailFromUrl = "setThumbnailFromUrl", // URL에서 썸네일 설정
  SetThumbnailFromFile = "setThumbnailFromFile", // 로컬 파일에서 썸네일 설정
  HideThumbnail = "hideThumbnail", // 썸네일 숨김

  // 실행 파일 관리
  SetExecutablePath = "setExecutablePath", // 실행 파일 경로 직접 지정
  SelectExecutableFile = "selectExecutableFile", // 실행 파일 선택 다이얼로그

  // 실행 제외 목록 관리
  GetExcludedExecutables = "getExcludedExecutables", // 실행 제외 목록 조회
  AddExcludedExecutable = "addExcludedExecutable", // 실행 제외 목록에 추가
  RemoveExcludedExecutable = "removeExcludedExecutable", // 실행 제외 목록에서 제거

  // 라이브러리 경로 관리
  GetLibraryPaths = "getLibraryPaths", // 라이브러리 경로 목록 조회
  AddLibraryPath = "addLibraryPath", // 라이브러리 경로 추가
  RemoveLibraryPath = "removeLibraryPath", // 라이브러리 경로 제거

  // 라이브러리 경로 표시 토글
  ToggleLibraryPathVisibility = "toggleLibraryPathVisibility",
  GetDisabledLibraryPaths = "getDisabledLibraryPaths",
  SetAllLibraryPathsDisabled = "setAllLibraryPathsDisabled", // 라이브러리 경로 일괄 활성화/비활성화

  // 라이브러리 경로 오프라인 토글
  ToggleLibraryPathOffline = "toggleLibraryPathOffline",
  GetOfflineLibraryPaths = "getOfflineLibraryPaths",

  // 번역 관련
  TranslateTitle = "translateTitle", // 단일 게임 제목 번역
  TranslateAllTitles = "translateAllTitles", // 전체 게임 제목 번역
  GetTranslationSettings = "getTranslationSettings", // 번역 설정 조회
  SetTranslationSettings = "setTranslationSettings", // 번역 설정 저장

  // 백그라운드 작업 상태
  GetJobStatus = "getJobStatus", // 현재 작업 상태 스냅샷 조회
  RunFullSync = "runFullSync", // 전체 동기화 시작 (스캔 → 수집 → 번역)

  // 실행 중인 게임
  GetRunningGames = "getRunningGames", // 실행 중인 게임 목록 스냅샷 조회

  // 마지막 갱신 시간 관련
  LastRefreshedSet = "lastRefreshedSet", // 마지막 갱신 시간 저장
  LastRefreshedGet = "lastRefreshedGet", // 마지막 갱신 시간 조회

  // 라이브러리 스캔 기록 관련
  GetLibraryScanHistory = "getLibraryScanHistory", // 라이브러리 스캔 기록 조회
  GetAllLibraryScanHistory = "getAllLibraryScanHistory", // 모든 라이브러리 스캔 기록 조회

  // 통합 설정 관리
  GetAllSettings = "getAllSettings", // 전체 설정 조회
  UpdateSettings = "updateSettings", // 부분 설정 업데이트 (deep merge)

  // 플레이 타임 관련
  GetPlayTime = "getPlayTime", // 게임 플레이 타임 조회
  GetPlaySessions = "getPlaySessions", // 플레이 세션 목록 조회

  // 자동 업데이트 관련
  CheckForUpdate = "checkForUpdate", // 업데이트 확인
  DownloadUpdate = "downloadUpdate", // 업데이트 다운로드
  InstallUpdate = "installUpdate", // 업데이트 설치
  GetAutoUpdateSettings = "getAutoUpdateSettings", // 자동 업데이트 설정 조회
  SetAutoUpdateSettings = "setAutoUpdateSettings", // 자동 업데이트 설정 저장

  // 중복 게임 관리
  FindDuplicates = "findDuplicates", // 중복 게임 그룹 조회
  DeleteGames = "deleteGames", // 게임 삭제 (DB + 파일)

  // 다중 선택 일괄 조작
  BatchToggleGames = "batchToggleGames",

  // 체인지로그 관련
  GetChangelog = "getChangelog", // 체인지로그 조회

  // 썸네일 마이그레이션
  MigrateThumbnails = "migrateThumbnails", // 이전 버전 썸네일 마이그레이션

  // 데이터 폴더 열기
  OpenDataFolder = "openDataFolder", // 데이터 저장 폴더 열기

  // 이미지 일괄 변환
  ConvertImagesToWebp = "convertImagesToWebp", // 기존 이미지 WebP로 일괄 변환

  // 대시보드 통계
  GetDashboardStats = "getDashboardStats",
  GetLibraryStorageSize = "getLibraryStorageSize",

  // 디버그 데이터 내보내기
  ExportDebugData = "exportDebugData",

  // 게임 목록 내보내기
  ExportGameList = "exportGameList",
  GetGameExportPreview = "getGameExportPreview",

  // 목록 대조
  CheckGameList = "checkGameList",
  FetchListCheckPreview = "fetchListCheckPreview",
  FetchListCheckImage = "fetchListCheckImage",

  // GitHub 이슈 열기
  OpenGitHubIssue = "openGitHubIssue",

  // 버그 제보·건의 (app-feedback Worker)
  SubmitFeedback = "submitFeedback",

  // 도움말 조회 이력 관련
  GetViewedHelpCards = "getViewedHelpCards",
  MarkHelpCardsViewed = "markHelpCardsViewed",

  // 파일명 관리
  PreviewRename = "previewRename",
  ExecuteRename = "executeRename",

  // AI 연동(MCP 서버)
  GetMcpStatus = "getMcpStatus", // MCP 서버 상태 조회
}

// ========== Main → Renderer 이벤트 ==========
export const enum IpcMainSend {
  // 게임 목록 응답
  ListRefreshed = "listRefreshed",

  // 알림 메시지
  Message = "message",

  // 윈도우 상태 변경
  WindowMaximized = "windowMaximized",
  WindowUnmaximized = "windowUnmaximized",

  // 다이얼로그
  SelectFolder = "selectFolder",
  SelectFile = "selectFile",
  SelectProgram = "selectProgram",

  // 컬렉터 관련
  CollectorDone = "collectorDone", // { gamePath, success, error? }
  AllCollectorsDone = "allCollectorsDone", // { total, success, failed }

  // 썸네일
  ThumbnailDone = "thumbnailDone", // { gamePath, thumbnailPath }
  UnusedThumbnailsCleaned = "unusedThumbnailsCleaned", // { deletedCount, freedSpace }
  GameImagesLoaded = "gameImagesLoaded", // { images: GameImageItem[] }

  // 검색 및 필터링 관련
  SearchedGames = "searchedGames", // 검색 결과
  GameToggled = "gameToggled", // 토글 완료
  AutocompleteSuggestions = "autocompleteSuggestions", // 자동완성 제안

  // 게임 상세 정보 관련
  GameDetail = "gameDetail", // 게임 상세 정보
  GameMetadataUpdated = "gameMetadataUpdated", // 메타데이터 수정 완료
  RatingUpdated = "ratingUpdated", // 별점 수정 완료

  // 관계 데이터 관리
  MakerAdded = "makerAdded", // 제작사 추가 완료
  MakerRemoved = "makerRemoved", // 제작사 제거 완료
  CategoryAdded = "categoryAdded", // 카테고리 추가 완료
  CategoryRemoved = "categoryRemoved", // 카테고리 제거 완료
  TagAdded = "tagAdded", // 태그 추가 완료
  TagRemoved = "tagRemoved", // 태그 제거 완료

  // 썸네일 관리
  ThumbnailSet = "thumbnailSet", // 썸네일 설정 완료
  ThumbnailHidden = "thumbnailHidden", // 썸네일 숨김 완료

  // 번역 관련
  TranslationDone = "translationDone", // 번역 완료 (단일)
  AllTranslationsDone = "allTranslationsDone", // 전체 번역 완료

  // 마지막 갱신 시간 관련
  LastRefreshedLoaded = "lastRefreshedLoaded", // 마지막 갱신 시간 로드 완료

  // 라이브러리 스캔 기록 관련
  LibraryScanHistory = "libraryScanHistory", // 라이브러리 스캔 기록
  AllLibraryScanHistory = "allLibraryScanHistory", // 모든 라이브러리 스캔 기록

  // 자동 스캔 완료
  AutoScanDone = "autoScanDone", // 자동 스캔 완료 (포커스/시작 시)

  // 통합 설정 관리
  AllSettings = "allSettings", // 전체 설정 반환
  SettingsUpdated = "settingsUpdated", // 설정 업데이트 완료

  // 플레이 타임 관련
  PlayTimeLoaded = "playTimeLoaded", // 플레이 타임 로드 완료
  PlaySessionsLoaded = "playSessionsLoaded", // 플레이 세션 로드 완료
  GameSessionEnded = "gameSessionEnded", // 게임 세션 종료
  RunningGamesChanged = "runningGamesChanged", // 실행 중인 게임 목록 (변경될 때마다 전체)
  CheatInjectionRestored = "cheatInjectionRestored", // 치트 주입 복원 완료

  // 자동 업데이트 관련
  UpdateChecking = "updateChecking", // 업데이트 확인 중
  UpdateAvailable = "updateAvailable", // 업데이트 있음
  UpdateNotAvailable = "updateNotAvailable", // 업데이트 없음
  UpdateDownloadProgress = "updateDownloadProgress", // 다운로드 진행률
  UpdateDownloaded = "updateDownloaded", // 다운로드 완료
  UpdateError = "updateError", // 업데이트 오류

  // 중복 게임 관리
  DuplicatesFound = "duplicatesFound", // 중복 게임 그룹 조회 결과
  GamesDeleted = "gamesDeleted", // 게임 삭제 완료

  // 체인지로그 관련
  ChangelogResult = "changelogResult", // 체인지로그 조회 결과

  // 썸네일 마이그레이션
  ThumbnailsMigrated = "thumbnailsMigrated", // 썸네일 마이그레이션 완료

  // 이미지 일괄 변환
  ImagesConvertedToWebp = "imagesConvertedToWebp", // 기존 이미지 WebP 변환 완료

  // 파일명 관리
  RenamePreviewed = "renamePreviewed",
  RenameExecuted = "renameExecuted",

  // AI 연동(MCP 서버)
  ExternalDataChanged = "externalDataChanged", // MCP 툴이 데이터를 바꿈 (캐시 무효화용)
  McpStatusChanged = "mcpStatusChanged", // MCP 서버 상태 변경

  // 백그라운드 작업 상태
  JobStatusChanged = "jobStatusChanged", // 작업 상태 스냅샷 (변경될 때마다 전체)
  JobFinished = "jobFinished", // 작업 종료 (결과 또는 오류)

  // 비게임 콘텐츠 안내
  NonGameContentSkipped = "nonGameContentSkipped", // 설정이 꺼져 있어 건너뛴 영상·음성 작품 폴더 수
}

/**
 * IpcMainSend enum 값 타입 (문자열 리터럴 유니온)
 * on/once/removeListener 메서드의 channel 파라미터 타입으로 사용
 *
 * enum 멤버 타입(IpcMainSend.Message)과 리터럴 타입("message")은 TypeScript에서 다르게 처리됨
 * 이 타입을 사용하여 리터럴 타입 안전성 제공
 */
export type IpcMainSendChannel =
  | "listRefreshed"
  | "message"
  | "windowMaximized"
  | "windowUnmaximized"
  | "selectFolder"
  | "selectFile"
  | "selectProgram"
  | "collectorDone"
  | "allCollectorsDone"
  | "thumbnailDone"
  | "searchedGames"
  | "gameToggled"
  | "autocompleteSuggestions"
  | "gameDetail"
  | "gameMetadataUpdated"
  | "ratingUpdated"
  | "makerAdded"
  | "makerRemoved"
  | "categoryAdded"
  | "categoryRemoved"
  | "tagAdded"
  | "tagRemoved"
  | "thumbnailSet"
  | "thumbnailHidden"
  | "unusedThumbnailsCleaned"
  | "gameImagesLoaded"
  | "translationDone"
  | "allTranslationsDone"
  | "lastRefreshedLoaded"
  | "libraryScanHistory"
  | "allLibraryScanHistory"
  | "autoScanDone"
  | "allSettings"
  | "settingsUpdated"
  | "playTimeLoaded"
  | "playSessionsLoaded"
  | "gameSessionEnded"
  | "runningGamesChanged"
  | "cheatInjectionRestored"
  | "updateChecking"
  | "updateAvailable"
  | "updateNotAvailable"
  | "updateDownloadProgress"
  | "updateDownloaded"
  | "updateError"
  | "duplicatesFound"
  | "gamesDeleted"
  | "changelogResult"
  | "libraryPathVisibilityToggled"
  | "disabledLibraryPaths"
  | "allLibraryPathsDisabledSet"
  | "libraryPathOfflineToggled"
  | "offlineLibraryPaths"
  | "thumbnailsMigrated"
  | "imagesConvertedToWebp"
  | "viewedHelpCards"
  | "helpCardsViewed"
  | "renamePreviewed"
  | "renameExecuted"
  | "mcpStatusChanged"
  | "externalDataChanged"
  | "jobStatusChanged"
  | "jobFinished"
  | "nonGameContentSkipped";

// ========== 이벤트 페이로드 타입 ==========

// 백그라운드 작업 (전체 동기화 / 전체 수집 / 전체 번역)
export type JobKind = "sync" | "collect" | "translate";
export type JobStep = "scan" | "collect" | "translate";
export interface PendingBotBlock {
  gamePath: string;
  gameTitle: string;
}
export interface JobStatus {
  kind: JobKind | null; // null = 대기
  step: JobStep | null; // 동기화는 현재 단계, 수집/번역은 자기 자신
  stepIndex: number; // 동기화 전용 1..3, 그 외 0
  stepCount: number; // 동기화 3, 그 외 0
  current: number;
  total: number;
  gameTitle: string;
  pendingBotBlock: PendingBotBlock | null; // CAPTCHA 해결 대기 중
}
/** 실행 중인 게임 (플레이 타임을 추적하는 .exe 실행만 해당) */
export interface RunningGame {
  path: string;
  isCheatMode: boolean;
}
export type JobStartResult =
  { started: true } | { started: false; reason: "busy" };
export interface CollectAllResult {
  total: number;
  success: number;
  failed: number;
  force: boolean;
}
export interface TranslateAllResult {
  total: number;
  success: number;
  failed: number;
}
type StepOutcome<T> = ({ ok: true } & T) | { ok: false; error: string };
export interface SyncResult {
  scan: StepOutcome<{ deletedCount: number }>;
  collect: StepOutcome<{ success: number; failed: number }>;
  translate: StepOutcome<{ success: number; failed: number }>;
}
export type JobFinishedPayload =
  | { kind: "sync"; ok: true; result: SyncResult }
  | { kind: "collect"; ok: true; result: CollectAllResult }
  | { kind: "translate"; ok: true; result: TranslateAllResult }
  | { kind: JobKind; ok: false; error: string };

// AI 연동(MCP 서버) 상태
export interface McpStatus {
  running: boolean;
  port: number;
  url: string; // 실행 중이 아니면 빈 문자열
  error: string | null; // 기동 실패 원인
}

// MCP 툴이 바꾼 데이터 범위 (렌더러 캐시 무효화용)
export type ExternalDataScope = "games" | "library" | "excludedExecutables";
export interface ExternalDataChangedPayload {
  scope: ExternalDataScope;
  paths?: string[]; // games 범위에서 바뀐 게임 경로. 없으면 전체
}

// 게임 아이템 (Phase 1: 최소 필드만)
export interface GameItem {
  path: string;
  title: string;
  originalTitle: string;
  source: string;
  thumbnail: string | null;
  executablePath: string | null; // 직접 지정한 실행 파일 경로
  isCompressFile: boolean;
  hasExecutable: boolean;
  publishDate: Date | null;
  isFavorite?: boolean;
  isHidden?: boolean;
  isClear?: boolean;
  provider?: string | null;
  externalId?: string | null;
  lastPlayedAt?: Date | null;
  createdAt?: Date | null;
  updatedAt?: Date | null; // 수정일 (썸네일 캐시 무효화용)
  translatedTitle?: string | null; // 번역된 제목
  translationSource?: string | null; // 번역 출처 (ollama, google)
  rating?: number | null; // 별점 (1-5)
  externalRating?: number | null; // 사이트 외부 평균 평점 (0-5)
  externalReviewCount?: number | null; // 사이트 외부 리뷰 수
  downloadCount?: number | null; // 사이트 다운로드/판매 수
  sizeBytes?: number | null; // 게임 용량 (바이트, 미측정 시 null)
  totalPlayTime?: number; // 총 플레이 시간 (초)
  sessionStartAt?: Date | null; // 현재 세션 시작 시간
  fileCreatedAt?: Date | null; // 파일 생성일 (파일 시스템)
  fileModifiedAt?: Date | null; // 파일 수정일 (파일 시스템)
  isOffline?: boolean; // 오프라인 경로의 게임 여부 (드라이브 연결 안 됨)
  pathMatched?: boolean; // 검색어가 제목이 아닌 폴더 경로로만 매칭됨 (텍스트 검색 시에만 설정)
  makers: string[];
  categories: string[];
  tags: string[];
}

// 게임 상세 정보
export interface GameDetailItem extends GameItem {
  memo: string | null; // 메모
  siteUrl: string | null; // 원본 사이트 주소 (수집기 getUrl 기준, 없으면 null)
}

// 게임 이미지
export interface GameImageItem {
  path: string;
  sortOrder: number;
}

// 중복 게임 그룹
export interface DuplicateGroup {
  id: string; // 그룹 식별자 (externalId, fingerprint 또는 originalTitle)
  type: "externalId" | "fingerprint" | "originalTitle"; // 중복 기준
  provider?: string | null; // externalId 타입인 경우 제공자
  games: GameItem[]; // 그룹 내 게임 목록
}

// 중복 검사 범위·기준 (생략 시 전체 라이브러리, 모든 기준)
export interface DuplicateSearchOptions {
  excludedSources?: string[]; // 검사에서 뺄 라이브러리 경로
  criteria?: DuplicateGroup["type"][]; // 사용할 중복 기준
}

// 리네임 미리보기 아이템
export interface RenamePreviewItem {
  path: string;
  currentName: string;
  newName: string;
  thumbnail: string | null;
  source: string;
  isCompressFile: boolean;
  // conflict: 이번 목록끼리 새 이름이 겹침, exists: 디스크에 같은 이름이 이미 있음
  status: "ok" | "conflict" | "exists" | "noChange" | "invalid";
}

// 리네임 실행 아이템
export interface RenameExecuteItem {
  path: string;
  newName: string;
}

// 리네임 실행 실패 항목 (exists: 덮어쓰지 않고 건너뜀)
export interface RenameFailure {
  path: string;
  reason: "exists" | "error";
  message: string;
}

// 플레이 세션
export interface PlaySession {
  id: number;
  gamePath: string;
  startedAt: Date;
  endedAt: Date | null;
  durationSeconds: number;
}

// 검색 쿼리 인터페이스
export interface SearchQuery {
  query?: string;
  filters: {
    showHidden?: boolean;
    showFavorites?: boolean;
    showNotFavorites?: boolean;
    showCleared?: boolean;
    showNotCleared?: boolean;
    showCompressed?: boolean;
    showNotCompressed?: boolean;
    showWithExternalId?: boolean;
    showWithoutExternalId?: boolean;
    /** 제공자 다중 선택 (dlsite/steam/getchu/fanza/itch/cien/vndb) — 빈 배열이면 전체 */
    providers?: string[];
  };
  sortBy?:
    | "title"
    | "publishDate"
    | "lastPlayedAt"
    | "createdAt"
    | "rating"
    | "externalRating"
    | "playTime"
    | "maker"
    | "downloadCount"
    | "size";
  sortOrder?: "asc" | "desc";
  // 페이지네이션 파라미터
  offset?: number;
  limit?: number;
}

// Renderer → Main 페이로드
export interface IpcRendererEventMap {
  refreshList: { sourcePaths: string[] };
  countUnmeasuredSize: { sourcePaths: string[] };
  playGame: { path: string };
  detectRpgMaker: { path: string };
  playGameWithCheat: { path: string };
  openFolder: { path: string };
  minimizeWindow: undefined;
  maximizeWindow: undefined;
  closeWindow: undefined;
  selectFolder: undefined;
  selectFile: { multiple?: boolean };
  selectProgram: undefined;

  // 컬렉터 관련
  runCollector: { gamePath: string; force?: boolean };
  runAllCollectors: { force?: boolean };
  getNewCookie: undefined; // 반환값: string | undefined (쿠키 값)
  resolveBotBlock: { resolved: boolean; ignoreMinutes?: number }; // 봇 차단 해결 완료/취소 (ignoreMinutes: 무시 시간)

  // 썸네일 관련
  downloadThumbnail: { gamePath: string; url: string };
  deleteThumbnail: { gamePath: string };
  cleanUnusedThumbnails: undefined;
  getGameImages: { gamePath: string };
  // afterPath: 이 이미지 바로 뒤에 추가 (null이면 맨 뒤)
  addGameImageFromUrl: {
    gamePath: string;
    url: string;
    afterPath: string | null;
  };
  addGameImagesFromFiles: {
    gamePath: string;
    filePaths: string[];
    afterPath: string | null;
  };
  deleteGameImage: { gamePath: string; imagePath: string };
  setThumbnailFromImage: { gamePath: string; imagePath: string };

  // 검색 및 필터링 관련
  searchGames: { sourcePaths: string[]; searchQuery: SearchQuery };
  getRandomGame: { sourcePaths: string[]; searchQuery: SearchQuery };
  toggleFavorite: { path: string };
  toggleHidden: { path: string };
  toggleClear: { path: string };
  getAutocompleteSuggestions: {
    prefix: string;
    query: string;
  };

  // 게임 상세 정보 관련
  getGameDetail: { path: string };
  openOriginalSite: { path: string };

  // 메타데이터 수정
  updateGameMetadata: {
    path: string;
    metadata: Partial<
      Pick<
        GameItem,
        "title" | "originalTitle" | "translatedTitle" | "publishDate"
      > & { memo: string | null }
    >;
  };
  updateRating: { path: string; rating: number | null };

  // 관계 데이터 관리
  addMaker: { path: string; name: string };
  removeMaker: { path: string; name: string };
  addCategory: { path: string; name: string };
  removeCategory: { path: string; name: string };
  addTag: { path: string; name: string };
  removeTag: { path: string; name: string };

  // 썸네일 관리
  setThumbnailFromUrl: { path: string; url: string };
  setThumbnailFromFile: { path: string; filePath: string };
  hideThumbnail: { path: string };

  // 실행 파일 관리
  setExecutablePath: { path: string; executablePath: string };
  selectExecutableFile: { gamePath: string };

  // 실행 제외 목록 관리
  getExcludedExecutables: undefined;
  addExcludedExecutable: { executable: string };
  removeExcludedExecutable: { executable: string };

  // 라이브러리 경로 관리
  getLibraryPaths: undefined;
  addLibraryPath: { path: string };
  removeLibraryPath: { path: string };

  // 라이브러리 경로 표시 토글
  toggleLibraryPathVisibility: { path: string };
  getDisabledLibraryPaths: undefined;
  setAllLibraryPathsDisabled: { enabled: boolean }; // true=모두 활성화, false=모두 비활성화

  // 라이브러리 경로 오프라인 토글
  toggleLibraryPathOffline: { path: string };
  getOfflineLibraryPaths: undefined;

  // 번역 관련
  translateTitle: { path: string; force?: boolean };
  translateAllTitles: { force?: boolean };
  getTranslationSettings: undefined;
  setTranslationSettings: {
    settings: {
      showTranslated: boolean;
      autoTranslate: boolean;
      titleDisplayPriority?: TitleDisplayMode[];
    };
  };

  // 백그라운드 작업 상태
  getJobStatus: undefined;
  runFullSync: { sourcePaths: string[] };

  // 실행 중인 게임
  getRunningGames: undefined;

  // 마지막 갱신 시간 관련
  lastRefreshedSet: { timestamp: string };
  lastRefreshedGet: undefined;

  // 라이브러리 스캔 기록 관련
  getLibraryScanHistory: { path: string };
  getAllLibraryScanHistory: undefined;

  // 통합 설정 관리
  getAllSettings: undefined;
  updateSettings: { settings: Partial<StoreSchema> };

  // 플레이 타임 관련
  getPlayTime: { path: string };
  getPlaySessions: { path: string; limit?: number };

  // 자동 업데이트 관련
  checkForUpdate: undefined;
  downloadUpdate: undefined;
  installUpdate: undefined;
  getAutoUpdateSettings: undefined;
  setAutoUpdateSettings: { settings: { checkOnStartup: boolean } };

  // 중복 게임 관리
  findDuplicates: DuplicateSearchOptions;
  // permanent: 휴지통을 거치지 않고 영구 삭제 (네트워크 드라이브 등 휴지통 이동 실패 시)
  deleteGames: { paths: string[]; permanent?: boolean };

  // 체인지로그 관련
  getChangelog: {
    currentVersion: string;
    mode: "afterVersion" | "recent";
  };

  // 썸네일 마이그레이션
  migrateThumbnails: { sourceFolder: string };

  // 데이터 폴더 열기
  openDataFolder: undefined;

  // 이미지 일괄 변환
  convertImagesToWebp: undefined;

  // 대시보드 통계
  getDashboardStats: undefined;
  getLibraryStorageSize: undefined;

  // 다중 선택 일괄 조작
  batchToggleGames: {
    paths: string[];
    field: "is_favorite" | "is_hidden" | "is_clear";
    value: boolean;
  };

  // 디버그 데이터 내보내기
  exportDebugData: { includeDb: boolean };

  // 게임 목록 내보내기
  exportGameList: { columns: ExportColumnId[]; includeHeader: boolean };
  getGameExportPreview: undefined;

  // 목록 대조
  checkGameList: { text: string };
  fetchListCheckPreview: { provider: string; externalId: string };
  fetchListCheckImage: { url: string };

  // GitHub 이슈 열기
  openGitHubIssue: undefined;

  // 버그 제보·건의
  submitFeedback: {
    kind: "bug" | "idea";
    content: string;
    /** 빈 문자열이면 이메일 없음 */
    email: string;
    attachDebug: boolean;
    includeDb: boolean;
  };

  // 도움말 조회 이력 관련
  getViewedHelpCards: undefined;
  markHelpCardsViewed: { cardIds: string[] };

  // 파일명 관리
  previewRename: { template: string };
  executeRename: { items: RenameExecuteItem[] };

  // AI 연동(MCP 서버)
  getMcpStatus: undefined;
}

// Main → Renderer 페이로드
export interface IpcMainEventMap {
  listRefreshed: {
    addedCount: number;
    deletedCount: number;
  };
  unmeasuredSizeCount: { count: number };
  message: { type: "info" | "success" | "error" | "warning"; message: string };
  windowMaximized: undefined;
  windowUnmaximized: undefined;

  // 컬렉터 관련
  collectorDone: {
    gamePath: string;
    success: boolean;
    error?: string;
    alreadyCollected?: boolean;
  };
  allCollectorsDone: { total: number; success: number; failed: number };

  // 썸네일 관련
  thumbnailDone: { gamePath: string; thumbnailPath: string };

  // 검색 및 필터링 관련
  searchedGames: {
    games: GameItem[];
    totalCount: number;
    libraryTotalCount: number;
    hasMore: boolean;
  };
  randomGame: { game: GameItem | null };
  gameToggled: {
    path: string;
    field: "is_favorite" | "is_hidden" | "is_clear";
    value: boolean;
  };
  autocompleteSuggestions: {
    prefix: string;
    query: string;
    suggestions: string[];
  };

  // 다이얼로그
  selectFolder: { filePaths: string[] | undefined };
  selectFile: { filePaths: string[] | undefined };
  selectProgram: { filePaths: string[] | undefined };

  // 게임 상세 정보 관련
  gameDetail: { game: GameDetailItem | null };

  // 원본 사이트 열기
  openOriginalSite: void;

  // 메타데이터 수정
  gameMetadataUpdated: { path: string };
  ratingUpdated: { path: string; rating: number | null };

  // 관계 데이터 관리
  makerAdded: { path: string; name: string };
  makerRemoved: { path: string; name: string };
  categoryAdded: { path: string; name: string };
  categoryRemoved: { path: string; name: string };
  tagAdded: { path: string; name: string };
  tagRemoved: { path: string; name: string };

  // 게임 실행
  gamePlayed: { executablePath: string };
  gamePlayedWithCheat: { executablePath: string };
  cheatInjectionRestored: { path: string; success: boolean };

  // 썸네일 관리
  thumbnailSet: { path: string; thumbnailPath: string };
  thumbnailHidden: { path: string };
  unusedThumbnailsCleaned: { deletedCount: number; freedSpace: number };
  gameImagesLoaded: { images: GameImageItem[] };
  gameImagesAdded: { paths: string[]; failed: number };

  // 실행 파일 관리
  executablePathSet: { path: string; executablePath: string };
  executableFileSelected: { filePaths: string[] | undefined };

  // 실행 제외 목록 관리
  excludedExecutables: { executables: string[] };
  excludedExecutableAdded: { executable: string };
  excludedExecutableRemoved: { executable: string };

  // 라이브러리 경로 관리
  libraryPaths: { paths: string[] };
  libraryPathAdded: { path: string };
  libraryPathRemoved: { path: string; deletedGameCount: number };

  // 라이브러리 경로 표시 토글
  libraryPathVisibilityToggled: { path: string; isDisabled: boolean };
  disabledLibraryPaths: { paths: string[] };
  allLibraryPathsDisabledSet: { enabled: boolean; disabledPaths: string[] };

  // 라이브러리 경로 오프라인 토글
  libraryPathOfflineToggled: { path: string; isOffline: boolean };
  offlineLibraryPaths: { paths: string[] };

  // 번역 관련
  translationDone: { path: string; translatedTitle: string; source: string };
  allTranslationsDone: { total: number; success: number; failed: number };
  translationSettings: {
    settings: {
      showTranslated: boolean;
      autoTranslate: boolean;
      titleDisplayPriority?: TitleDisplayMode[];
    };
  };

  // 마지막 갱신 시간 관련
  lastRefreshedLoaded: { timestamp: string | null };

  // 라이브러리 스캔 기록 관련
  libraryScanHistory: { path: string; history: LibraryScanInfo | null };
  allLibraryScanHistory: { history: Record<string, LibraryScanInfo> };

  // 자동 스캔 완료
  autoScanDone: { addedCount: number; deletedCount: number };

  // 통합 설정 관리
  allSettings: { settings: StoreSchema };
  settingsUpdated: { settings: StoreSchema };

  // AI 연동(MCP 서버)
  mcpStatus: McpStatus;
  mcpStatusChanged: McpStatus;
  externalDataChanged: ExternalDataChangedPayload;

  // 백그라운드 작업 상태
  jobStatusChanged: JobStatus;
  jobFinished: JobFinishedPayload;

  // 비게임 콘텐츠 안내
  nonGameContentSkipped: { count: number };

  // 플레이 타임 관련
  playTimeLoaded: { path: string; totalPlayTime: number };
  playSessionsLoaded: { sessions: PlaySession[] };
  gameSessionEnded: {
    path: string;
    durationSeconds: number;
    totalPlayTime: number;
    wasCheatMode?: boolean;
  };
  runningGamesChanged: RunningGame[];

  // 자동 업데이트 관련
  updateChecking: undefined;
  updateAvailable: {
    version: string;
    releaseDate: string;
    isPortable: boolean;
  };
  updateNotAvailable: undefined;
  updateDownloadProgress: {
    percent: number;
    transferred: number;
    total: number;
  };
  updateDownloaded: { version: string };
  updateError: { error: string };

  // 중복 게임 관리
  duplicatesFound: { groups: DuplicateGroup[] };
  gamesDeleted: {
    deletedCount: number;
    /** 휴지통 이동(또는 영구 삭제)에 실패해 삭제하지 않은 게임 */
    failed: { path: string; title: string; message: string }[];
  };

  // 체인지로그 관련
  changelogResult: {
    releases: Array<{
      version: string;
      name: string;
      body: string;
      publishedAt: string;
      htmlUrl: string;
    }>;
  };

  // 썸네일 마이그레이션
  thumbnailsMigrated: {
    successCount: number;
    skipCount: number;
    failCount: number;
  };

  // 데이터 폴더 열기
  dataFolderOpened: { path: string };

  // 이미지 일괄 변환
  imagesConvertedToWebp: {
    total: number;
    converted: number;
    failed: number;
    freedBytes: number;
  };

  // 다중 선택 일괄 조작
  batchToggled: {
    field: "is_favorite" | "is_hidden" | "is_clear";
    updatedCount: number;
  };

  // 대시보드 통계
  dashboardStats: { stats: DashboardStats };
  libraryStorageSize: LibraryStorageInfo;

  // 디버그 데이터 내보내기
  debugDataExported: { path: string } | null;

  // 게임 목록 내보내기
  gameListExported: { path: string } | null;
  exportPreviewLoaded: { games: GameItem[] };

  // 목록 대조
  gameListChecked: { rows: ListCheckResultRow[] };
  listCheckPreviewFetched: {
    /** 대표 이미지 data URL */
    thumbnail: string | null;
    /** 샘플 이미지 원본 URL (fetchListCheckImage로 받아옴) */
    images: string[];
    info: ListCheckPreviewInfo | null;
  };
  listCheckImageFetched: { dataUrl: string | null };

  // GitHub 이슈 열기
  gitHubIssueOpened: void;

  // 버그 제보·건의
  feedbackSubmitted:
    | { ok: true; id: number }
    | {
        ok: false;
        reason: "too-large" | "rate-limited" | "failed";
        /** too-large일 때 첨부 파일 크기 (Worker가 거절한 경우엔 없음) */
        size?: number;
      };

  // 도움말 조회 이력 관련
  viewedHelpCards: { cardIds: string[] };
  helpCardsViewed: { cardIds: string[] };

  // 파일명 관리
  renamePreviewed: { items: RenamePreviewItem[] };
  renameExecuted: {
    successCount: number;
    failures: RenameFailure[];
  };
}

/**
 * invoke 채널별 반환 타입 — preload·렌더러의 invoke와 main의 registerIpc가 함께 쓴다
 */
export type IpcInvokeReturn = {
  refreshList: IpcMainEventMap["listRefreshed"];
  countUnmeasuredSize: IpcMainEventMap["unmeasuredSizeCount"];
  playGame: IpcMainEventMap["gamePlayed"];
  openFolder: void;
  minimizeWindow: void;
  maximizeWindow: void;
  closeWindow: void;
  selectFolder: IpcMainEventMap["selectFolder"];
  selectFile: IpcMainEventMap["selectFile"];
  selectProgram: IpcMainEventMap["selectProgram"];
  runCollector: IpcMainEventMap["collectorDone"];
  runAllCollectors: JobStartResult;
  getNewCookie: string | undefined;
  resolveBotBlock: void; // 봇 차단 해결 완료/취소
  downloadThumbnail: IpcMainEventMap["thumbnailDone"];
  deleteThumbnail: void;
  searchGames: IpcMainEventMap["searchedGames"];
  getRandomGame: IpcMainEventMap["randomGame"];
  toggleFavorite: IpcMainEventMap["gameToggled"];
  toggleHidden: IpcMainEventMap["gameToggled"];
  toggleClear: IpcMainEventMap["gameToggled"];
  getAutocompleteSuggestions: IpcMainEventMap["autocompleteSuggestions"];
  getGameDetail: IpcMainEventMap["gameDetail"];
  openOriginalSite: void;
  updateGameMetadata: IpcMainEventMap["gameMetadataUpdated"];
  updateRating: IpcMainEventMap["ratingUpdated"];
  addMaker: IpcMainEventMap["makerAdded"];
  removeMaker: IpcMainEventMap["makerRemoved"];
  addCategory: IpcMainEventMap["categoryAdded"];
  removeCategory: IpcMainEventMap["categoryRemoved"];
  addTag: IpcMainEventMap["tagAdded"];
  removeTag: IpcMainEventMap["tagRemoved"];
  setThumbnailFromUrl: IpcMainEventMap["thumbnailSet"];
  setThumbnailFromFile: IpcMainEventMap["thumbnailSet"];
  hideThumbnail: IpcMainEventMap["thumbnailHidden"];
  cleanUnusedThumbnails: IpcMainEventMap["unusedThumbnailsCleaned"];
  setExecutablePath: IpcMainEventMap["executablePathSet"];
  selectExecutableFile: IpcMainEventMap["executableFileSelected"];
  getExcludedExecutables: IpcMainEventMap["excludedExecutables"];
  addExcludedExecutable: IpcMainEventMap["excludedExecutableAdded"];
  removeExcludedExecutable: IpcMainEventMap["excludedExecutableRemoved"];
  getLibraryPaths: IpcMainEventMap["libraryPaths"];
  addLibraryPath: IpcMainEventMap["libraryPathAdded"];
  removeLibraryPath: IpcMainEventMap["libraryPathRemoved"];
  toggleLibraryPathVisibility: IpcMainEventMap["libraryPathVisibilityToggled"];
  getDisabledLibraryPaths: IpcMainEventMap["disabledLibraryPaths"];
  setAllLibraryPathsDisabled: IpcMainEventMap["allLibraryPathsDisabledSet"];
  toggleLibraryPathOffline: IpcMainEventMap["libraryPathOfflineToggled"];
  getOfflineLibraryPaths: IpcMainEventMap["offlineLibraryPaths"];
  translateTitle: IpcMainEventMap["translationDone"];
  translateAllTitles: JobStartResult;
  getTranslationSettings: IpcMainEventMap["translationSettings"];
  setTranslationSettings: void;
  getJobStatus: IpcMainEventMap["jobStatusChanged"];
  getRunningGames: IpcMainEventMap["runningGamesChanged"];
  runFullSync: JobStartResult;
  lastRefreshedSet: void;
  lastRefreshedGet: IpcMainEventMap["lastRefreshedLoaded"];
  getLibraryScanHistory: IpcMainEventMap["libraryScanHistory"];
  getAllLibraryScanHistory: IpcMainEventMap["allLibraryScanHistory"];
  autoScanDone: IpcMainEventMap["autoScanDone"];
  getAllSettings: IpcMainEventMap["allSettings"];
  updateSettings: IpcMainEventMap["settingsUpdated"];
  getGameImages: IpcMainEventMap["gameImagesLoaded"];
  addGameImageFromUrl: IpcMainEventMap["gameImagesAdded"];
  addGameImagesFromFiles: IpcMainEventMap["gameImagesAdded"];
  deleteGameImage: void;
  setThumbnailFromImage: void;
  migrateThumbnails: IpcMainEventMap["thumbnailsMigrated"];
  getPlayTime: IpcMainEventMap["playTimeLoaded"];
  getPlaySessions: IpcMainEventMap["playSessionsLoaded"];

  // 자동 업데이트 관련
  checkForUpdate: { isPortable: boolean };
  downloadUpdate: void;
  installUpdate: void;
  getAutoUpdateSettings: { settings: { checkOnStartup: boolean } };
  setAutoUpdateSettings: { settings: { checkOnStartup: boolean } };

  // 다중 선택 일괄 조작
  batchToggleGames: IpcMainEventMap["batchToggled"];

  // 중복 게임 관리
  findDuplicates: IpcMainEventMap["duplicatesFound"];
  deleteGames: IpcMainEventMap["gamesDeleted"];

  // 치트 플러그인 관련
  detectRpgMaker: { isRpgMaker: boolean; version: "mv" | "mz" | null };
  playGameWithCheat: IpcMainEventMap["gamePlayedWithCheat"];

  // 체인지로그 관련
  getChangelog: IpcMainEventMap["changelogResult"];

  // 데이터 폴더 열기
  openDataFolder: IpcMainEventMap["dataFolderOpened"];
  convertImagesToWebp: IpcMainEventMap["imagesConvertedToWebp"];

  // 대시보드 통계
  getDashboardStats: IpcMainEventMap["dashboardStats"];
  getLibraryStorageSize: IpcMainEventMap["libraryStorageSize"];

  // 디버그 데이터 내보내기
  exportDebugData: IpcMainEventMap["debugDataExported"];

  // 게임 목록 내보내기
  exportGameList: IpcMainEventMap["gameListExported"];
  getGameExportPreview: IpcMainEventMap["exportPreviewLoaded"];

  // 목록 대조
  checkGameList: IpcMainEventMap["gameListChecked"];
  fetchListCheckPreview: IpcMainEventMap["listCheckPreviewFetched"];
  fetchListCheckImage: IpcMainEventMap["listCheckImageFetched"];

  // GitHub 이슈 열기
  openGitHubIssue: IpcMainEventMap["gitHubIssueOpened"];

  // 버그 제보·건의
  submitFeedback: IpcMainEventMap["feedbackSubmitted"];

  // 도움말 조회 이력 관련
  getViewedHelpCards: IpcMainEventMap["viewedHelpCards"];
  markHelpCardsViewed: IpcMainEventMap["helpCardsViewed"];

  // 파일명 관리
  previewRename: IpcMainEventMap["renamePreviewed"];
  executeRename: IpcMainEventMap["renameExecuted"];

  // AI 연동(MCP 서버)
  getMcpStatus: IpcMainEventMap["mcpStatus"];
};

/** 채널의 반환 타입 (enum 멤버를 넘겨도 문자열 값으로 찾는다) */
export type IpcInvokeReturnOf<C extends string> =
  `${C}` extends keyof IpcInvokeReturn ? IpcInvokeReturn[`${C}`] : never;

// 대시보드 통계
export interface DashboardStats {
  overview: {
    totalGames: number;
    favoriteCount: number;
    clearedCount: number;
    clearedRate: number; // 0~100
    totalPlayTime: number; // 초
    averageRating: number | null;
    thisWeekPlayTime: number; // 초
    thisMonthPlayTime: number; // 초
  };
  topPlayedGames: Array<{
    path: string;
    title: string;
    thumbnail: string | null;
    totalPlayTime: number;
  }>;
  longestSession: {
    gameTitle: string;
    durationSeconds: number;
    startedAt: string;
  } | null;
  mostNeglectedGames: Array<{
    path: string;
    title: string;
    thumbnail: string | null;
    createdAt: string;
  }>;
  monthlyPlayTime: Array<{
    month: string;
    totalSeconds: number;
    sessionCount: number;
  }>;
  hourlyPattern: Array<{
    hour: number;
    totalSeconds: number;
    sessionCount: number;
  }>;
  weekdayPattern: Array<{
    weekday: number;
    totalSeconds: number;
    sessionCount: number;
  }>;
  ratingDistribution: Array<{
    rating: number;
    count: number;
  }>;
  topMakers: Array<{
    name: string;
    count: number;
  }>;
  categoryDistribution: Array<{
    name: string;
    count: number;
  }>;
  tagDistribution: Array<{
    name: string;
    count: number;
  }>;
  providerDistribution: Array<{
    provider: string;
    count: number;
  }>;
  yearDistribution: Array<{
    year: number;
    count: number;
  }>;
}

export interface LibraryStorageInfo {
  totalSize: number;
  /** 용량을 아직 측정하지 않아 합계에 빠진 게임 수 */
  unmeasuredCount: number;
  libraries: Array<{
    path: string;
    size: number;
    gameCount: number;
  }>;
}
