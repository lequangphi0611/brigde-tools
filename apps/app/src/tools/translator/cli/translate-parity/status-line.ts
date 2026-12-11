/**
 * Dòng trạng thái của `translate-parity` (070, D-9): hợp đồng chống lộ dữ liệu, theo mẫu `translate-issue` (003b).
 * Mọi giá trị là mã từ danh sách cố định, số, hoặc `code` của lỗi Node/SQLite; giá trị lạ làm hàm ném Error.
 * Không bao giờ có model, base URL, tên file mẫu hay nội dung.
 */

import { CLI_CONFIG_FIELDS } from "@app/core-translate";
import type { ParitySummary } from "./parity-report.ts";

export type Outcome = "OK" | "FAIL";

const FIXED_CODES = new Set([
  "usage",
  "samples_not_found",
  "no_samples",
  "too_many_samples",
  "translate:not_configured",
  "data_dir_invalid",
  "output_exists",
  "output_write",
  "interrupted",
  "internal",
]);
const REASON_CODE = /^(storage|credential):[a-z_]+$/;
const SAFE_TOKEN = /^[A-Za-z0-9_]+$/;

export interface ParityStatusFields {
  /** `code` của lỗi Node/SQLite (chỉ ở nhánh FAIL). */
  code?: string | number;
  /** Tên key của cấu hình CLI bị lỗi (chỉ tên, không giá trị). */
  field?: string;
  samples?: number;
  ignored?: number;
  inputErr?: number;
  cliOk?: number;
  cliFail?: number;
  apiOk?: number;
  apiFail?: number;
  cliMsMed?: number;
  cliMsMax?: number;
  apiMsMed?: number;
  apiMsMax?: number;
  fallback?: number;
  data?: "APP_DATA_DIR" | "LOCALAPPDATA" | "XDG_DATA_HOME" | "fallback";
}

type Validator = (v: unknown) => boolean;
const oneOf = (...xs: readonly string[]): Validator => (v) => typeof v === "string" && xs.includes(v);
const count: Validator = (v) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const token: Validator = (v) => count(v) || (typeof v === "string" && SAFE_TOKEN.test(v));

/** Thứ tự cố định của key. */
const SCHEMA: ReadonlyArray<readonly [keyof ParityStatusFields, Validator]> = [
  ["code", token],
  ["field", oneOf(...CLI_CONFIG_FIELDS)],
  ["samples", count],
  ["ignored", count],
  ["inputErr", count],
  ["cliOk", count],
  ["cliFail", count],
  ["apiOk", count],
  ["apiFail", count],
  ["cliMsMed", count],
  ["cliMsMax", count],
  ["apiMsMed", count],
  ["apiMsMax", count],
  ["fallback", count],
  ["data", oneOf("APP_DATA_DIR", "LOCALAPPDATA", "XDG_DATA_HOME", "fallback")],
];

/** Mã lỗi hợp lệ của dòng trạng thái (D-9). */
export function isParityStatusCode(code: string): boolean {
  return FIXED_CODES.has(code) || REASON_CODE.test(code);
}

export function formatParityStatusLine(input: { outcome: Outcome; code?: string; fields: ParityStatusFields }): string {
  const { outcome, code, fields } = input;
  if (outcome !== "OK" && outcome !== "FAIL") throw new Error("status line: outcome không hợp lệ");
  if (outcome === "OK" && code !== undefined) throw new Error("status line: OK không có mã");
  if (outcome === "FAIL" && (code === undefined || !isParityStatusCode(code))) throw new Error("status line: mã lỗi không hợp lệ");
  const known = new Set<string>(SCHEMA.map(([k]) => k));
  for (const key of Object.keys(fields)) {
    if (!known.has(key)) throw new Error("status line: key lạ");
  }
  const parts = ["translate-parity", outcome];
  if (code !== undefined) parts.push(code);
  for (const [key, valid] of SCHEMA) {
    const value = fields[key];
    if (value === undefined) continue;
    if (!valid(value)) throw new Error(`status line: giá trị không hợp lệ cho ${key}`);
    parts.push(`${key}=${value}`);
  }
  return parts.join(" ");
}

/** Trường số của dòng trạng thái lấy từ tóm tắt (ms theo mẫu; vắng khi phía đó không có mẫu nào có kết quả). */
export function statusFieldsOf(summary: ParitySummary): ParityStatusFields {
  const cli = summary["claude-cli"];
  const api = summary["anthropic-api"];
  return {
    samples: summary.samples,
    ignored: summary.ignored,
    inputErr: summary.inputErrors,
    cliOk: cli.ok,
    cliFail: cli.fail,
    apiOk: api.ok,
    apiFail: api.fail,
    ...(cli.msPerSample ? { cliMsMed: cli.msPerSample.median, cliMsMax: cli.msPerSample.max } : {}),
    ...(api.msPerSample ? { apiMsMed: api.msPerSample.median, apiMsMax: api.msPerSample.max } : {}),
    fallback: api.fallbackCalls,
  };
}
