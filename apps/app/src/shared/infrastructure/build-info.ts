import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Thông tin bản dựng (020a): `build-info.json` ở gốc mã nguồn do lệnh cài ghi; chạy từ mã nguồn thì không có file. */
export interface BuildInfo {
  readonly version: string;
  readonly commit: string | null;
}

export const DEV_BUILD_INFO: BuildInfo = { version: "dev", commit: null };
export const UNKNOWN_BUILD_INFO: BuildInfo = { version: "unknown", commit: null };

/** Gốc mã nguồn (tương đối theo file này, như `DEFAULT_CLAUDE_CLI_CONFIG`). */
export const BUILD_INFO_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../../build-info.json");

const VERSION = /^\d{8}-\d{6}$/;
const COMMIT = /^[0-9a-f]{7,40}$/;

/** Hỏng / sai dạng → `unknown` (app vẫn chạy). */
export function parseBuildInfo(text: string): BuildInfo {
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^﻿/, ""));
  } catch {
    return UNKNOWN_BUILD_INFO;
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return UNKNOWN_BUILD_INFO;
  const { version, commit = null } = raw as Record<string, unknown>;
  if (typeof version !== "string" || !VERSION.test(version)) return UNKNOWN_BUILD_INFO;
  if (commit !== null && (typeof commit !== "string" || !COMMIT.test(commit))) return UNKNOWN_BUILD_INFO;
  return { version, commit };
}

function readFileOrNull(file: string): string | null {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

/** Không có file → `dev`. `read` tiêm được để test. */
export function readBuildInfo(read: () => string | null = () => readFileOrNull(BUILD_INFO_FILE)): BuildInfo {
  const text = read();
  return text === null ? DEV_BUILD_INFO : parseBuildInfo(text);
}
