import { readdirSync, readFileSync } from "fs";
import { join, relative, sep } from "path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { reactive, ref } from "vue";
import { invoke, toPlain } from "../ipc";

describe("toPlain", () => {
  it("안쪽 배열·객체 Proxy까지 벗겨 structured clone이 가능", () => {
    const state = reactive({
      filters: { providers: ["dlsite"], tags: [{ name: "판타지" }] },
      count: ref(3),
    });
    // 스프레드로 겉만 복사하면 안쪽은 여전히 Proxy — 실제로 문제가 되던 모양
    const payload = { ...state, filters: { ...state.filters } };
    expect(() => structuredClone(payload)).toThrow();

    const plain = toPlain(payload);

    expect(() => structuredClone(plain)).not.toThrow();
    expect(plain).toEqual({
      filters: { providers: ["dlsite"], tags: [{ name: "판타지" }] },
      count: 3,
    });
  });

  it("Date와 원시값은 그대로 둠", () => {
    const date = new Date(2024, 5, 1);
    const plain = toPlain(reactive({ date, n: 1, s: "a", empty: null }));

    expect(plain.date).toBe(date);
    expect(plain).toMatchObject({ n: 1, s: "a", empty: null });
  });
});

describe("invoke", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("인자를 일반 값으로 바꿔 window.api.invoke에 넘김", async () => {
    const api = {
      invoke: vi.fn(async (_channel: string, ...args: unknown[]) => {
        structuredClone(args);
        return { ok: true };
      }),
    };
    vi.stubGlobal("window", { api });
    const filters = reactive({ providers: ["steam"] });

    const result = await invoke("searchGames", {
      sourcePaths: ["/lib"],
      searchQuery: { filters: { ...filters } },
    } as never);

    expect(result).toEqual({ ok: true });
    expect(api.invoke).toHaveBeenCalledWith("searchGames", {
      sourcePaths: ["/lib"],
      searchQuery: { filters: { providers: ["steam"] } },
    });
  });
});

describe("IPC 호출 지점", () => {
  it("렌더러 코드는 window.api.invoke를 직접 부르지 않음 (lib/ipc의 invoke 사용)", () => {
    const root = join(__dirname, "..", "..");
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== "__tests__") walk(full);
        } else if (
          /\.(ts|vue)$/.test(entry.name) &&
          !entry.name.endsWith(".test.ts") &&
          readFileSync(full, "utf8").includes("window.api.invoke(")
        ) {
          offenders.push(relative(root, full).split(sep).join("/"));
        }
      }
    };
    walk(root);

    expect(offenders).toEqual([]);
  });
});
