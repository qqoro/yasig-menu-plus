import type { Knex } from "knex";

/**
 * 설정(settings)과 라이브러리 경로(library_paths) 테이블 생성
 * - settings: electron-store(settings.json)를 대체하는 key-value 저장소, value는 JSON 문자열
 * - library_paths: 라이브러리 경로와 경로별 상태(비활성/오프라인/스캔 기록)를 한 행으로 관리
 *   경로 비교는 대소문자를 무시한다 (Windows 경로)
 */
export async function up(knex: Knex): Promise<void> {
  await knex.raw(`
    CREATE TABLE settings (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL CHECK (json_valid(value))
    )
  `);

  await knex.raw(`
    CREATE TABLE library_paths (
      path            TEXT PRIMARY KEY COLLATE NOCASE,
      disabled        INTEGER NOT NULL DEFAULT 0,
      offline         INTEGER NOT NULL DEFAULT 0,
      last_scanned_at TEXT,
      last_game_count INTEGER
    )
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists("library_paths");
  await knex.schema.dropTableIfExists("settings");
}
