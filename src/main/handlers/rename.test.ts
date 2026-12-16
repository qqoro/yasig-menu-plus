import type { Knex } from "knex";
import type { IpcMainInvokeEvent } from "electron";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb, seedGame } from "../db/test-utils.js";

vi.mock("electron", () => ({
  app: { getPath: () => "/mock/userData", isPackaged: false },
}));

vi.mock("../utils/image-path.js", () => ({
  toAbsolutePath: (p: string | null) => p,
}));

vi.mock("../utils/logger.js", () => ({
  createLogger: () => ({
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }),
}));

const dbRef: { current: Knex | null } = { current: null };
vi.mock("../db/db-manager.js", () => ({
  get db() {
    return dbRef.current!;
  },
}));

import {
  buildNewPath,
  executeRenameHandler,
  previewRenameHandler,
} from "./rename.js";

const event = {} as IpcMainInvokeEvent;
let dir: string;

beforeEach(async () => {
  dbRef.current = await createTestDb();
  dir = mkdtempSync(join(tmpdir(), "rename-test-"));
});

afterEach(async () => {
  await dbRef.current?.destroy();
  rmSync(dir, { recursive: true, force: true });
});

describe("buildNewPath", () => {
  it("압축 파일은 확장자 없는 이름에 원래 확장자를 붙임", () => {
    expect(buildNewPath(join(dir, "Old.zip"), "New", true)).toBe(
      join(dir, "New.zip"),
    );
  });

  it("압축 파일 이름이 이미 같은 확장자로 끝나면 다시 붙이지 않음", () => {
    expect(buildNewPath(join(dir, "Old.zip"), "New.ZIP", true)).toBe(
      join(dir, "New.ZIP"),
    );
  });

  it("폴더는 이름만 교체", () => {
    expect(buildNewPath(join(dir, "Old"), "New.v2", false)).toBe(
      join(dir, "New.v2"),
    );
  });
});

describe("미리보기 → 실행", () => {
  it("압축 파일을 리네임해도 확장자가 한 번만 붙음", async () => {
    const oldPath = join(dir, "Old Name.zip");
    writeFileSync(oldPath, "zip");
    await seedGame(dbRef.current!, {
      path: oldPath,
      title: "가상 게임",
      originalTitle: "Old Name.zip",
      source: dir,
      provider: "dlsite",
      externalId: "RJ01234567",
      isCompressFile: true,
    });

    const { items } = await previewRenameHandler(event, {
      template: "{externalId} {title}",
    });
    expect(items[0]).toMatchObject({
      newName: "RJ01234567 가상 게임.zip",
      status: "ok",
    });

    const result = await executeRenameHandler(event, {
      items: [{ path: items[0].path, newName: items[0].newName }],
    });

    const newPath = join(dir, "RJ01234567 가상 게임.zip");
    expect(result).toEqual({ successCount: 1, failures: [] });
    expect(existsSync(newPath)).toBe(true);
    expect(existsSync(`${newPath}.zip`)).toBe(false);
    expect(
      await dbRef.current!("games").where("path", newPath).first(),
    ).toMatchObject({ originalTitle: "RJ01234567 가상 게임.zip" });
  });

  it("폴더 리네임과 실행 파일 경로 갱신", async () => {
    const oldPath = join(dir, "Old Folder");
    mkdirSync(oldPath);
    writeFileSync(join(oldPath, "Game.exe"), "");
    await seedGame(dbRef.current!, {
      path: oldPath,
      title: "가상 게임",
      originalTitle: "Old Folder",
      source: dir,
      provider: "dlsite",
      externalId: "RJ01234567",
      executablePath: join(oldPath, "Game.exe"),
    });

    const result = await executeRenameHandler(event, {
      items: [{ path: oldPath, newName: "RJ01234567 가상 게임" }],
    });

    const newPath = join(dir, "RJ01234567 가상 게임");
    expect(result.successCount).toBe(1);
    expect(existsSync(join(newPath, "Game.exe"))).toBe(true);
    expect(
      await dbRef.current!("games").where("path", newPath).first(),
    ).toMatchObject({
      originalTitle: "RJ01234567 가상 게임",
      executablePath: join(newPath, "Game.exe"),
    });
  });
});

describe("같은 이름이 이미 있을 때", () => {
  /** 이미 템플릿대로인 A와, 같은 이름으로 바뀌려는 B (같은 작품의 다른 버전) */
  async function seedCollidingArchives() {
    const existing = join(dir, "RJ01234567 가상 게임.zip");
    const incoming = join(dir, "RJ01234567 가상 게임 (1).zip");
    writeFileSync(existing, "original");
    writeFileSync(incoming, "incoming");
    for (const path of [existing, incoming]) {
      await seedGame(dbRef.current!, {
        path,
        title: "가상 게임",
        originalTitle: path.slice(dir.length + 1),
        source: dir,
        provider: "dlsite",
        externalId: "RJ01234567",
        isCompressFile: true,
      });
    }
    return { existing, incoming };
  }

  it("미리보기에서 exists로 표시", async () => {
    const { existing, incoming } = await seedCollidingArchives();

    const { items } = await previewRenameHandler(event, {
      template: "{externalId} {title}",
    });

    const byPath = new Map(items.map((i) => [i.path, i.status]));
    expect(byPath.get(existing)).toBe("noChange");
    expect(byPath.get(incoming)).toBe("exists");
  });

  it("실행하면 덮어쓰지 않고 건너뜀", async () => {
    const { existing, incoming } = await seedCollidingArchives();

    const result = await executeRenameHandler(event, {
      items: [{ path: incoming, newName: "RJ01234567 가상 게임.zip" }],
    });

    expect(result.successCount).toBe(0);
    expect(result.failures).toEqual([
      expect.objectContaining({ path: incoming, reason: "exists" }),
    ]);
    expect(readFileSync(existing, "utf8")).toBe("original");
    expect(readFileSync(incoming, "utf8")).toBe("incoming");
    expect(
      await dbRef.current!("games").where("path", incoming).first(),
    ).toBeTruthy();
  });

  it("대소문자만 바꾸는 리네임은 자기 자신이라 허용", async () => {
    const oldPath = join(dir, "old name.zip");
    writeFileSync(oldPath, "zip");
    await seedGame(dbRef.current!, {
      path: oldPath,
      originalTitle: "old name.zip",
      source: dir,
      provider: "dlsite",
      externalId: "RJ01234567",
      isCompressFile: true,
    });

    const result = await executeRenameHandler(event, {
      items: [{ path: oldPath, newName: "Old Name.zip" }],
    });

    expect(result).toEqual({ successCount: 1, failures: [] });
    expect(readdirSync(dir)).toContain("Old Name.zip");
  });
});

describe("{publishDate} 템플릿", () => {
  const originalTz = process.env.TZ;

  afterEach(() => {
    process.env.TZ = originalTz;
  });

  it("로컬 자정으로 저장된 발매일이 UTC 기준 전날로 바뀌지 않음", async () => {
    process.env.TZ = "Asia/Seoul";
    const oldPath = join(dir, "Old");
    await seedGame(dbRef.current!, {
      path: oldPath,
      title: "가상 게임",
      originalTitle: "Old",
      source: dir,
      provider: "dlsite",
      externalId: "RJ01234567",
      publishDate: new Date(2024, 5, 1).getTime(),
    });

    const { items } = await previewRenameHandler(event, {
      template: "{publishDate} {publishYear}",
    });

    expect(items[0].newName).toBe("2024-06-01 2024");
  });
});
