import type { Knex } from "knex";
import { db } from "../db/db-manager.js";
import {
  textOf,
  type FieldId,
  type SearchNode,
  type SearchTree,
} from "../lib/search-query/index.js";

type Condition = Extract<SearchNode, { kind: "condition" }>;

interface RawCondition {
  sql: string;
  bindings: Knex.Value[];
}

const RELATIONS = {
  tag: { link: "gameTags", table: "tags", fk: "gameTags.tagId" },
  circle: { link: "gameMakers", table: "makers", fk: "gameMakers.makerId" },
  category: {
    link: "gameCategories",
    table: "categories",
    fk: "gameCategories.categoryId",
  },
} as const;

export const NUMBER_EXPRS: Partial<Record<FieldId, string>> = {
  download: "games.download_count",
  review: "games.external_review_count",
  rating: "games.external_rating",
  myrating: "user_game_data.rating",
  size: "games.size_bytes",
  playtime: "COALESCE(user_game_data.total_play_time, 0)",
};

// 같은 컬럼에 정수(epoch ms)와 'YYYY-MM-DD HH:MM:SS' 문자열이 섞여 있어 epoch ms로 맞춘다
function epochMs(column: string): string {
  return `(CASE WHEN typeof(${column}) IN ('integer','real') THEN ${column} ELSE CAST(strftime('%s', ${column}) AS INTEGER) * 1000 END)`;
}

export const DATE_EXPRS: Partial<Record<FieldId, string>> = {
  release: epochMs("games.publish_date"),
  added: epochMs("games.created_at"),
  lastplayed: epochMs("user_game_data.last_played_at"),
};

function notEmpty(column: string): string {
  return `(${column} IS NOT NULL AND ${column} != '')`;
}

export const FLAG_SQL: Record<string, string> = {
  "is:fav": "COALESCE(user_game_data.is_favorite, 0) = 1",
  "is:clear": "COALESCE(user_game_data.is_clear, 0) = 1",
  "is:hidden": "games.is_hidden = 1",
  "is:compressed": "games.is_compress_file = 1",
  "is:game": "games.has_executable = 1",
  "is:played": "user_game_data.last_played_at IS NOT NULL",
  "is:translated": notEmpty("games.translated_title"),
  "has:id": notEmpty("games.external_id"),
  "has:thumb": notEmpty("games.thumbnail"),
  "has:memo": notEmpty("games.memo"),
};

function inRange(expr: string, start: number, end: number): RawCondition {
  return { sql: `${expr} >= ? AND ${expr} < ?`, bindings: [start, end] };
}

function toRawCondition(node: Condition): RawCondition | undefined {
  const { field, op, value } = node;

  if (value.type === "flag") {
    const sql = FLAG_SQL[`${field}:${value.flag}`];
    return sql ? { sql, bindings: [] } : undefined;
  }

  if (value.type === "number") {
    const expr = NUMBER_EXPRS[field];
    if (!expr) return undefined;
    if (op === ":" || op === "=") {
      // 3.7 + 0.1 = 3.8000000000000003 같은 오차로 끝값이 포함되지 않게 반올림한다
      const end = Number((value.value + value.step).toPrecision(12));
      return inRange(expr, value.value, end);
    }
    return { sql: `${expr} ${op} ?`, bindings: [value.value] };
  }

  if (value.type === "date") {
    const expr = DATE_EXPRS[field];
    if (!expr) return undefined;
    // 날짜는 입력한 단위를 한 기간으로 보므로 비교 기준이 연산자마다 시작·끝으로 갈린다
    switch (op) {
      case ">=":
        return { sql: `${expr} >= ?`, bindings: [value.start] };
      case ">":
        return { sql: `${expr} >= ?`, bindings: [value.end] };
      case "<":
        return { sql: `${expr} < ?`, bindings: [value.start] };
      case "<=":
        return { sql: `${expr} < ?`, bindings: [value.end] };
      default:
        return inRange(expr, value.start, value.end);
    }
  }

  const text = value.value;
  switch (field) {
    case "provider":
      return { sql: "lower(games.provider) = lower(?)", bindings: [text] };
    case "id": {
      const withoutPrefix = text.replace(/^RJ/i, "");
      return {
        sql: "games.external_id LIKE ? OR games.external_id LIKE ?",
        bindings: [`%${text}%`, `%${withoutPrefix}%`],
      };
    }
    case "memo":
      return op === "="
        ? { sql: "lower(games.memo) = lower(?)", bindings: [text] }
        : { sql: "games.memo LIKE ?", bindings: [`%${text}%`] };
    default:
      return undefined;
  }
}

function applyRelation(
  query: Knex.QueryBuilder,
  node: Condition,
  negated: boolean,
): Knex.QueryBuilder {
  const relation = RELATIONS[node.field as keyof typeof RELATIONS];
  const text = node.value.type === "text" ? node.value.value : "";
  let sub = db(relation.link)
    .join(relation.table, relation.fk, `${relation.table}.id`)
    .where(`${relation.link}.gamePath`, db.ref("games.path"));
  sub =
    node.op === "="
      ? sub.whereRaw(`lower(${relation.table}.name) = lower(?)`, [text])
      : sub.where(`${relation.table}.name`, "LIKE", `%${text}%`);
  return negated ? query.whereNotExists(sub) : query.whereExists(sub);
}

function applyCondition(
  query: Knex.QueryBuilder,
  node: Condition,
  negated: boolean,
): Knex.QueryBuilder {
  if (node.field in RELATIONS) return applyRelation(query, node, negated);

  const raw = toRawCondition(node);
  if (!raw) return query;
  // 비교 대상이 NULL이면 조건 결과도 NULL이라, 제외 조건은 NULL을 "맞지 않음"으로 보고 포함시킨다
  return negated
    ? query.whereRaw(`NOT COALESCE((${raw.sql}), 0)`, raw.bindings)
    : query.whereRaw(`(${raw.sql})`, raw.bindings);
}

function applyNodes(
  query: Knex.QueryBuilder,
  nodes: SearchNode[],
): Knex.QueryBuilder {
  for (const node of nodes) {
    if (node.kind === "condition") {
      query = applyCondition(query, node, false);
    } else if (node.kind === "not" && node.child.kind === "condition") {
      query = applyCondition(query, node.child, true);
    } else if (node.kind === "and") {
      query = applyNodes(query, node.children);
    }
  }
  return query;
}

export function applySearchTree(
  query: Knex.QueryBuilder,
  tree: SearchTree,
): { query: Knex.QueryBuilder; textTerm: string | undefined } {
  query = applyNodes(query, tree.children);

  const text = textOf(tree);
  if (!text) return { query, textTerm: undefined };

  const textTerm = `%${text}%`;
  // 번역제목/제목/원본이름 + 라이브러리 루트 제외 상대 경로
  query = query.where((qb) => {
    qb.where("translatedTitle", "LIKE", textTerm)
      .orWhere("title", "LIKE", textTerm)
      .orWhere("originalTitle", "LIKE", textTerm)
      .orWhereRaw("substr(games.path, length(games.source) + 1) LIKE ?", [
        textTerm,
      ]);
  });
  // 경로로만 매칭된 게임 표시용 플래그 (UI에서 매칭 이유 안내)
  query = query.select(
    db.raw(
      "CASE WHEN translated_title LIKE ? OR title LIKE ? OR original_title LIKE ? THEN 0 ELSE 1 END as path_matched",
      [textTerm, textTerm, textTerm],
    ),
  );
  return { query, textTerm };
}
