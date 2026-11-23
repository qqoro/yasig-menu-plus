/**
 * 번역 핸들러
 *
 * 단일 게임 번역, 전체 게임 번역 (구글 번역만 사용)
 */

import type { IpcMainInvokeEvent } from "electron";
import { db } from "../db/db-manager.js";
import type {
  IpcMainEventMap,
  IpcRendererEventMap,
  JobStartResult,
  TranslateAllResult,
} from "../events.js";
import {
  startJob,
  toStartResult,
  type ProgressFn,
} from "../services/job-registry.js";
import { TranslationManager } from "../services/translation-manager.js";
import { getTranslationSettings, setTranslationSettings } from "../store.js";
import { wrapIpcHandler } from "../utils/ipc-wrapper.js";
import { createLogger } from "../utils/logger.js";

const log = createLogger("Translation");

/**
 * 번역 매니저 인스턴스 가져오기
 */
function getTranslationManager(): TranslationManager {
  return new TranslationManager();
}

/**
 * 단일 게임 제목 번역 핸들러
 */
export async function translateTitleHandler(
  event: IpcMainInvokeEvent,
  payload: IpcRendererEventMap["translateTitle"],
): Promise<IpcMainEventMap["translationDone"]> {
  const { path, force } = payload;

  // 게임 정보 조회
  const game = await db("games").where("path", path).first();
  if (!game) {
    throw new Error("게임을 찾을 수 없습니다.");
  }

  // 이미 번역된 경우, force=true가 아니면 스킵
  if (game.translatedTitle && !force) {
    return {
      path,
      translatedTitle: game.translatedTitle,
      source: game.translationSource || "unknown",
    };
  }

  // 번역 매니저로 번역
  const manager = getTranslationManager();
  const result = await manager.translate(game.title);

  // DB 업데이트
  await db("games").where("path", path).update({
    translatedTitle: result.translatedText,
    translationSource: result.source,
    translatedAt: new Date(),
    updatedAt: new Date(),
  });

  return {
    path,
    translatedTitle: result.translatedText,
    source: result.source,
  };
}

/**
 * 전체 게임 제목 번역 (본체)
 *
 * 진행 상황은 onProgress로만 알린다. 렌더러 전송은 작업 상태 저장소 담당
 */
export async function translateAllTitles(
  force: boolean,
  onProgress?: ProgressFn,
): Promise<TranslateAllResult> {
  // 번역할 게임 목록 조회
  let query = db("games").select("path", "title", "translatedTitle");

  // force=false면 아직 번역되지 않은 게임만
  if (!force) {
    query = query.whereNull("translatedTitle");
  }

  const games = await query;
  const total = games.length;

  if (total === 0) {
    return { total: 0, success: 0, failed: 0 };
  }

  let success = 0;
  let failed = 0;
  const manager = getTranslationManager();
  onProgress?.({ current: 0, total, gameTitle: "" });

  log.info(`전체 번역 시작: ${total}개`);

  // 순차적으로 번역
  for (let i = 0; i < games.length; i++) {
    const game = games[i];

    try {
      // 지금 번역 중인 게임 알림
      onProgress?.({ current: i + 1, total, gameTitle: game.title });

      const result = await manager.translate(game.title);

      // DB 업데이트
      await db("games").where("path", game.path).update({
        translatedTitle: result.translatedText,
        translationSource: result.source,
        translatedAt: new Date(),
        updatedAt: new Date(),
      });

      success++;
    } catch (error) {
      failed++;
      // 실패해도 진행은 계속하되, 원인을 남겨야 추적이 가능하다
      log.error(`번역 실패 (${game.title}):`, error);
    }
  }

  log.info(`전체 번역 완료: 성공 ${success}, 실패 ${failed} (총 ${total})`);

  return { total, success, failed };
}

/**
 * 전체 게임 제목 번역 시작 핸들러
 *
 * 결과를 기다리지 않고 바로 응답한다. 결과는 jobFinished로 전달된다
 */
export const translateAllTitlesHandler = wrapIpcHandler(
  "translateAllTitles",
  async (
    _event: IpcMainInvokeEvent,
    payload: IpcRendererEventMap["translateAllTitles"],
  ): Promise<JobStartResult> =>
    toStartResult(
      startJob("translate", (ctx) =>
        translateAllTitles(payload.force ?? false, (p) =>
          ctx.update({ step: "translate", ...p }),
        ),
      ),
    ),
);

/**
 * 번역 설정 조회 핸들러
 */
export async function getTranslationSettingsHandler(
  _event: IpcMainInvokeEvent,
  _payload: IpcRendererEventMap["getTranslationSettings"],
): Promise<IpcMainEventMap["translationSettings"]> {
  const settings = await getTranslationSettings();
  return { settings };
}

/**
 * 번역 설정 저장 핸들러
 */
export async function setTranslationSettingsHandler(
  _event: IpcMainInvokeEvent,
  payload: IpcRendererEventMap["setTranslationSettings"],
): Promise<void> {
  const { settings } = payload;
  await setTranslationSettings(settings);
}
