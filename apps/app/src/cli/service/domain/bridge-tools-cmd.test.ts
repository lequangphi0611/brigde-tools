import { describe, expect, it } from "vitest";
import { bridgeToolsCmd } from "./bridge-tools-cmd.ts";

describe("bridgeToolsCmd", () => {
  const text = bridgeToolsCmd("C:\\Program Files\\nodejs\\node.exe");
  it("CRLF, quote đường dẫn có dấu cách, chuyển đối số", () => {
    expect(text).toContain("\r\n");
    expect(text).not.toMatch(/[^\r]\n/);
    expect(text).toContain('"C:\\Program Files\\nodejs\\node.exe" --disable-warning=ExperimentalWarning --import tsx');
    expect(text).toContain('\\apps\\app\\src\\cli\\service\\main.ts" %*');
    expect(text).toContain("%CURRENT%");
  });
  it("gốc cài lấy bằng %~dp0, không nhúng installRoot (code page OEM)", () => {
    expect(text).toContain('set "BRIDGE_TOOLS_ROOT=%~dp0"');
    expect(text).not.toContain("tools\\bridge");
    // mọi dòng trước chcp 65001 là ASCII thuần
    const head = text.slice(0, text.indexOf("chcp 65001"));
    expect(head).toMatch(/^[\x00-\x7f]*$/);
  });
  it("tắt ExperimentalWarning của node:sqlite ngay trên dòng node (Node >= 22.13)", () => {
    const line = bridgeToolsCmd("C:\\node\\node.exe").split("\r\n").find((l) => l.includes("main.ts"));
    expect(line).toContain("--disable-warning=ExperimentalWarning --import tsx");
  });
  it("chcp 65001 ngay trước dòng chạy node, khôi phục code page cũ và giữ mã thoát", () => {
    const at = (s: string) => text.indexOf(s);
    expect(at("chcp 65001 >nul")).toBeGreaterThan(-1);
    expect(at("chcp 65001 >nul")).toBeLessThan(at("--import tsx"));
    expect(at("--import tsx")).toBeLessThan(at("chcp %OLDCP%"));
    expect(text).toContain('set "RC=%ERRORLEVEL%"');
    expect(text).toContain("exit /b %RC%");
  });
  it("nodePath có chữ Việt và % -> % nhân đôi", () => {
    const t = bridgeToolsCmd("D:\\Công cụ 100%\\node.exe");
    expect(t).toContain('"D:\\Công cụ 100%%\\node.exe" --disable-warning=ExperimentalWarning --import tsx');
  });
  it("xoá CURRENT trước set /p và báo current_missing khi current.txt rỗng (review vòng 2)", () => {
    const lines = bridgeToolsCmd("C:\\node\\node.exe").split("\r\n");
    const setp = lines.findIndex((l) => l.startsWith("set /p CURRENT="));
    expect(lines[setp - 1]).toBe('set "CURRENT="');
    expect(lines[setp + 1]).toBe("if not defined CURRENT (");
  });
});
