import { resolveField, resolveFlag } from "./fields.js";
import { parseSearch, splitCondition } from "./parse.js";
import type { FieldKind, Op, SearchNode } from "./types.js";

export interface SearchChip {
  kind: "condition" | "excluded" | "warning";
  /** 검색어에서 이 뱃지를 지울 때 찾는 원문 단어 */
  raw: string;
  label: string;
  op: string;
  value: string;
}

const RANGE_KINDS: readonly FieldKind[] = [
  "count",
  "rating",
  "duration",
  "size",
  "date",
];

const OP_LABELS: Record<Op, string> = {
  ":": "",
  "=": "=",
  ">": ">",
  ">=": "≥",
  "<": "<",
  "<=": "≤",
};

function toChip(
  node: SearchNode,
  kind: "condition" | "excluded",
): SearchChip | null {
  if (node.kind !== "condition") return null;
  const parts = splitCondition(node.raw);
  const def = parts && resolveField(parts.name);
  if (!parts || !def) return null;

  // 숫자·날짜의 :는 구간 일치라서 =로 보여준다
  const op =
    node.op === ":" && RANGE_KINDS.includes(def.kind)
      ? "="
      : OP_LABELS[node.op];
  const value =
    def.kind === "flag"
      ? (resolveFlag(def, parts.value)?.ko ?? parts.value)
      : parts.value;
  return { kind, raw: node.raw, label: def.ko, op, value };
}

export function searchChips(input: string): SearchChip[] {
  const { tree, warnings } = parseSearch(input);
  const chips: SearchChip[] = [];
  for (const node of tree.children) {
    const chip =
      node.kind === "not"
        ? toChip(node.child, "excluded")
        : toChip(node, "condition");
    if (chip) chips.push(chip);
  }
  for (const warning of warnings) {
    chips.push({
      kind: "warning",
      raw: warning.raw,
      label: "",
      op: "",
      value: warning.message,
    });
  }
  return chips;
}

const BOUNDARY = /[ \t\n\r]/;

/** 검색어에서 raw와 정확히 같은 단어 하나(첫 번째)를 지운다 */
export function removeWord(input: string, raw: string): string {
  let from = 0;
  while (from <= input.length) {
    const at = input.indexOf(raw, from);
    if (at === -1) return input;
    const end = at + raw.length;
    const startsWord = at === 0 || BOUNDARY.test(input[at - 1]);
    const endsWord = end === input.length || BOUNDARY.test(input[end]);
    if (startsWord && endsWord) {
      const left = input.slice(0, at).replace(/[ \t\n\r]+$/, "");
      const right = input.slice(end).replace(/^[ \t\n\r]+/, "");
      return left && right ? `${left} ${right}` : left + right;
    }
    from = at + 1;
  }
  return input;
}
