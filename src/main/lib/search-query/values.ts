export type ValueResult<T> =
  { ok: true; value: T } | { ok: false; reason: "incomplete" | "invalid" };

/** step: 입력한 마지막 자릿수 한 칸 */
export interface NumberValue {
  value: number;
  step: number;
}

/** 로컬 자정 epoch ms, [start, end) */
export interface DatePeriod {
  start: number;
  end: number;
}

const INCOMPLETE = { ok: false, reason: "incomplete" } as const;
const INVALID = { ok: false, reason: "invalid" } as const;

const NUMBER_PATTERN = /^(\d[\d,]*)(?:\.(\d*))?([a-z]*)$/i;

interface NumberOptions {
  units: Record<string, number>;
  /** 단위를 생략했을 때의 배수 */
  defaultMultiplier: number;
  integer: boolean;
}

function parseNumberWithUnit(
  raw: string,
  { units, defaultMultiplier, integer }: NumberOptions,
): ValueResult<NumberValue> {
  const match = NUMBER_PATTERN.exec(raw.trim());
  if (!match) return INVALID;

  const [, intPart, decimalPart, rawUnit] = match;
  const unit = rawUnit.toLowerCase();
  const hasDot = decimalPart !== undefined;

  if (hasDot && decimalPart === "") return unit === "" ? INCOMPLETE : INVALID;

  let multiplier = defaultMultiplier;
  if (unit !== "") {
    if (!Object.hasOwn(units, unit)) {
      const isPrefix = Object.keys(units).some((u) => u.startsWith(unit));
      return isPrefix ? INCOMPLETE : INVALID;
    }
    multiplier = units[unit];
  }

  const decimals = decimalPart?.length ?? 0;
  const number = Number(
    `${intPart.replace(/,/g, "")}${hasDot ? `.${decimalPart}` : ""}`,
  );
  const scaled = number * multiplier;

  return {
    ok: true,
    value: {
      value: integer ? Math.round(scaled) : scaled,
      step: multiplier / 10 ** decimals,
    },
  };
}

export function parseCount(raw: string): ValueResult<NumberValue> {
  return parseNumberWithUnit(raw, {
    units: { k: 1000, m: 1000000 },
    defaultMultiplier: 1,
    integer: true,
  });
}

export function parseRating(raw: string): ValueResult<NumberValue> {
  return parseNumberWithUnit(raw, {
    units: {},
    defaultMultiplier: 1,
    integer: false,
  });
}

export function parseDuration(raw: string): ValueResult<NumberValue> {
  return parseNumberWithUnit(raw, {
    units: { h: 3600, m: 60 },
    defaultMultiplier: 3600,
    integer: true,
  });
}

export function parseSize(raw: string): ValueResult<NumberValue> {
  return parseNumberWithUnit(raw, {
    units: { kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3, tb: 1024 ** 4 },
    defaultMultiplier: 1024 ** 2,
    integer: true,
  });
}

// 0 한 자리는 두 자리 월·일(06, 05)을 치는 도중으로 본다
const DATE_INCOMPLETE =
  /^\d{1,3}$|^\d{4}-$|^\d{4}-0$|^\d{4}-\d{1,2}-$|^\d{4}-\d{1,2}-0$/;
const DATE_PATTERN = /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/;

export function parseDatePeriod(raw: string): ValueResult<DatePeriod> {
  const text = raw.trim();
  if (DATE_INCOMPLETE.test(text)) return INCOMPLETE;

  const match = DATE_PATTERN.exec(text);
  if (!match) return INVALID;

  const year = Number(match[1]);
  const month = match[2] === undefined ? 1 : Number(match[2]);
  const day = match[3] === undefined ? 1 : Number(match[3]);

  // Date는 범위를 넘는 값을 이월시키므로 되읽어 같은 날짜인지 확인
  const start = new Date(year, month - 1, day);
  if (
    start.getFullYear() !== year ||
    start.getMonth() !== month - 1 ||
    start.getDate() !== day
  ) {
    return INVALID;
  }

  const end =
    match[3] !== undefined
      ? new Date(year, month - 1, day + 1)
      : match[2] !== undefined
        ? new Date(year, month, 1)
        : new Date(year + 1, 0, 1);

  return { ok: true, value: { start: start.getTime(), end: end.getTime() } };
}
