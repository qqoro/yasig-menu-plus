/**
 * main 핸들러가 던진 오류에서 사용자에게 보일 문구만 꺼낸다
 *
 * Electron은 invoke 오류 메시지 앞에 "Error invoking remote method '채널': ValidationError: "를 붙인다.
 */
export function ipcErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(
    /^Error invoking remote method '[^']*': (?:[A-Za-z]*Error: )?/,
    "",
  );
}
