import { describe, expect, it } from "vitest";
import { buildLaunchToast } from "../launch-toast";

describe("buildLaunchToast", () => {
  it("일반 실행은 제목과 실행 파일 이름", () => {
    expect(
      buildLaunchToast({
        executablePath: "C:\\Games\\가상 게임\\Game.exe",
        title: "가상 게임",
      }),
    ).toEqual({
      fileName: "Game.exe",
      message: "가상 게임을(를) 실행했습니다.",
      description: "Game.exe",
    });
  });

  it("치트 실행은 치트 창 여는 키를 안내", () => {
    const content = buildLaunchToast({
      executablePath: "C:/Games/가상 게임/Game.exe",
      title: "가상 게임",
      cheat: true,
    });
    expect(content.message).toBe("가상 게임을(를) 치트 모드로 실행했습니다.");
    expect(content.description).toBe(
      "게임에서 C 키를 누르면 치트 창이 열립니다. (Game.exe)",
    );
  });

  it("제목을 모르면 게임으로 부른다", () => {
    expect(buildLaunchToast({ executablePath: "Game.exe" }).message).toBe(
      "게임을 실행했습니다.",
    );
  });
});
