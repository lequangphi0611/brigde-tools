/**
 * Giới hạn gọi API của job dịch (121, ADR-0051): khối `translator` trong `<dataDir>/config.json`.
 * Chỉ áp cho job dịch khi provider là `anthropic-api`. Lỗi chỉ có tên khoá, không bao giờ chứa giá trị đã nhập.
 */
export interface TranslationApiLimits {
  /** `max_tokens` gửi gateway ở mỗi lần gọi con. */
  readonly maxOutputTokens: number;
  /** Hạn của mỗi lần gọi con, giây. */
  readonly timeoutSeconds: number;
}

export const DEFAULT_TRANSLATION_API_LIMITS: TranslationApiLimits = { maxOutputTokens: 32_768, timeoutSeconds: 900 };

export type TranslationApiLimitsField = "translator" | "translator.maxOutputTokens" | "translator.timeoutSeconds";

export type TranslationApiLimitsResult = { readonly ok: true; readonly limits: TranslationApiLimits } | { readonly ok: false; readonly field: TranslationApiLimitsField };

const inRange = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

/** `raw` = giá trị của khoá `translator` (undefined khi vắng). Khoá lạ bị bỏ qua. */
export function parseTranslationApiLimits(raw: unknown): TranslationApiLimitsResult {
  if (raw === undefined) return { ok: true, limits: DEFAULT_TRANSLATION_API_LIMITS };
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, field: "translator" };
  const o = raw as Record<string, unknown>;
  if (o["maxOutputTokens"] !== undefined && !inRange(o["maxOutputTokens"], 1024, 64_000)) return { ok: false, field: "translator.maxOutputTokens" };
  if (o["timeoutSeconds"] !== undefined && !inRange(o["timeoutSeconds"], 10, 1800)) return { ok: false, field: "translator.timeoutSeconds" };
  return {
    ok: true,
    limits: {
      maxOutputTokens: (o["maxOutputTokens"] as number | undefined) ?? DEFAULT_TRANSLATION_API_LIMITS.maxOutputTokens,
      timeoutSeconds: (o["timeoutSeconds"] as number | undefined) ?? DEFAULT_TRANSLATION_API_LIMITS.timeoutSeconds,
    },
  };
}

/** Đọc lại `config.json` và lấy khối `translator` (mỗi lần chạy job). Lỗi đọc/parse → field `translator`. */
export function readTranslationApiLimits(filePath: string, readFile: (p: string) => string): TranslationApiLimitsResult {
  let raw: unknown;
  try {
    raw = JSON.parse(readFile(filePath).replace(/^﻿/, ""));
  } catch {
    return { ok: false, field: "translator" };
  }
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, field: "translator" };
  return parseTranslationApiLimits((raw as Record<string, unknown>)["translator"]);
}
