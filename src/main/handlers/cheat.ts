/**
 * 치트 플러그인 IPC 핸들러
 *
 * - RPG Maker 게임 감지
 * - 치트 모드로 게임 실행 (감지 → 주입 → 실행)
 */

import { ipcMain } from "electron";
import { IpcRendererSend } from "../events.js";
import { cheatInjector } from "../services/cheat-injector.js";
import { registerIpc, wrapIpcHandler } from "../utils/ipc-wrapper.js";
import { launchGame, withLaunchReservation } from "./home-game-control.js";

/**
 * RPG Maker 게임 감지 핸들러
 */
const detectRpgMakerHandler = wrapIpcHandler(
  "detectRpgMaker",
  async (_event, payload: { path: string }) => {
    return await cheatInjector.detect(payload.path);
  },
);

/**
 * 치트 모드로 게임 실행 핸들러
 *
 * 1. RPG Maker 게임 감지
 * 2. 치트 플러그인 주입
 * 3. 게임 실행 (치트 모드 플래그 전달)
 */
const playGameWithCheatHandler = wrapIpcHandler(
  "playGameWithCheat",
  async (_event, payload: { path: string }) => {
    const { path } = payload;

    // 실행 중인 게임에 주입하면 실행이 거부된 뒤 복원할 세션이 없어 파일이 수정된 채 남는다.
    // 주입부터 세션 등록까지 예약을 잡아 연타한 두 번째 요청이 첫 주입을 되돌리지 못하게 한다.
    return withLaunchReservation(path, async () => {
      // RPG Maker 게임 감지
      const detection = await cheatInjector.detect(path);
      if (!detection.isRpgMaker) {
        throw new Error("RPG Maker MV/MZ 게임이 아닙니다.");
      }

      // 치트 플러그인 주입
      await cheatInjector.inject(path, detection);

      try {
        // 실행 실패 시 종료를 감지할 세션이 없으므로 여기서 복원
        return await launchGame(path, true);
      } catch (error) {
        await cheatInjector.restore(path);
        throw error;
      }
    });
  },
);

/**
 * 치트 플러그인 관련 IPC 핸들러 등록
 */
export function registerCheatHandlers(): void {
  registerIpc(ipcMain, IpcRendererSend.DetectRpgMaker, detectRpgMakerHandler);
  registerIpc(
    ipcMain,
    IpcRendererSend.PlayGameWithCheat,
    playGameWithCheatHandler,
  );
}
