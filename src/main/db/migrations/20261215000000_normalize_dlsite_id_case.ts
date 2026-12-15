import type { Knex } from "knex";

export async function up(knex: Knex): Promise<void> {
  // 소문자 코드로는 DLsite API가 빈 응답을 줘서 정보 없이 수집 완료 처리됐으므로 재수집 대상으로 되돌린다
  await knex.raw(`
    UPDATE games
    SET external_id = UPPER(external_id), is_loaded_info = 0
    WHERE provider = 'dlsite' AND external_id <> UPPER(external_id)
  `);

  // 대문자 키를 가진 행이 이미 있으면 UNIQUE 충돌이므로 건너뛴다
  await knex.raw(`
    UPDATE user_game_data
    SET external_key = 'dlsite:' || UPPER(SUBSTR(external_key, 8))
    WHERE external_key LIKE 'dlsite:%'
      AND external_key <> 'dlsite:' || UPPER(SUBSTR(external_key, 8))
      AND NOT EXISTS (
        SELECT 1 FROM user_game_data u2
        WHERE u2.external_key = 'dlsite:' || UPPER(SUBSTR(user_game_data.external_key, 8))
      )
  `);
}

export async function down(_knex: Knex): Promise<void> {
  // 데이터 보정이므로 원복하지 않음
}
