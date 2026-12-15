function toComparable(p: string): string {
  return p.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase() || "/";
}

/**
 * child가 parent와 같은 경로이거나 그 하위 경로인지
 * Windows 기준이라 대소문자와 구분자(\, /)를 구분하지 않는다
 */
export function isSameOrSubPath(child: string, parent: string): boolean {
  const c = toComparable(child);
  const p = toComparable(parent);
  if (c === p) return true;
  return c.startsWith(p.endsWith("/") ? p : `${p}/`);
}
