import { describe, expect, it } from "vitest";
import { deployShortcutCmd, isOurDeployShortcut } from "./deploy-shortcut.ts";

const ROOT = "C:\\tools\\bridge tools Việt 100%";

describe("deployShortcutCmd", () => {
  it("AC-16: nội dung CRLF, nhân đôi %, dòng trước chcp thuần ASCII", () => {
    const text = deployShortcutCmd(ROOT);
    expect(text.split("\r\n")).toEqual([
      "@echo off",
      "rem bridge-tools-deploy-shortcut",
      "title Deploy Bridge Tools",
      "chcp 65001 >nul",
      'call "C:\\tools\\bridge tools Việt 100%%\\bridge-tools.cmd" deploy',
      "echo.",
      "pause",
      "",
    ]);
    const beforeChcp = text.slice(0, text.indexOf("chcp 65001"));
    expect(beforeChcp).toMatch(/^[\x00-\x7f]*$/);
  });
});

describe("isOurDeployShortcut", () => {
  it("nhận file do mình ghi cho đúng installRoot", () => {
    expect(isOurDeployShortcut(deployShortcutCmd(ROOT), ROOT)).toBe(true);
  });
  it("từ chối file lạ hoặc installRoot khác", () => {
    expect(isOurDeployShortcut("@echo off\r\necho hi\r\n", ROOT)).toBe(false);
    expect(isOurDeployShortcut(deployShortcutCmd("C:\\other"), ROOT)).toBe(false);
    expect(isOurDeployShortcut("rem bridge-tools-deploy-shortcut\r\n", ROOT)).toBe(false);
  });
  it("so đường dẫn không phân biệt hoa/thường (Windows)", () => {
    expect(isOurDeployShortcut(deployShortcutCmd("C:\\Tools\\Bridge-Tools"), "c:\\tools\\bridge-tools")).toBe(true);
    expect(isOurDeployShortcut(deployShortcutCmd("C:\\Tools\\Bridge-Tools"), "C:\\tools\\other")).toBe(false);
  });
});
