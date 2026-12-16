import { isProxy, toRaw } from "vue";
import type { ElectronApi } from "../types/api";

/**
 * reactive Proxy를 안쪽까지 벗긴 일반 값
 *
 * IPC 인자는 structured clone을 거치는데 Proxy는 복제되지 않는다(DataCloneError).
 * toRaw는 겉 객체만 벗기고 structuredClone(proxy)도 같은 오류를 내므로 배열·일반 객체를 직접 따라 내려간다.
 * Date 같은 클래스 인스턴스는 그대로 둔다.
 */
export function toPlain<T>(value: T): T {
  const raw = isProxy(value) ? toRaw(value) : value;
  if (Array.isArray(raw)) {
    return raw.map((item) => toPlain(item)) as T;
  }
  if (raw !== null && typeof raw === "object") {
    const proto = Object.getPrototypeOf(raw);
    if (proto === Object.prototype || proto === null) {
      return Object.fromEntries(
        Object.entries(raw).map(([key, item]) => [key, toPlain(item)]),
      ) as T;
    }
  }
  return raw;
}

/** 렌더러의 모든 IPC 호출 지점 — window.api.invoke를 직접 부르지 않는다 */
export const invoke = ((channel: string, ...args: unknown[]) =>
  (window.api.invoke as (...a: unknown[]) => Promise<unknown>)(
    channel,
    ...args.map((arg) => toPlain(arg)),
  )) as ElectronApi["invoke"];
