export type FieldId =
  | "tag"
  | "circle"
  | "category"
  | "provider"
  | "id"
  | "memo"
  | "download"
  | "rating"
  | "review"
  | "myrating"
  | "playtime"
  | "size"
  | "release"
  | "added"
  | "lastplayed"
  | "is"
  | "has";

export type FieldKind =
  | "relation"
  | "provider"
  | "externalId"
  | "memo"
  | "count"
  | "rating"
  | "duration"
  | "size"
  | "date"
  | "flag";

export type Op = ":" | "=" | ">" | ">=" | "<" | "<=";

export type ParsedValue =
  | { type: "text"; value: string }
  | { type: "number"; value: number; step: number }
  | { type: "date"; start: number; end: number }
  | { type: "flag"; flag: string }; // FlagDef.id

export type SearchNode =
  | { kind: "and"; children: SearchNode[] }
  | { kind: "not"; child: SearchNode }
  | {
      kind: "condition";
      field: FieldId;
      op: Op;
      value: ParsedValue;
      raw: string; // 입력한 단어 전체(`-` 포함)
    }
  | { kind: "text"; value: string; raw: string };

export type SearchTree = Extract<SearchNode, { kind: "and" }>;

export interface SearchWarning {
  raw: string;
  message: string;
}

export interface ParseResult {
  tree: SearchTree;
  warnings: SearchWarning[];
}
