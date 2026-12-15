import { describe, expect, it } from "vitest";
import { ipcErrorMessage } from "../ipc-error";

describe("ipcErrorMessage", () => {
  it("Electron이 붙인 채널·오류 종류 접두어를 뗌", () => {
    expect(
      ipcErrorMessage(
        new Error(
          "Error invoking remote method 'addLibraryPath': ValidationError: 이미 등록된 라이브러리 안의 폴더입니다: D:\\Games",
        ),
      ),
    ).toBe("이미 등록된 라이브러리 안의 폴더입니다: D:\\Games");
  });

  it("오류 종류가 없거나 접두어가 없으면 그대로", () => {
    expect(
      ipcErrorMessage(new Error("Error invoking remote method 'x': 실패")),
    ).toBe("실패");
    expect(ipcErrorMessage(new Error("그냥 오류"))).toBe("그냥 오류");
    expect(ipcErrorMessage("문자열")).toBe("문자열");
  });
});
