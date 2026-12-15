import { createServer, globalAgent, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({
  app: { getPath: () => "/mock/userData" },
}));

vi.mock("sharp", () => ({ default: vi.fn() }));

import { fetchImageBuffer } from "./downloader.js";

/** 로컬 루프백 서버로 리다이렉트·오류 응답을 흉내 낸다 */
let server: Server;
let base: string;

beforeAll(async () => {
  server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const hops = Number(url.searchParams.get("n") ?? 0);
    switch (url.pathname) {
      case "/image":
        res.writeHead(200).end("IMAGE");
        return;
      case "/absolute":
        res.writeHead(302, { Location: `${base}/image` }).end("moved");
        return;
      case "/relative":
        res.writeHead(301, { Location: "/image" }).end();
        return;
      case "/chain":
        res
          .writeHead(307, {
            Location: hops > 0 ? `/chain?n=${hops - 1}` : "/image",
          })
          .end();
        return;
      case "/missing":
        res.writeHead(404).end("not found");
        return;
      default:
        res.writeHead(500).end();
    }
  });
  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve()),
  );
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

describe("fetchImageBuffer 리다이렉트", () => {
  it("302 절대 경로 리다이렉트를 따라간다", async () => {
    expect((await fetchImageBuffer(`${base}/absolute`)).toString()).toBe(
      "IMAGE",
    );
  });

  it("301 상대 경로 리다이렉트를 따라간다", async () => {
    expect((await fetchImageBuffer(`${base}/relative`)).toString()).toBe(
      "IMAGE",
    );
  });

  it("5번까지는 따라간다", async () => {
    // /chain?n=4 → 3 → 2 → 1 → 0 → /image (리다이렉트 5번)
    expect((await fetchImageBuffer(`${base}/chain?n=4`)).toString()).toBe(
      "IMAGE",
    );
  });

  it("리다이렉트가 너무 많으면 실패한다", async () => {
    await expect(fetchImageBuffer(`${base}/chain?n=5`)).rejects.toThrow(
      "리다이렉트",
    );
  });

  it("200이 아니면 실패하고 응답 본문을 비워 연결을 반납한다", async () => {
    await expect(fetchImageBuffer(`${base}/missing`)).rejects.toThrow("404");

    // 본문을 비우지 않으면 keep-alive 소켓이 사용 중으로 묶여 남는다
    const busySockets = () => Object.values(globalAgent.sockets).flat().length;
    const deadline = Date.now() + 1000;
    while (busySockets() > 0 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(busySockets()).toBe(0);
  });
});
