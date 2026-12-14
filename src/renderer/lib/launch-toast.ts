export interface LaunchToastInput {
  executablePath: string;
  title?: string;
  cheat?: boolean;
}

export interface LaunchToastContent {
  message: string;
  description: string;
  fileName: string;
}

export function buildLaunchToast({
  executablePath,
  title,
  cheat = false,
}: LaunchToastInput): LaunchToastContent {
  const fileName = executablePath.split(/[/\\]/).pop() || executablePath;
  const target = title ? `${title}을(를)` : "게임을";
  return {
    fileName,
    message: cheat
      ? `${target} 치트 모드로 실행했습니다.`
      : `${target} 실행했습니다.`,
    description: cheat
      ? `게임에서 C 키를 누르면 치트 창이 열립니다. (${fileName})`
      : fileName,
  };
}
