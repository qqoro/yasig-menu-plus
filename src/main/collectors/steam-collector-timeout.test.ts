import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** 가짜 steam-user 클라이언트. 각 테스트가 로그인·조회 응답을 정한다 */
const harness = vi.hoisted(() => ({
  clients: [] as any[],
  onLogOn: (_client: any) => {},
  productInfo: (_client: any): Promise<unknown> => new Promise(() => {}),
}));

vi.mock("steam-user", async () => {
  const { EventEmitter: Emitter } = await import("node:events");
  class FakeSteamUser extends Emitter {
    loggedOff = false;
    constructor() {
      super();
      harness.clients.push(this);
    }
    logOn() {
      harness.onLogOn(this);
    }
    logOff() {
      this.loggedOff = true;
    }
    getProductInfo() {
      return harness.productInfo(this);
    }
  }
  return { default: FakeSteamUser };
});

vi.mock("../utils/logger.js", () => ({
  createLogger: () => ({
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }),
}));

vi.mock("./steam-tag-map.js", () => ({
  getSteamTagMap: async () => new Map(),
}));

// 웹 API는 비어 있다고 응답해 steam-user 결과만 남긴다
vi.mock("../utils/polite-fetch.js", () => ({
  politeFetch: async () => new Response("null"),
}));

const APP_ID = "100";
const productInfoFor = (name: string) =>
  Promise.resolve({
    apps: { [APP_ID]: { appinfo: { common: { name } } } },
  });

const loggedOnImmediately = (client: EventEmitter) => {
  queueMicrotask(() => client.emit("loggedOn"));
};

let collector: (typeof import("./steam-collector.js"))["SteamCollector"];
let timeoutMs: number;

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers();
  harness.clients = [];
  harness.onLogOn = loggedOnImmediately;
  harness.productInfo = () => productInfoFor("테스트 앱");
  const mod = await import("./steam-collector.js");
  collector = mod.SteamCollector;
  timeoutMs = mod.STEAM_TIMEOUT_MS;
});

afterEach(() => {
  vi.useRealTimers();
});

const fetchInfo = () => collector.fetchInfo({ path: "/games/x", id: APP_ID });

describe("SteamCollector 시간 제한", () => {
  it("로그인 응답이 없으면 시간 초과 후 포기하고, 다음 호출은 새로 접속한다", async () => {
    harness.onLogOn = () => {};
    const running = fetchInfo();
    await vi.advanceTimersByTimeAsync(timeoutMs);
    expect(await running).toBeUndefined();
    expect(harness.clients[0].loggedOff).toBe(true);

    harness.onLogOn = loggedOnImmediately;
    expect(await fetchInfo()).toMatchObject({ title: "테스트 앱" });
    expect(harness.clients).toHaveLength(2);
  });

  it("앱 정보 조회가 멈추면 시간 초과 후 포기하고 클라이언트를 버린다", async () => {
    harness.productInfo = () => new Promise(() => {});
    const running = fetchInfo();
    await vi.advanceTimersByTimeAsync(timeoutMs);
    expect(await running).toBeUndefined();
    expect(harness.clients[0].loggedOff).toBe(true);

    harness.productInfo = () => productInfoFor("다시 받은 앱");
    expect(await fetchInfo()).toMatchObject({ title: "다시 받은 앱" });
    expect(harness.clients).toHaveLength(2);
  });

  it("연결이 끊기면 캐시를 버리고 다음 호출에서 다시 접속한다", async () => {
    expect(await fetchInfo()).toMatchObject({ title: "테스트 앱" });
    harness.clients[0].emit("disconnected", 3, "NoConnection");

    expect(await fetchInfo()).toMatchObject({ title: "테스트 앱" });
    expect(harness.clients).toHaveLength(2);
  });

  it("정상 연결은 재사용한다", async () => {
    await fetchInfo();
    await fetchInfo();
    expect(harness.clients).toHaveLength(1);
  });
});
