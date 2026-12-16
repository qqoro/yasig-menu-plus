/**
 * IPC 통신 타입 정의
 *
 * main/events.ts에서 재정의
 * Renderer Process에서 타입 안전성을 위해 사용
 */

// Main 프로세스의 events.ts 타입 재내보내기
// 상대 경로로 main 프로세스의 타입 import
import type {
  IpcInvokeReturn,
  IpcMainEventMap,
  JobStartResult,
  IpcMainSend,
  IpcMainSendChannel,
  IpcRendererEventMap,
  IpcRendererSend,
} from "../../main/events.js";

// StoreSchema 타입 import
import type { McpSettings, StoreSchema } from "../../main/store.js";
import type { LibraryScanInfo } from "../../main/services/library-paths.js";

/**
 * IPC 통신 API 타입
 * preload.ts에서 노출하는 API와 동일한 타입
 */
export interface ElectronApi {
  /**
   * Main으로 이벤트 송신 후 응답 대기
   * @template K - 이벤트 채널 타입 (IpcRendererSend enum)
   * @param channel - 이벤트 채널
   * @param args - 이벤트 페이로드 (없을 경우 생략 가능)
   * @returns Promise<IpcInvokeReturn[K]>
   */
  invoke: <K extends keyof IpcRendererEventMap>(
    channel: K,
    ...args: IpcRendererEventMap[K] extends undefined
      ? []
      : [IpcRendererEventMap[K]]
  ) => Promise<IpcInvokeReturn[K]>;

  /**
   * Main에서 오는 이벤트 리스닝
   * @param channel - 이벤트 채널 (enum 값 리터럴)
   * @param callback - 이벤트 핸들러
   */
  on: <K extends IpcMainSendChannel>(
    channel: K,
    callback: (
      ...args: IpcMainEventMap[K] extends undefined ? [] : [IpcMainEventMap[K]]
    ) => void,
  ) => void;

  /**
   * Main에서 오는 일회성 이벤트 리스닝
   * @param channel - 이벤트 채널 (enum 값 리터럴)
   * @param callback - 이벤트 핸들러
   */
  once: <K extends IpcMainSendChannel>(
    channel: K,
    callback: (
      ...args: IpcMainEventMap[K] extends undefined ? [] : [IpcMainEventMap[K]]
    ) => void,
  ) => void;

  /**
   * 이벤트 리스너 제거
   * @param channel - 이벤트 채널 (enum 값 리터럴)
   * @param callback - 제거할 이벤트 핸들러
   */
  removeListener: <K extends IpcMainSendChannel>(
    channel: K,
    callback: (
      ...args: IpcMainEventMap[K] extends undefined ? [] : [IpcMainEventMap[K]]
    ) => void,
  ) => void;

  /**
   * 모든 리스너 제거
   * @param channel - 이벤트 채널 (enum 값 리터럴)
   */
  removeAllListeners: (channel: IpcMainSendChannel) => void;

  /**
   * File 객체에서 파일 경로 가져오기 (드래그 앤 드롭용)
   * @param file - File 객체
   * @returns 파일 경로
   */
  getPathForFile: (file: File) => string;
}

// events.ts 타입 재내보내기
export type {
  IpcMainEventMap,
  JobStartResult,
  IpcMainSend,
  IpcRendererEventMap,
  IpcRendererSend,
};

// Store 타입 재내보내기
export type { LibraryScanInfo, McpSettings, StoreSchema };
