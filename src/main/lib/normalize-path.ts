import { realpathSync } from "fs";
import { realpath } from "fs/promises";
import path from "path";

/**
 * 디스크에 접근하지 않는 정규화: 절대 경로 변환, 구분자 통일, 끝 구분자 제거 (루트 드라이브 제외)
 */
export function resolvePathLexically(inputPath: string): string {
  const resolved = path.resolve(inputPath.trim());
  if (resolved === path.parse(resolved).root) return resolved;
  return resolved.replace(/[\\/]+$/, "");
}

/**
 * 경로 정규화
 * 1. resolvePathLexically() — 절대 경로 변환, 구분자 통일, 끝 구분자 제거
 * 2. realpathSync.native() — 파일 시스템의 실제 대소문자 반영
 */
export function normalizePath(inputPath: string): string {
  const resolved = resolvePathLexically(inputPath);
  try {
    return realpathSync.native(resolved);
  } catch {
    return resolved;
  }
}

/**
 * normalizePath의 비동기판 — 연결이 끊긴 네트워크 드라이브에서 메인 스레드가 SMB 타임아웃 동안 멈추지 않게 한다
 */
export async function normalizePathAsync(
  inputPath: string,
  timeoutMs = 3000,
): Promise<string> {
  const resolved = resolvePathLexically(inputPath);
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      realpath(resolved),
      new Promise<string>((resolveTimeout) => {
        timer = setTimeout(() => resolveTimeout(resolved), timeoutMs);
      }),
    ]);
  } catch {
    return resolved;
  } finally {
    clearTimeout(timer);
  }
}
