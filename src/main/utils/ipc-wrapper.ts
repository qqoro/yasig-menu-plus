/**
 * IPC 핸들러 에러 래핑 유틸리티
 *
 * 모든 IPC 핸들러를 try/catch로 감싸 에러 로깅 + reject 처리.
 * 에러 원인을 electron-log에 기록하여 사용자 불만 접수 시 원인 파악 가능.
 */
import type { IpcInvokeReturnOf } from "../events.js";
import { createLogger } from "./logger.js";

const log = createLogger("IPC");

/**
 * 느린 핸들러로 간주해 경고를 남기는 기준 (ms)
 */
const SLOW_HANDLER_MS = 3000;

/** 이미 감싼 핸들러 표시 (registerIpc가 두 번 감싸 오류 로그가 중복되지 않게) */
const WRAPPED = Symbol("ipcWrapped");

type IpcListener = (event: Electron.IpcMainInvokeEvent, ...args: any[]) => any;

function withLogging<T extends IpcListener>(channel: string, handler: T): T {
  const wrapped = async (
    event: Electron.IpcMainInvokeEvent,
    ...args: unknown[]
  ) => {
    const startedAt = Date.now();

    try {
      const result = await handler(event, ...args);

      // 호출 단위 로그는 남기지 않는다. detectRpgMaker처럼 화면에 보이는 게임
      // 수만큼 호출되는 채널이 있어 debug 레벨을 통째로 못 쓰게 만든다.
      // 사용자 행동의 흐름은 각 핸들러의 도메인 로그가 담당한다.
      const elapsed = Date.now() - startedAt;
      if (elapsed >= SLOW_HANDLER_MS) {
        log.warn(`${channel} 응답 지연: ${elapsed}ms`);
      }

      return result;
    } catch (error) {
      // 스택트레이스까지 남겨야 제보 로그만으로 원인 지점을 찾을 수 있다
      log.error(`${channel} 핸들러 오류:`, error);
      throw error;
    }
  };
  Object.defineProperty(wrapped, WRAPPED, { value: true });
  return wrapped as unknown as T;
}

export function wrapIpcHandler<TArgs, TReturn>(
  channel: string,
  handler: (
    event: Electron.IpcMainInvokeEvent,
    args: TArgs,
  ) => Promise<TReturn> | TReturn,
): (event: Electron.IpcMainInvokeEvent, args: TArgs) => Promise<TReturn> {
  return withLogging(channel, handler) as (
    event: Electron.IpcMainInvokeEvent,
    args: TArgs,
  ) => Promise<TReturn>;
}

/**
 * invoke 핸들러 등록. 아직 wrapIpcHandler로 감싸지 않은 핸들러는 여기서 감싼다.
 *
 * electron을 직접 import하지 않고 ipcMain을 받는다 (electron을 모킹하지 않는 테스트에서도 이 모듈을 불러올 수 있게).
 */
export function registerIpc<C extends string>(
  ipc: { handle: (channel: string, listener: IpcListener) => void },
  channel: C,
  // 반환 타입을 events.ts의 IpcInvokeReturn과 맞춰, 선언과 다른 값을 돌려주면 컴파일 오류가 나게 한다
  listener: (
    event: Electron.IpcMainInvokeEvent,
    ...args: any[]
  ) => IpcInvokeReturnOf<C> | Promise<IpcInvokeReturnOf<C>>,
): void {
  const alreadyWrapped = (listener as unknown as Record<symbol, unknown>)[
    WRAPPED
  ];
  ipc.handle(
    channel,
    alreadyWrapped ? listener : withLogging(channel, listener),
  );
}
