import { registerIpc } from "./utils/ipc-wrapper.js";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat.js";
import { app, BrowserWindow, dialog, ipcMain, session, shell } from "electron";
import windowStateKeeper from "electron-window-state";
import { join } from "path";
import { dbManager } from "./db/db-manager.js";
import { IpcMainSend, IpcRendererSend } from "./events.js";
import { createLogger, initLogging } from "./utils/logger.js";

// 핸들러 임포트
import * as AutoUpdateHandlers from "./handlers/autoUpdate.js";
import * as CollectorHandlers from "./handlers/collector.js";
import {
  selectExecutableFileHandler,
  selectFileHandler,
  selectFolderHandler,
  selectProgramHandler,
} from "./handlers/dialog.js";
import { registerHandlers as registerGameDetailHandlers } from "./handlers/gameDetail.js";
import * as GameImagesHandlers from "./handlers/gameImages.js";
import { registerHandlers as registerGameUpdateHandlers } from "./handlers/gameUpdate.js";
import {
  addExcludedExecutableHandler,
  addLibraryPathHandler,
  autoScanLibraries,
  batchToggleGamesHandler,
  countUnmeasuredSizeHandler,
  getAllLibraryScanHistoryHandler,
  getAutocompleteSuggestionsHandler,
  getExcludedExecutablesHandler,
  getLastRefreshedHandler,
  getLibraryPathsHandler,
  getLibraryScanHistoryHandler,
  getPlaySessionsHandler,
  getPlayTimeHandler,
  getRandomGameHandler,
  openFolderHandler,
  openOriginalSiteHandler,
  playGameHandler,
  refreshListHandler,
  removeExcludedExecutableHandler,
  removeLibraryPathHandler,
  searchGamesHandler,
  setExecutablePathHandler,
  setLastRefreshedHandler,
  toggleGameHandler,
} from "./handlers/home.js";
import { getScanOnFocus } from "./store.js";
import { notifyNonGameContentSkipped } from "./services/non-game-hint.js";
import {
  getAllSettingsHandler,
  getViewedHelpCardsHandler,
  markHelpCardsViewedHandler,
  openDataFolderHandler,
  updateSettingsHandler,
} from "./handlers/setting.js";
import * as ThumbnailHandlers from "./handlers/thumbnail.js";
import * as TranslationHandlers from "./handlers/translation.js";
import * as DuplicatesHandlers from "./handlers/duplicates.js";
import * as RenameHandlers from "./handlers/rename.js";
import {
  getDashboardStatsHandler,
  getLibraryStorageSizeHandler,
} from "./handlers/dashboard.js";
import { setupChangelogHandler } from "./handlers/changelog.js";
import {
  exportDebugDataHandler,
  openGitHubIssueHandler,
} from "./handlers/debugExport.js";
import { submitFeedbackHandler } from "./handlers/feedback.js";
import {
  exportGameListHandler,
  getGameExportPreviewHandler,
} from "./handlers/exportGameList.js";
import {
  checkGameListHandler,
  fetchListCheckImageHandler,
  fetchListCheckPreviewHandler,
} from "./handlers/listCheck.js";
import { registerCheatHandlers } from "./handlers/cheat.js";
import {
  closeWindowHandler,
  maximizeWindowHandler,
  minimizeWindowHandler,
} from "./handlers/windows.js";
import {
  getDisabledLibraryPathsHandler,
  setAllLibraryPathsDisabledHandler,
  toggleLibraryPathVisibilityHandler,
} from "./handlers/libraryPathVisibility.js";
import {
  getOfflineLibraryPathsHandler,
  toggleLibraryPathOfflineHandler,
} from "./handlers/libraryPathOffline.js";
import {
  getRunningGamesHandler,
  processMonitor,
} from "./services/ProcessMonitor.js";
import { cheatInjector } from "./services/cheat-injector.js";
import { importLegacySettings } from "./services/settings-import.js";
import { autoUpdaterService } from "./services/AutoUpdater.js";
import {
  getAutoScanOnStartup,
  getAutoUpdateSettings,
  getMcpSettings,
} from "./store.js";
import { getMcpStatusHandler } from "./handlers/mcp.js";
import {
  applyMcpSettings,
  onMcpStatusChange,
  stopMcpServer,
} from "./mcp/server.js";
import { broadcast } from "./utils/broadcast.js";
import { getJobStatusHandler } from "./services/job-registry.js";
import { runFullSyncHandler } from "./handlers/sync.js";

initLogging();
const mainLog = createLogger("Main");
dayjs.extend(customParseFormat);

// [개발용] Chrome DevTools Protocol 포트 개방.
//
// 외부 디버깅 도구(chrome-devtools-mcp 등)가 --browserUrl로 이 포트에 붙어
// 렌더러를 검사합니다. app.whenReady() 이전에 걸어야 적용됩니다.
// 패키징된 앱에서는 절대 열지 않습니다.
if (process.env.NODE_ENV === "development") {
  app.commandLine.appendSwitch("remote-debugging-port", "9222");
}

mainLog.info(
  `앱 시작: v${app.getVersion()} (Electron ${process.versions.electron}, ${process.platform}-${process.arch}, ${app.isPackaged ? "패키지" : "개발"})`,
);

let mainWindow: BrowserWindow;
let list: string[];

function createWindow() {
  let mainWindowState = windowStateKeeper({
    defaultWidth: 1000,
    defaultHeight: 800,
  });

  mainWindow = new BrowserWindow({
    x: mainWindowState.x,
    y: mainWindowState.y,
    width: mainWindowState.width,
    height: mainWindowState.height,
    icon: join(import.meta.dirname, "./static/icon.ico"),
    titleBarStyle: "hidden",
    webPreferences: {
      sandbox: false,
      nodeIntegration: true,
      contextIsolation: true,
      webSecurity: false,
      preload: join(import.meta.dirname, "./preload.js"),
    },
  });
  mainWindow.setMenu(null);
  mainWindowState.manage(mainWindow);

  if (process.env.NODE_ENV === "development") {
    const rendererPort = process.argv[2];
    mainWindow.loadURL(`http://localhost:${rendererPort}`).then(() => {});
    mainWindow.webContents.openDevTools({ mode: "detach" });
    // 개발 환경에서만 상태 저장 수동 (개발의 경우 정상 종료가 아니라 상태 저장이 안됨)
    const handleDevWindowStore = () => {
      mainWindowState.saveState(mainWindow);
    };
    mainWindow
      .addListener("move", handleDevWindowStore)
      .addListener("resize", handleDevWindowStore)
      .addListener("maximize", handleDevWindowStore)
      .addListener("unmaximize", handleDevWindowStore);
  } else {
    mainWindow
      .loadFile(join(app.getAppPath(), "renderer", "index.html"))
      .then(() => {});
  }

  mainWindow.on("enter-full-screen", () => {
    // 전체화면 진입 이벤트 (필요시 구현)
  });

  /**
   * URL이 외부 링크인지 확인 (내부 파일/localhost 제외)
   */
  const isExternalUrl = (url: string): boolean => {
    try {
      const urlObj = new URL(url);
      return urlObj.protocol !== "file:";
    } catch {
      return false;
    }
  };

  // target="_blank" 링크 및 window.open() 처리
  mainWindow.webContents.setWindowOpenHandler((details) => {
    if (isExternalUrl(details.url)) {
      shell.openExternal(details.url);
    }
    return { action: "deny" };
  });

  // 일반 <a href> 링크 처리
  mainWindow.webContents.on("will-navigate", (event, url) => {
    // 내부 내비게이션은 허용
    if (url.startsWith("file://") || url.startsWith("http://localhost")) {
      return;
    }
    // 외부 링크는 차단하고 외부 브라우저로 열기
    event.preventDefault();
    shell.openExternal(url);
  });

  // 브라우저 단축키 처리
  mainWindow.webContents.on("before-input-event", (event, input) => {
    // keyUp은 무시: 다른 창(탐색기 등)을 Ctrl+W로 닫으면 포커스가 넘어온 뒤
    // 떼는 입력만 이 창에 도착해 앱까지 닫히던 문제 방지
    if (input.type !== "keyDown") return;
    const key = input.key.toLowerCase();
    // Ctrl + R: 페이지 새로고침
    if (key === "r" && (input.control || input.meta)) {
      event.preventDefault();
      mainWindow.webContents.reload();
    }
    // Ctrl + W: 현재 창 닫기
    else if (key === "w" && (input.control || input.meta)) {
      event.preventDefault();
      mainWindow.close();
    }
    // F12: 개발자 도구 토글
    else if (input.key === "F12") {
      event.preventDefault();
      mainWindow.webContents.toggleDevTools();
    }
    // Ctrl + Shift + C: 개발자 도구 토글
    else if (key === "c" && (input.control || input.meta) && input.shift) {
      event.preventDefault();
      mainWindow.webContents.toggleDevTools();
    }
  });

  mainWindow.webContents.on("did-finish-load", () => {
    if (Array.isArray(list) && list.length > 0) {
      list = [];
    }
  });

  // 윈도우 상태 변경 이벤트 리스너
  mainWindow.on("maximize", () => {
    mainWindow.webContents.send(IpcMainSend.WindowMaximized);
  });

  mainWindow.on("unmaximize", () => {
    mainWindow.webContents.send(IpcMainSend.WindowUnmaximized);
  });

  // ProcessMonitor에 메인 윈도우 설정
  processMonitor.setMainWindow(mainWindow);

  // AutoUpdater에 메인 윈도우 설정
  autoUpdaterService.setMainWindow(mainWindow);

  // 윈도우 포커스 시 라이브러리 변경 감지 스캔
  mainWindow.on("focus", async () => {
    if (!(await getScanOnFocus())) return;
    autoScanLibraries()
      .then((result) => {
        if (result.addedCount > 0 || result.deletedCount > 0) {
          mainWindow.webContents.send(IpcMainSend.AutoScanDone, result);
        }
      })
      .catch((err) => mainLog.error("포커스 스캔 오류:", err));
  });
}

/**
 * IPC 핸들러 등록
 */
function registerIpcHandlers() {
  // ========== 게임 목록 관련 ==========
  registerIpc(ipcMain, IpcRendererSend.RefreshList, refreshListHandler);
  registerIpc(
    ipcMain,
    IpcRendererSend.CountUnmeasuredSize,
    countUnmeasuredSizeHandler,
  );

  // ========== 게임 실행 관련 ==========
  registerIpc(ipcMain, IpcRendererSend.PlayGame, playGameHandler);
  registerIpc(ipcMain, IpcRendererSend.OpenFolder, openFolderHandler);

  // ========== 윈도우 제어 ==========
  registerIpc(ipcMain, IpcRendererSend.MinimizeWindow, minimizeWindowHandler);
  registerIpc(ipcMain, IpcRendererSend.MaximizeWindow, maximizeWindowHandler);
  registerIpc(ipcMain, IpcRendererSend.CloseWindow, closeWindowHandler);

  // ========== 다이얼로그 ==========
  registerIpc(ipcMain, IpcRendererSend.SelectFolder, selectFolderHandler);
  registerIpc(ipcMain, IpcRendererSend.SelectFile, selectFileHandler);
  registerIpc(ipcMain, IpcRendererSend.SelectProgram, selectProgramHandler);
  registerIpc(
    ipcMain,
    IpcRendererSend.SelectExecutableFile,
    selectExecutableFileHandler,
  );

  // ========== 컬렉터 관련 ==========
  registerIpc(
    ipcMain,
    IpcRendererSend.RunCollector,
    CollectorHandlers.runCollectorHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.RunAllCollectors,
    CollectorHandlers.runAllCollectorsHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.GetNewCookie,
    CollectorHandlers.getNewCookie,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.ResolveBotBlock,
    CollectorHandlers.resolveBotBlockHandler,
  );

  // ========== 썸네일 관련 ==========
  registerIpc(
    ipcMain,
    IpcRendererSend.DownloadThumbnail,
    ThumbnailHandlers.downloadThumbnailHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.DeleteThumbnail,
    ThumbnailHandlers.deleteThumbnailHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.CleanUnusedThumbnails,
    ThumbnailHandlers.cleanUnusedThumbnailsHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.MigrateThumbnails,
    ThumbnailHandlers.migrateThumbnailsHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.ConvertImagesToWebp,
    ThumbnailHandlers.convertImagesToWebpHandler,
  );

  // ========== 게임 이미지 관련 ==========
  registerIpc(
    ipcMain,
    IpcRendererSend.GetGameImages,
    GameImagesHandlers.getGameImagesHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.AddGameImageFromUrl,
    GameImagesHandlers.addGameImageFromUrlHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.AddGameImagesFromFiles,
    GameImagesHandlers.addGameImagesFromFilesHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.DeleteGameImage,
    GameImagesHandlers.deleteGameImageHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.SetThumbnailFromImage,
    GameImagesHandlers.setThumbnailFromImageHandler,
  );

  // ========== 검색 및 필터링 관련 ==========
  registerIpc(ipcMain, IpcRendererSend.SearchGames, searchGamesHandler);
  registerIpc(ipcMain, IpcRendererSend.GetRandomGame, getRandomGameHandler);
  registerIpc(ipcMain, IpcRendererSend.ToggleFavorite, (event, payload) =>
    toggleGameHandler(event, payload, "is_favorite"),
  );
  registerIpc(ipcMain, IpcRendererSend.ToggleHidden, (event, payload) =>
    toggleGameHandler(event, payload, "is_hidden"),
  );
  registerIpc(ipcMain, IpcRendererSend.ToggleClear, (event, payload) =>
    toggleGameHandler(event, payload, "is_clear"),
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.BatchToggleGames,
    batchToggleGamesHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.GetAutocompleteSuggestions,
    getAutocompleteSuggestionsHandler,
  );

  // ========== 게임 상세 정보 관련 ==========
  registerGameDetailHandlers();
  registerGameUpdateHandlers();

  // ========== 원본 사이트 열기 ==========
  registerIpc(
    ipcMain,
    IpcRendererSend.OpenOriginalSite,
    openOriginalSiteHandler,
  );

  // ========== 실행 파일 관리 ==========
  registerIpc(
    ipcMain,
    IpcRendererSend.SetExecutablePath,
    setExecutablePathHandler,
  );

  // ========== 실행 제외 목록 관리 ==========
  registerIpc(
    ipcMain,
    IpcRendererSend.GetExcludedExecutables,
    getExcludedExecutablesHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.AddExcludedExecutable,
    addExcludedExecutableHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.RemoveExcludedExecutable,
    removeExcludedExecutableHandler,
  );

  // ========== 라이브러리 경로 관리 ==========
  registerIpc(ipcMain, IpcRendererSend.GetLibraryPaths, getLibraryPathsHandler);
  registerIpc(ipcMain, IpcRendererSend.AddLibraryPath, addLibraryPathHandler);
  registerIpc(
    ipcMain,
    IpcRendererSend.RemoveLibraryPath,
    removeLibraryPathHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.ToggleLibraryPathVisibility,
    toggleLibraryPathVisibilityHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.GetDisabledLibraryPaths,
    getDisabledLibraryPathsHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.SetAllLibraryPathsDisabled,
    setAllLibraryPathsDisabledHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.ToggleLibraryPathOffline,
    toggleLibraryPathOfflineHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.GetOfflineLibraryPaths,
    getOfflineLibraryPathsHandler,
  );

  // ========== 번역 관련 ==========
  registerIpc(
    ipcMain,
    IpcRendererSend.TranslateTitle,
    TranslationHandlers.translateTitleHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.TranslateAllTitles,
    TranslationHandlers.translateAllTitlesHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.GetTranslationSettings,
    TranslationHandlers.getTranslationSettingsHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.SetTranslationSettings,
    TranslationHandlers.setTranslationSettingsHandler,
  );

  // ========== 마지막 갱신 시간 관련 ==========
  registerIpc(
    ipcMain,
    IpcRendererSend.LastRefreshedSet,
    setLastRefreshedHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.LastRefreshedGet,
    getLastRefreshedHandler,
  );
  registerIpc(ipcMain, IpcRendererSend.GetJobStatus, getJobStatusHandler);
  registerIpc(ipcMain, IpcRendererSend.RunFullSync, runFullSyncHandler);
  registerIpc(ipcMain, IpcRendererSend.GetRunningGames, getRunningGamesHandler);

  // ========== 라이브러리 스캔 기록 관련 ==========
  registerIpc(
    ipcMain,
    IpcRendererSend.GetLibraryScanHistory,
    getLibraryScanHistoryHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.GetAllLibraryScanHistory,
    getAllLibraryScanHistoryHandler,
  );

  // ========== 통합 설정 관리 ==========
  registerIpc(ipcMain, IpcRendererSend.GetAllSettings, getAllSettingsHandler);
  registerIpc(ipcMain, IpcRendererSend.UpdateSettings, updateSettingsHandler);
  registerIpc(ipcMain, IpcRendererSend.OpenDataFolder, openDataFolderHandler);

  // ========== 도움말 조회 이력 ==========
  registerIpc(
    ipcMain,
    IpcRendererSend.GetViewedHelpCards,
    getViewedHelpCardsHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.MarkHelpCardsViewed,
    markHelpCardsViewedHandler,
  );

  // ========== 플레이 타임 관련 ==========
  registerIpc(ipcMain, IpcRendererSend.GetPlayTime, getPlayTimeHandler);
  registerIpc(ipcMain, IpcRendererSend.GetPlaySessions, getPlaySessionsHandler);

  // ========== 자동 업데이트 관련 ==========
  registerIpc(
    ipcMain,
    IpcRendererSend.CheckForUpdate,
    AutoUpdateHandlers.checkForUpdateHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.DownloadUpdate,
    AutoUpdateHandlers.downloadUpdateHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.InstallUpdate,
    AutoUpdateHandlers.installUpdateHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.GetAutoUpdateSettings,
    AutoUpdateHandlers.getAutoUpdateSettingsHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.SetAutoUpdateSettings,
    AutoUpdateHandlers.setAutoUpdateSettingsHandler,
  );

  // ========== 중복 게임 관리 ==========
  registerIpc(
    ipcMain,
    IpcRendererSend.FindDuplicates,
    DuplicatesHandlers.findDuplicatesHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.DeleteGames,
    DuplicatesHandlers.deleteGamesHandler,
  );

  // ========== 파일명 관리 ==========
  registerIpc(
    ipcMain,
    IpcRendererSend.PreviewRename,
    RenameHandlers.previewRenameHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.ExecuteRename,
    RenameHandlers.executeRenameHandler,
  );

  // ========== 대시보드 통계 ==========
  registerIpc(
    ipcMain,
    IpcRendererSend.GetDashboardStats,
    getDashboardStatsHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.GetLibraryStorageSize,
    getLibraryStorageSizeHandler,
  );

  // ========== 체인지로그 ==========
  setupChangelogHandler(mainWindow);

  // ========== 디버그 데이터 내보내기 ==========
  registerIpc(ipcMain, IpcRendererSend.ExportDebugData, exportDebugDataHandler);

  // ========== 게임 목록 내보내기 ==========
  registerIpc(ipcMain, IpcRendererSend.ExportGameList, exportGameListHandler);
  registerIpc(
    ipcMain,
    IpcRendererSend.GetGameExportPreview,
    getGameExportPreviewHandler,
  );

  // ========== 목록 대조 ==========
  registerIpc(ipcMain, IpcRendererSend.CheckGameList, checkGameListHandler);
  registerIpc(
    ipcMain,
    IpcRendererSend.FetchListCheckPreview,
    fetchListCheckPreviewHandler,
  );
  registerIpc(
    ipcMain,
    IpcRendererSend.FetchListCheckImage,
    fetchListCheckImageHandler,
  );

  // ========== GitHub 이슈 열기 ==========
  registerIpc(ipcMain, IpcRendererSend.OpenGitHubIssue, openGitHubIssueHandler);

  // ========== 버그 제보·건의 ==========
  registerIpc(ipcMain, IpcRendererSend.SubmitFeedback, submitFeedbackHandler);

  // ========== AI 연동(MCP 서버) ==========
  registerIpc(ipcMain, IpcRendererSend.GetMcpStatus, getMcpStatusHandler);

  // ========== 치트 플러그인 관련 ==========
  registerCheatHandlers();
}

// 중복 실행 방지
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    // 두 번째 인스턴스 실행 시 기존 창 활성화
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

app.whenReady().then(async () => {
  let dbInitFailed = false;
  try {
    // 안전한 데이터베이스 초기화 (재시도 포함)
    list = await dbManager.initialize();
  } catch (error) {
    mainLog.error("데이터베이스 초기화 최종 실패:", error);
    // 앱을 끄면 수정 버전을 자동 업데이트로 받을 수 없으므로 안내만 띄우고 계속 시작한다
    dbInitFailed = true;
  }

  // 기존 settings.json → DB 1회 이전 (실패해도 앱 시작은 계속)
  try {
    await importLegacySettings(app.getPath("userData"));
  } catch (error) {
    mainLog.error("기존 설정 이전 실패:", error);
  }

  createWindow();
  registerIpcHandlers();

  if (dbInitFailed) {
    // 닫을 때까지 기다리면 아래의 자동 업데이트 확인이 막힌다
    void dialog.showMessageBox(mainWindow, {
      type: "error",
      title: "데이터베이스 오류",
      message: "데이터베이스를 준비하지 못했습니다.",
      detail:
        "게임 목록과 라이브러리 경로가 보이지 않을 수 있습니다. 데이터 파일을 지우지 말고, 설정의 '버그 제보 · 건의'에서 디버그 정보를 첨부해 알려 주세요.\n\n수정된 버전이 나오면 업데이트로 해결될 수 있습니다.",
    });
  }

  // 치트 미복원 항목 정리 (비정상 종료 후 복원)
  await cheatInjector.restoreAllPending();

  // AI 연동(MCP 서버): 상태 변경을 렌더러에 중계하고, 설정이 켜져 있으면 기동
  onMcpStatusChange((status) => {
    broadcast(IpcMainSend.McpStatusChanged, status);
  });
  applyMcpSettings(await getMcpSettings()).catch((error) =>
    mainLog.error("MCP 서버 기동 오류:", error),
  );

  // 앱 시작 시 자동 스캔 (설정된 경우)
  if (await getAutoScanOnStartup()) {
    // 백그라운드에서 스캔 (UI 로딩 방지)
    setTimeout(async () => {
      try {
        const result = await autoScanLibraries();
        if (result.addedCount > 0) {
          mainLog.info(`자동 스캔 완료: ${result.addedCount}개의 새 게임 추가`);
        }
        // Renderer에 자동 스캔 완료 알림
        mainWindow.webContents.send(IpcMainSend.AutoScanDone, result);
        await notifyNonGameContentSkipped(result.skippedNonGameCount);
      } catch (error) {
        mainLog.error("자동 스캔 오류:", error);
      }
    }, 1000); // 1초 후 실행
  }

  // 앱 시작 시 자동 업데이트 확인 (설정된 경우)
  const autoUpdateSettings = await getAutoUpdateSettings();
  if (autoUpdateSettings.checkOnStartup) {
    setTimeout(async () => {
      try {
        await autoUpdaterService.checkForUpdates();
      } catch (error) {
        mainLog.error("자동 업데이트 확인 오류:", error);
      }
    }, 2000); // 2초 후 실행
  }

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        "Content-Security-Policy": ["script-src 'self'"],
      },
    });
  });

  app.on("activate", function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", function () {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

// 애플리케이션 종료 시 데이터베이스 연결 정리
app.on("before-quit", async () => {
  mainLog.info("앱 종료 처리 시작");
  try {
    // MCP 서버 정지 (열린 연결 포함)
    await stopMcpServer();
    // 모든 활성 게임 세션 종료
    await processMonitor.endAllSessions();
    // 데이터베이스 연결 종료
    await dbManager.destroy();
    mainLog.info("앱 종료 처리 완료");
  } catch (error) {
    mainLog.error("종료 처리 실패:", error);
  }
});
