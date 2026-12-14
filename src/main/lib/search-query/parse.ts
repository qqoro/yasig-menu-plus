import { resolveField, resolveFlag, type FieldDef } from "./fields.js";
import { isTypingPrefixOf } from "./suggest.js";
import type {
  FieldKind,
  Op,
  ParseResult,
  ParsedValue,
  SearchNode,
  SearchWarning,
} from "./types.js";
import {
  parseCount,
  parseDatePeriod,
  parseDuration,
  parseRating,
  parseSize,
  type ValueResult,
} from "./values.js";

const WORD_PATTERN =
  /^(-?)([^\s:=<>"]+)(:>=|:<=|:>|:<|:=|>=|<=|:|=|>|<)([\s\S]*)$/;

const WARNING_NUMBER = "숫자가 아니라서 제목 검색어로 처리했어요";
const WARNING_DATE =
  "날짜 형식(2023, 2023-06, 2023-06-15)이 아니라서 제목 검색어로 처리했어요";
const WARNING_FLAG = "알 수 없는 상태 값이라서 제목 검색어로 처리했어요";
const WARNING_TEXT_COMPARE =
  "이 조건에는 비교 연산자를 쓸 수 없어서 제목 검색어로 처리했어요";

const NUMBER_PARSERS = {
  count: parseCount,
  rating: parseRating,
  duration: parseDuration,
  size: parseSize,
} as const;

type Outcome =
  | { type: "value"; value: ParsedValue; op: Op }
  | { type: "drop" }
  | { type: "invalid"; warning?: string };

// 전각 공백·NBSP는 제목의 일부로 남겨 둔다
const SEPARATOR = /[ \t\n\r]/;

/** 따옴표 밖의 공백으로 단어를 나눈다. 닫히지 않은 따옴표는 끝까지 한 단어 */
function tokenize(input: string): string[] {
  const words: string[] = [];
  let current = "";
  let inQuote = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuote && ch === "\\" && input[i + 1] === '"') {
      current += '\\"';
      i++;
      continue;
    }
    if (ch === '"') inQuote = !inQuote;
    if (!inQuote && SEPARATOR.test(ch)) {
      if (current) words.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  if (current) words.push(current);
  return words;
}

/** 따옴표를 벗기고 따옴표 안의 `\"`만 `"`로 되돌린다 */
function unquote(text: string): string {
  let result = "";
  let inQuote = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuote && ch === "\\" && text[i + 1] === '"') {
      result += '"';
      i++;
    } else if (ch === '"') {
      inQuote = !inQuote;
    } else {
      result += ch;
    }
  }
  return result;
}

function normalizeOp(rawOp: string): Op {
  return (
    rawOp.startsWith(":") && rawOp.length > 1 ? rawOp.slice(1) : rawOp
  ) as Op;
}

/** 조건 모양의 단어를 필드 이름·연산자·값(따옴표 해제)으로 나눈다 */
export function splitCondition(
  raw: string,
): { negated: boolean; name: string; op: Op; value: string } | null {
  const match = raw.startsWith('"') ? null : WORD_PATTERN.exec(raw);
  if (!match) return null;
  const [, negation, name, rawOp, rawValue] = match;
  return {
    negated: negation === "-",
    name,
    op: normalizeOp(rawOp),
    value: unquote(rawValue),
  };
}

function isComparison(op: Op): boolean {
  return op !== ":" && op !== "=";
}

function fromResult<T>(
  result: ValueResult<T>,
  toValue: (value: T) => ParsedValue,
  op: Op,
  warning: string,
): Outcome {
  if (result.ok) return { type: "value", value: toValue(result.value), op };
  if (result.reason === "incomplete") return { type: "drop" };
  return { type: "invalid", warning: isComparison(op) ? warning : undefined };
}

function interpretFlag(def: FieldDef, rawValue: string, op: Op): Outcome {
  if (isComparison(op))
    return { type: "invalid", warning: WARNING_TEXT_COMPARE };
  const flag = resolveFlag(def, rawValue);
  if (flag) {
    return { type: "value", value: { type: "flag", flag: flag.id }, op: ":" };
  }
  const lower = rawValue.toLowerCase();
  const isPrefix = def.flags?.some(
    (f) => isTypingPrefixOf(lower, f.en) || isTypingPrefixOf(rawValue, f.ko),
  );
  return isPrefix
    ? { type: "drop" }
    : { type: "invalid", warning: WARNING_FLAG };
}

function interpret(
  kind: FieldKind,
  def: FieldDef,
  op: Op,
  value: string,
): Outcome {
  switch (kind) {
    case "relation":
    case "provider":
    case "externalId":
    case "memo":
      if (isComparison(op)) {
        return { type: "invalid", warning: WARNING_TEXT_COMPARE };
      }
      return { type: "value", value: { type: "text", value }, op };
    case "date":
      return fromResult(
        parseDatePeriod(value),
        (p) => ({ type: "date", start: p.start, end: p.end }),
        op,
        WARNING_DATE,
      );
    case "flag":
      return interpretFlag(def, value, op);
    default:
      return fromResult(
        NUMBER_PARSERS[kind](value),
        (n) => ({ type: "number", value: n.value, step: n.step }),
        op,
        WARNING_NUMBER,
      );
  }
}

export function parseSearch(input: string): ParseResult {
  const children: SearchNode[] = [];
  const warnings: SearchWarning[] = [];

  for (const raw of tokenize(input)) {
    const asText = (): SearchNode => ({
      kind: "text",
      value: raw.startsWith('"') ? unquote(raw) : raw,
      raw,
    });

    const match = raw.startsWith('"') ? null : WORD_PATTERN.exec(raw);
    const def = match ? resolveField(match[2]) : undefined;
    if (!match || !def) {
      children.push(asText());
      continue;
    }

    const [, negation, , rawOp, rawValue] = match;
    const value = unquote(rawValue);
    if (value === "") continue;

    const outcome = interpret(def.kind, def, normalizeOp(rawOp), value);
    if (outcome.type === "drop") continue;
    if (outcome.type === "invalid") {
      children.push({ kind: "text", value: raw, raw });
      if (outcome.warning) warnings.push({ raw, message: outcome.warning });
      continue;
    }

    const condition: SearchNode = {
      kind: "condition",
      field: def.id,
      op: outcome.op,
      value: outcome.value,
      raw,
    };
    children.push(negation ? { kind: "not", child: condition } : condition);
  }

  return { tree: { kind: "and", children }, warnings };
}
