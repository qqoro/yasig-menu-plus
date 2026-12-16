import type { Knex } from "knex";
import { db } from "../db/db-manager.js";
import { deleteImage } from "../utils/downloader.js";
import { toAbsolutePath } from "../utils/image-path.js";

/** games 테이블 쿼리에 삭제 대상 조건을 거는 함수 */
export type GameSelector = (query: Knex.QueryBuilder) => Knex.QueryBuilder;

/**
 * 게임 행 삭제 — 관계·이미지 행은 FK CASCADE로 함께 지워지고,
 * userGameData는 같은 게임을 다시 등록했을 때 플레이 기록을 복원하도록 남긴다.
 * 이미지 파일은 커밋 뒤에 지운다 (롤백되면 파일만 사라지는 일이 없게).
 *
 * @param alsoInTransaction 같은 트랜잭션에서 함께 처리할 작업 (라이브러리 경로 행 삭제 등)
 * @returns 삭제된 게임 수
 */
export async function deleteGames(
  select: GameSelector,
  alsoInTransaction?: (trx: Knex.Transaction) => Promise<void>,
): Promise<number> {
  const { deletedCount, files } = await db.transaction(async (trx) => {
    const games: Array<{ path: string; thumbnail: string | null }> =
      await select(trx("games")).select("path", "thumbnail");
    const paths = games.map((g) => g.path);

    let images: string[] = [];
    let deletedCount = 0;
    if (paths.length > 0) {
      images = await trx("gameImages").whereIn("gamePath", paths).pluck("path");
      deletedCount = await trx("games").whereIn("path", paths).delete();
    }
    await alsoInTransaction?.(trx);

    const thumbnails = games
      .map((g) => g.thumbnail)
      .filter((t): t is string => t !== null);
    return { deletedCount, files: [...thumbnails, ...images] };
  });

  // 썸네일은 보통 이미지 목록 첫 장과 같은 파일
  for (const file of new Set(files)) {
    await deleteImage(toAbsolutePath(file) ?? file);
  }
  return deletedCount;
}
