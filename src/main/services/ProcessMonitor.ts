/**
 * 게임 프로세스 모니터링 서비스
 *
 * .exe 파일만 spawn()으로 실행하여 정확한 종료 감지
 * 그 외 파일(.lnk, .url, 압축파일)은 플레이 타임 추적하지 않음
 */

import { ChildProcess, spawn } from "child_process";
import type { BrowserWindow } from "electron";
import { dirname } from "path";
import { db } from "../db/db-manager.js";
import type { RunningGame } from "../events.js";
import { broadcast } from "../utils/broadcast.js";
import { wrapIpcHandler } from "../utils/ipc-wrapper.js";
import { createLogger } from "../utils/logger.js";
import { getOrCreateUserGameData } from "./user-game-data.js";

const log = createLogger("ProcessMonitor");

interface ActiveSession {
  gamePath: string;
  executablePath: string;
  startedAt: Date;
  process: ChildProcess;
  isCheatMode?: boolean;
  /** 세션 시작 DB 기록 완료. 종료 기록이 시작 기록보다 먼저 쓰이지 않게 기다린다 */
  ready: Promise<void>;
}

/**
 * spawn 결과 대기
 *
 * ENOENT·EACCES(관리자 권한 필요 포함)는 spawn() 반환 뒤 error 이벤트로 온다.
 */
function waitForSpawn(child: ChildProcess): Promise<Error | null> {
  return new Promise((resolve) => {
    const onSpawn = () => {
      child.off("error", onError);
      resolve(null);
    };
    const onError = (err: Error) => {
      child.off("spawn", onSpawn);
      resolve(err);
    };
    child.once("spawn", onSpawn);
    child.once("error", onError);
  });
}

export class ProcessMonitor {
  private activeSessions: Map<string, ActiveSession> = new Map();
  /** spawn 결과를 기다리는 중인 게임 (그 사이 두 번째 실행 방지) */
  private startingSessions: Set<string> = new Set();
  private mainWindow: BrowserWindow | null = null;

  /** 최소 플레이 시간 (초) - 이 시간 미만은 기록하지 않음 */
  private readonly MIN_PLAY_TIME_SECONDS = 60;

  /**
   * 이보다 빨리 끝난 치트 세션은 복원하지 않음 (초)
   *
   * 실행 파일이 실제 게임을 띄우고 바로 종료하는 런처면, 게임이 main.js를 읽기 전에 복원돼 치트가 빠진다.
   * 남은 주입은 다음 치트 실행이나 앱 시작(restoreAllPending) 때 복원된다.
   */
  private readonly CHEAT_RESTORE_MIN_SECONDS = 10;

  /**
   * 메인 윈도우 설정 (이벤트 전송용)
   */
  setMainWindow(window: BrowserWindow): void {
    this.mainWindow = window;
  }

  /**
   * 실행 파일이 .exe인지 확인
   */
  isExeFile(filePath: string): boolean {
    return filePath.toLowerCase().endsWith(".exe");
  }

  /**
   * 게임 세션 시작
   * .exe 파일이면 spawn()으로 실행하고 종료 감지
   * 그 외 파일이거나 프로세스를 띄우지 못하면 false 반환 (호출자가 셸 실행으로 대체)
   */
  async startSession(
    gamePath: string,
    executablePath: string,
    isCheatMode = false,
  ): Promise<boolean> {
    // .exe가 아니면 추적하지 않음
    if (!this.isExeFile(executablePath)) {
      return false;
    }

    // 이미 실행 중인 세션이 있으면 무시
    if (
      this.activeSessions.has(gamePath) ||
      this.startingSessions.has(gamePath)
    ) {
      log.debug(`이미 실행 중인 세션: ${gamePath}`);
      return false;
    }

    this.startingSessions.add(gamePath);
    let gameProcess: ChildProcess;
    try {
      // detached: false면 Windows에서 런처 종료 시 job object째 게임도 강제 종료된다.
      // unref()는 하지 않으므로 close 이벤트(플레이 시간 기록)는 그대로 받는다.
      // cwd는 탐색기 더블클릭과 같게 실행 파일 폴더로 (상대 경로로 데이터를 읽는 게임)
      gameProcess = spawn(executablePath, [], {
        cwd: dirname(executablePath),
        detached: true,
        stdio: "ignore",
      });
      const spawnError = await waitForSpawn(gameProcess);
      if (spawnError) {
        log.warn(`게임 프로세스 시작 실패: ${executablePath}`, spawnError);
        return false;
      }
    } catch (error) {
      log.warn(`게임 프로세스 시작 실패: ${executablePath}`, error);
      return false;
    } finally {
      this.startingSessions.delete(gamePath);
    }

    const startedAt = new Date();
    const session: ActiveSession = {
      gamePath,
      executablePath,
      startedAt,
      process: gameProcess,
      isCheatMode,
      ready: this.recordSessionStart(gamePath, startedAt),
    };

    this.activeSessions.set(gamePath, session);
    this.broadcastRunningGames();

    // 종료 이벤트 리스너
    gameProcess.on("close", async (code) => {
      log.info(`게임 프로세스 종료: ${executablePath}, 코드: ${code}`);
      await this.endSession(gamePath);
    });

    gameProcess.on("error", async (err) => {
      log.error(`게임 프로세스 에러: ${executablePath}`, err);
      await this.endSession(gamePath);
    });

    await session.ready;
    log.info(`게임 세션 시작: ${gamePath}`);
    return true;
  }

  /**
   * 세션 시작 DB 기록
   *
   * 게임은 이미 떠 있으므로 기록 실패는 로그만 남긴다.
   */
  private async recordSessionStart(
    gamePath: string,
    startedAt: Date,
  ): Promise<void> {
    try {
      await db("games").where("path", gamePath).update({
        sessionStartAt: startedAt,
        updatedAt: startedAt,
      });
      const userGameDataId = await getOrCreateUserGameData(gamePath);
      await db("userGameData").where("id", userGameDataId).update({
        lastPlayedAt: startedAt,
      });
    } catch (error) {
      log.error(`세션 시작 기록 실패: ${gamePath}`, error);
    }
  }

  /**
   * 게임 세션 종료
   */
  async endSession(gamePath: string): Promise<void> {
    const session = this.activeSessions.get(gamePath);
    if (!session) return;

    // 세션 제거 (먼저 제거하여 중복 호출 방지)
    this.activeSessions.delete(gamePath);
    // 플레이 시간 기록과 무관하게 바로 알린다 (60초 미만 실행도 "실행 중" 표시는 풀려야 함)
    this.broadcastRunningGames();

    // 플레이 시간 계산
    const endedAt = new Date();
    await session.ready;
    const durationSeconds = Math.floor(
      (endedAt.getTime() - session.startedAt.getTime()) / 1000,
    );

    // 최소 플레이 시간 확인
    if (durationSeconds >= this.MIN_PLAY_TIME_SECONDS) {
      try {
        const userGameDataId = await getOrCreateUserGameData(gamePath);

        // 세션 기록 저장
        await db("playSessions").insert({
          userGameDataId,
          startedAt: session.startedAt,
          endedAt,
          durationSeconds,
        });

        // 총 플레이 타임 업데이트
        await db("userGameData")
          .where("id", userGameDataId)
          .increment("totalPlayTime", durationSeconds);

        await db("games").where("path", gamePath).update({
          sessionStartAt: null,
          updatedAt: endedAt,
        });

        // 업데이트된 총 플레이 타임 조회
        const updatedData = await db("userGameData")
          .where("id", userGameDataId)
          .select("totalPlayTime")
          .first();

        log.info(
          `플레이 타임 기록: ${gamePath}, ${durationSeconds}초, 총 ${updatedData?.totalPlayTime ?? 0}초`,
        );

        // 프론트엔드에 알림
        this.sendEvent("gameSessionEnded", {
          path: gamePath,
          durationSeconds,
          totalPlayTime: updatedData?.totalPlayTime ?? 0,
          wasCheatMode: session.isCheatMode ?? false,
        });
      } catch (error) {
        log.error(`플레이 타임 기록 실패: ${gamePath}`, error);
      }
    } else {
      // 최소 시간 미달 시 세션 시작 기록만 제거
      await db("games").where("path", gamePath).update({
        sessionStartAt: null,
        updatedAt: endedAt,
      });
      log.debug(
        `플레이 타임 미달 (${durationSeconds}초): ${gamePath}, 기록하지 않음`,
      );
    }

    // 치트 모드였면 복원
    if (
      session.isCheatMode &&
      durationSeconds < this.CHEAT_RESTORE_MIN_SECONDS
    ) {
      log.warn(
        `치트 세션이 ${durationSeconds}초 만에 끝나 복원을 미룸 (런처일 수 있음): ${gamePath}`,
      );
    } else if (session.isCheatMode) {
      try {
        const { cheatInjector } = await import("./cheat-injector.js");
        const success = await cheatInjector.restore(session.gamePath);
        this.sendEvent("cheatInjectionRestored", {
          path: session.gamePath,
          success,
        });
      } catch (error) {
        log.error(
          `치트 복원 실패, 게임 파일이 수정된 채 남음: ${session.gamePath}`,
          error,
        );
        this.sendEvent("cheatInjectionRestored", {
          path: session.gamePath,
          success: false,
        });
      }
    }
  }

  /**
   * 모든 활성 세션 종료 (앱 종료 시)
   */
  async endAllSessions(): Promise<void> {
    const gamePaths = [...this.activeSessions.keys()];
    log.info(`모든 세션 종료: ${gamePaths.length}개`);

    for (const gamePath of gamePaths) {
      await this.endSession(gamePath);
    }
  }

  /**
   * 활성 세션 존재 여부 확인
   */
  hasActiveSession(gamePath: string): boolean {
    return this.activeSessions.has(gamePath);
  }

  /**
   * 실행 중인 게임 목록 스냅샷
   */
  getRunningGames(): RunningGame[] {
    return [...this.activeSessions.values()].map((session) => ({
      path: session.gamePath,
      isCheatMode: session.isCheatMode ?? false,
    }));
  }

  /**
   * 실행 중인 게임 목록을 모든 창에 알림
   *
   * 렌더러가 새로고침돼도 받도록 mainWindow가 아닌 broadcast로 보낸다.
   */
  private broadcastRunningGames(): void {
    broadcast("runningGamesChanged", this.getRunningGames());
  }

  /**
   * 이벤트 전송 헬퍼
   */
  private sendEvent(channel: string, data: unknown): void {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send(channel, data);
    }
  }
}

// 싱글톤 인스턴스
export const processMonitor = new ProcessMonitor();

export const getRunningGamesHandler = wrapIpcHandler(
  "getRunningGames",
  async (): Promise<RunningGame[]> => processMonitor.getRunningGames(),
);
