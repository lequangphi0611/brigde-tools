import { shQuote } from "./sh-quote.ts";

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

export const MAC_DEPLOY_SHORTCUT_MARKER = "# bridge-tools-deploy-shortcut";
export const MAC_DEPLOY_SHORTCUT_FILE = "Deploy Bridge Tools.command";

const macCallLine = (installRoot: string): string => `${shQuote(`${installRoot}/bridge-tools`)} deploy`;

/** Nội dung `Deploy Bridge Tools.command` (182): bấm đúp thì Terminal chạy file này; chờ Enter để đọc được kết quả. */
export function deployShortcutCommand(installRoot: string): string {
  return ["#!/bin/sh", MAC_DEPLOY_SHORTCUT_MARKER, macCallLine(installRoot), "echo", "printf 'Nhấn Enter để kết thúc. '", "read -r _", ""].join("\n");
}

/** Như `isOurDeployShortcut` cho file `.command`. APFS mặc định không phân biệt hoa/thường nên so không phân biệt. */
export function isOurDeployShortcutCommand(text: string, installRoot: string): boolean {
  const lines = text.split("\n").map((l) => l.trim().toLowerCase());
  return lines.includes(MAC_DEPLOY_SHORTCUT_MARKER) && lines.includes(macCallLine(installRoot).toLowerCase());
}
