/** Dòng đánh dấu để `uninstall` nhận ra lối tắt do mình ghi. */
export const DEPLOY_SHORTCUT_MARKER = "rem bridge-tools-deploy-shortcut";
export const DEPLOY_SHORTCUT_FILE = "Deploy Bridge Tools.cmd";

function callLine(installRoot: string): string {
  return `call "${installRoot.replaceAll("%", "%%")}\\bridge-tools.cmd" deploy`;
}

/**
 * Nội dung `Deploy Bridge Tools.cmd` (AC-16). cmd.exe đọc theo code page OEM: các dòng trước `chcp 65001` thuần ASCII,
 * `installRoot` chỉ xuất hiện sau đó, `%` nhân đôi. CRLF.
 */
export function deployShortcutCmd(installRoot: string): string {
  return ["@echo off", DEPLOY_SHORTCUT_MARKER, "title Deploy Bridge Tools", "chcp 65001 >nul", callLine(installRoot), "echo.", "pause", ""].join("\r\n");
}

/** File là lối tắt do mình ghi cho đúng `installRoot` (có dòng đánh dấu và đúng dòng `call`). */
export function isOurDeployShortcut(text: string, installRoot: string): boolean {
  // Windows không phân biệt hoa/thường trong đường dẫn: so không phân biệt.
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).map((l) => l.trim().toLowerCase());
  return lines.includes(DEPLOY_SHORTCUT_MARKER) && lines.includes(callLine(installRoot).toLowerCase());
}
