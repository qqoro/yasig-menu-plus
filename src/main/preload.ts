/**
 * Preload 스크립트
 *
 * Main Process와 Renderer Process 간의 안전한 통신 제공
 * Electron 보안 베스트 프랙티스: contextIsolation 활성화, preload 스크립트 사용
 */

import { contextBridge, ipcRenderer, webUtils } from "electron";
import type {
  IpcInvokeReturn,
  IpcMainEventMap,
  IpcMainSend,
  IpcRendererEventMap,
} from "./events.js";

type IpcListener = (
  event: Electron.IpcRendererEvent,
  ...args: unknown[]
) => void;
// 콜백은 함수 참조를 키로만 쓰므로 시그니처는 보지 않는다
type AnyCallback = object;

/**
 * 렌더러 콜백 → ipcRenderer에 실제 등록된 래퍼 목록 (채널별)
 *
 * removeListener가 원본 콜백만 받으므로, 래퍼를 기억해 두지 않으면 아무것도
 * 제거되지 않아 리스너가 누적된다. 같은 콜백을 같은 채널에 여러 번 등록한
 * 경우를 위해 배열로 보관하고, 제거는 가장 최근 것부터 뗀다.
 */
const listenerRegistry = new WeakMap<AnyCallback, Map<string, IpcListener[]>>();

function rememberListener(
  channel: string,
  callback: AnyCallback,
  listener: IpcListener,
): void {
  let byChannel = listenerRegistry.get(callback);
  if (!byChannel) {
    byChannel = new Map();
    listenerRegistry.set(callback, byChannel);
  }
  const list = byChannel.get(channel) ?? [];
  list.push(listener);
  byChannel.set(channel, list);
}

function takeListener(
  channel: string,
  callback: AnyCallback,
): IpcListener | undefined {
  const list = listenerRegistry.get(callback)?.get(channel);
  if (!list || list.length === 0) return undefined;
  return list.pop();
}

function forgetListener(
  channel: string,
  callback: AnyCallback,
  listener: IpcListener,
): void {
  const list = listenerRegistry.get(callback)?.get(channel);
  if (!list) return;
  const index = list.indexOf(listener);
  if (index !== -1) list.splice(index, 1);
}

/**
 * IPC 통신 API
 *
 * contextBridge를 통해 Renderer Process에 노출
 * 타입 안전성을 제공하기 위해 제네릭 타입 사용
 */
const api = {
  /**
   * Main으로 이벤트 송신 후 응답 대기
   */
  invoke: <K extends keyof IpcRendererEventMap>(
    channel: K,
    ...args: IpcRendererEventMap[K] extends undefined
      ? []
      : [IpcRendererEventMap[K]]
  ): Promise<IpcInvokeReturn[K]> => {
    return ipcRenderer.invoke(channel, ...args) as Promise<IpcInvokeReturn[K]>;
  },

  /**
   * Main에서 오는 이벤트 리스닝
   */
  on: <K extends IpcMainSend>(
    channel: K,
    callback: (
      ...args: IpcMainEventMap[K] extends undefined ? [] : [IpcMainEventMap[K]]
    ) => void,
  ): void => {
    const listener: IpcListener = (_event, ...args) => {
      callback(
        ...(args as IpcMainEventMap[K] extends undefined
          ? []
          : [IpcMainEventMap[K]]),
      );
    };
    rememberListener(channel, callback, listener);
    ipcRenderer.on(channel, listener);
  },

  /**
   * Main에서 오는 일회성 이벤트 리스닝
   */
  once: <K extends IpcMainSend>(
    channel: K,
    callback: (
      ...args: IpcMainEventMap[K] extends undefined ? [] : [IpcMainEventMap[K]]
    ) => void,
  ): void => {
    const listener: IpcListener = (_event, ...args) => {
      // 한 번 실행되면 ipcRenderer에서 빠지므로 기억도 같이 지운다
      forgetListener(channel, callback, listener);
      callback(
        ...(args as IpcMainEventMap[K] extends undefined
          ? []
          : [IpcMainEventMap[K]]),
      );
    };
    rememberListener(channel, callback, listener);
    ipcRenderer.once(channel, listener);
  },

  /**
   * 이벤트 리스너 제거
   *
   * on/once는 콜백을 래퍼로 감싸 등록하므로 기억해 둔 래퍼를 찾아 뗀다.
   */
  removeListener: <K extends IpcMainSend>(
    channel: K,
    callback: (
      ...args: IpcMainEventMap[K] extends undefined ? [] : [IpcMainEventMap[K]]
    ) => void,
  ): void => {
    const listener = takeListener(channel, callback);
    if (listener) {
      ipcRenderer.removeListener(channel, listener);
    }
  },

  /**
   * 모든 리스너 제거
   */
  removeAllListeners: (channel: IpcMainSend): void => {
    ipcRenderer.removeAllListeners(channel);
  },

  /**
   * File 객체에서 파일 경로 가져오기 (드래그 앤 드롭용)
   */
  getPathForFile: (file: File): string => {
    return webUtils.getPathForFile(file);
  },
};

// contextBridge를 통해 Renderer Process에 API 노출
contextBridge.exposeInMainWorld("api", api);

export type ApiType = typeof api;
