import { beforeEach, describe, expect, it, vi } from "vitest";

const mockPoliteFetch = vi.hoisted(() => vi.fn());
vi.mock("../utils/polite-fetch.js", () => ({
  politeFetch: mockPoliteFetch,
}));

import { CienCollector } from "./cien-collector.js";
import { GetchuCollector } from "./getchu-collector.js";

const html = (body: string, status = 200) =>
  new Response(`<!DOCTYPE html><html><body>${body}</body></html>`, {
    status,
  });

beforeEach(() => {
  mockPoliteFetch.mockReset();
});

describe("GetchuCollector.fetchInfo 응답 확인", () => {
  it.each([404, 429, 503])(
    "%i 응답이면 예외를 던져 미수집으로 남긴다",
    async (status) => {
      mockPoliteFetch.mockResolvedValue(html("<h1>error</h1>", status));
      await expect(
        GetchuCollector.fetchInfo({ path: "/games/GC000001", id: "000001" }),
      ).rejects.toThrow(String(status));
    },
  );

  it("작품 정보가 없는 페이지(연령 확인 등)면 결과 없음", async () => {
    mockPoliteFetch.mockResolvedValue(html("<p>年齢確認</p>"));
    expect(
      await GetchuCollector.fetchInfo({
        path: "/games/GC000001",
        id: "000001",
      }),
    ).toBeUndefined();
  });
});

describe("CienCollector.fetchInfo 응답 확인", () => {
  it.each([404, 429, 503])(
    "%i 응답이면 예외를 던져 미수집으로 남긴다",
    async (status) => {
      mockPoliteFetch.mockResolvedValue(html("<h1>error</h1>", status));
      await expect(
        CienCollector.fetchInfo({ path: "/games/CE1-2", id: "1-2" }),
      ).rejects.toThrow(String(status));
    },
  );

  it("게시물이 없는 페이지면 결과 없음", async () => {
    mockPoliteFetch.mockResolvedValue(html("<p>R-18</p>"));
    expect(
      await CienCollector.fetchInfo({ path: "/games/CE1-2", id: "1-2" }),
    ).toBeUndefined();
  });

  it("게시물이 있으면 제목을 읽는다", async () => {
    mockPoliteFetch.mockResolvedValue(
      html(
        `<div><div><article id="article-2"><h1 class="article-title">테스트 글</h1></article></div></div>`,
      ),
    );
    expect(
      await CienCollector.fetchInfo({ path: "/games/CE1-2", id: "1-2" }),
    ).toMatchObject({ title: "테스트 글", provider: "cien" });
  });
});
