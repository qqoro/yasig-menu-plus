export interface FirstRunInput {
  /** 불러오는 중이면 undefined */
  pathCount: number | undefined;
  scannedPathCount: number;
  /** DB 전체 게임 수, 불러오는 중이면 undefined */
  libraryTotalCount: number | undefined;
  isSyncing: boolean;
  /** 이번 실행에서 동기화를 시작한 적이 있는지 */
  syncStarted: boolean;
}

export function shouldShowFirstRun(input: FirstRunInput): boolean {
  // 불러오는 중에는 기존 사용자에게 깜빡이지 않도록 숨긴다
  if (input.pathCount === undefined) return false;
  if (input.pathCount === 0) return true;
  if (input.isSyncing || input.syncStarted) return false;
  if (input.libraryTotalCount === undefined) return false;
  // 스캔 기록이 비어 있어도 게임이 있으면 기존 사용자다
  return input.scannedPathCount === 0 && input.libraryTotalCount === 0;
}
