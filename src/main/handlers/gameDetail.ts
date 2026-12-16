/**
 * 게임 상세 정보 조회 핸들러
 */

import { registerIpc } from "../utils/ipc-wrapper.js";
import { ipcMain } from "electron";
import { getCollectorUrl } from "../collectors/registry.js";
import type { GameDetailItem } from "../events.js";
import { IpcRendererSend } from "../events.js";
import { loadGameDetail } from "../services/game-items.js";
import { createLogger } from "../utils/logger.js";

const log = createLogger("GameDetail");

/**
 * 게임 상세 정보 조회
 */
export async function getGameDetail(
  path: string,
): Promise<GameDetailItem | null> {
  const game = await loadGameDetail(path);
  if (!game) {
    return null;
  }
  return {
    ...game,
    siteUrl: getCollectorUrl(game.provider ?? null, game.externalId ?? null),
  };
}

/**
 * 핸들러 등록
 */
export function registerHandlers(): void {
  registerIpc(
    ipcMain,
    IpcRendererSend.GetGameDetail,
    async (_event, { path }) => {
      try {
        const game = await getGameDetail(path);
        return { game };
      } catch (error) {
        log.error("게임 상세 정보 조회 실패:", error);
        return { game: null };
      }
    },
  );
}
