import {
  FIELD_DEFS,
  resolveField,
  resolveFlag,
  type FieldDef,
} from "./fields.js";
import type { FieldKind } from "./types.js";

const HANGUL_BASE = 0xac00;
const HANGUL_END = 0xd7a3;
const CHOSEONG = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
// 종성 인덱스 1~27, 인덱스 0은 받침 없음
const JONGSEONG = [
  "",
  "ㄱ",
  "ㄲ",
  "ㄳ",
  "ㄴ",
  "ㄵ",
  "ㄶ",
  "ㄷ",
  "ㄹ",
  "ㄺ",
  "ㄻ",
  "ㄼ",
  "ㄽ",
  "ㄾ",
  "ㄿ",
  "ㅀ",
  "ㅁ",
  "ㅂ",
  "ㅄ",
  "ㅅ",
  "ㅆ",
  "ㅇ",
  "ㅈ",
  "ㅊ",
  "ㅋ",
  "ㅌ",
  "ㅍ",
  "ㅎ",
];

const JUNGSEONG = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ";
// 두벌식에서 두 번 눌러 만드는 겹모음·겹받침
const COMPOUND_JAMO: Record<string, string> = {
  ㄳ: "ㄱㅅ",
  ㄵ: "ㄴㅈ",
  ㄶ: "ㄴㅎ",
  ㄺ: "ㄹㄱ",
  ㄻ: "ㄹㅁ",
  ㄼ: "ㄹㅂ",
  ㄽ: "ㄹㅅ",
  ㄾ: "ㄹㅌ",
  ㄿ: "ㄹㅍ",
  ㅀ: "ㄹㅎ",
  ㅄ: "ㅂㅅ",
  ㅘ: "ㅗㅏ",
  ㅙ: "ㅗㅐ",
  ㅚ: "ㅗㅣ",
  ㅝ: "ㅜㅓ",
  ㅞ: "ㅜㅔ",
  ㅟ: "ㅜㅣ",
  ㅢ: "ㅡㅣ",
};

function splitJamo(jamo: string): string {
  return COMPOUND_JAMO[jamo] ?? jamo;
}

/** 한글을 자판에서 누른 순서의 자모열로 푼다. 한글이 아닌 문자는 그대로 둔다 */
export function jamoOf(text: string): string {
  let out = "";
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    if (code < HANGUL_BASE || code > HANGUL_END) {
      out += splitJamo(ch);
      continue;
    }
    const offset = code - HANGUL_BASE;
    out +=
      CHOSEONG[Math.floor(offset / 28 / 21)] +
      splitJamo(JUNGSEONG[Math.floor(offset / 28) % 21]) +
      splitJamo(JONGSEONG[offset % 28]);
  }
  return out;
}

/** 입력이 이름을 치는 도중일 수 있는지. IME 조합 중인 한글도 자모 단위로 본다 */
export function isTypingPrefixOf(input: string, name: string): boolean {
  const typed = jamoOf(input);
  const full = jamoOf(name);
  return full.startsWith(typed) && full !== typed;
}

function compose(cho: number, jung: number, jong: number): string {
  return String.fromCharCode(HANGUL_BASE + (cho * 21 + jung) * 28 + jong);
}

/** 한글을 입력하는 도중 IME가 보여주는 중간 상태를 모두 나열한다. */
export function koreanPartials(word: string): string[] {
  const result = new Set<string>();
  let prefix = "";
  let prevJong = -1;
  for (const ch of word) {
    const code = ch.charCodeAt(0);
    if (code < HANGUL_BASE || code > HANGUL_END) {
      result.add(prefix + ch);
      prefix += ch;
      prevJong = -1;
      continue;
    }
    const offset = code - HANGUL_BASE;
    const jong = offset % 28;
    const jung = Math.floor(offset / 28) % 21;
    const cho = Math.floor(offset / 28 / 21);

    result.add(prefix + CHOSEONG[cho]);
    if (jong !== 0) result.add(prefix + compose(cho, jung, 0));
    result.add(prefix + ch);

    // 앞 글자에 받침이 없으면 지금 초성이 앞 글자의 받침으로 붙어 보인다
    if (prevJong === 0) {
      const jongIdx = JONGSEONG.indexOf(CHOSEONG[cho]);
      if (jongIdx > 0) {
        const prev = prefix.charCodeAt(prefix.length - 1);
        result.add(prefix.slice(0, -1) + String.fromCharCode(prev + jongIdx));
      }
    }
    prefix += ch;
    prevJong = jong;
  }
  return [...result];
}

export function suggestFieldNames(input: string): string[] {
  const lower = input.toLowerCase();
  const en: string[] = [];
  const ko: string[] = [];
  for (const def of FIELD_DEFS) {
    if (def.en.startsWith(lower)) en.push(`${def.en}:`);
    if (input === "" || koreanPartials(def.ko).some((p) => input.endsWith(p))) {
      ko.push(`${def.ko}:`);
    }
  }
  return [...en, ...ko];
}

// 비교 필드는 연산자·단위 문법을 짐작하기 어려워 예시까지 보여준다
const COMPARISON_KINDS = new Set<FieldKind>([
  "count",
  "rating",
  "duration",
  "size",
  "date",
]);

/** 자동완성 항목 오른쪽에 붙일 설명. DB에서 온 값은 설명이 없다 */
export function describeSuggestion(
  prefix: string | null,
  suggestion: string,
): string | undefined {
  if (prefix) {
    const field = resolveField(prefix);
    return field ? resolveFlag(field, suggestion)?.label : undefined;
  }
  if (!suggestion.endsWith(":")) return undefined;
  const field = resolveField(suggestion.slice(0, -1));
  if (!field) return undefined;
  return COMPARISON_KINDS.has(field.kind)
    ? `${field.label} · ${field.example}`
    : field.label;
}

export function suggestFlagValues(field: FieldDef, input: string): string[] {
  const lower = input.toLowerCase();
  const out: string[] = [];
  for (const flag of field.flags ?? []) {
    if (flag.en.startsWith(lower)) out.push(flag.en);
    if (jamoOf(flag.ko).startsWith(jamoOf(input))) out.push(flag.ko);
  }
  return out;
}
