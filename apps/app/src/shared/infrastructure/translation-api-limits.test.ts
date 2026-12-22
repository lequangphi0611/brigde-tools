import { describe, expect, it } from "vitest";
import { DEFAULT_TRANSLATION_API_LIMITS, parseTranslationApiLimits, readTranslationApiLimits } from "./translation-api-limits.ts";

describe("parseTranslationApiLimits (121 AC-2, AC-3)", () => {
  it("vắng → mặc định 32768 / 900", () => {
    expect(parseTranslationApiLimits(undefined)).toEqual({ ok: true, limits: { maxOutputTokens: 32_768, timeoutSeconds: 900 } });
    expect(parseTranslationApiLimits({})).toEqual({ ok: true, limits: DEFAULT_TRANSLATION_API_LIMITS });
  });
  it("nhận giá trị trong miền, bỏ qua khoá lạ", () => {
    expect(parseTranslationApiLimits({ maxOutputTokens: 40_000, timeoutSeconds: 1200, extra: 1 })).toEqual({ ok: true, limits: { maxOutputTokens: 40_000, timeoutSeconds: 1200 } });
    expect(parseTranslationApiLimits({ maxOutputTokens: 1024 }).ok).toBe(true);
    expect(parseTranslationApiLimits({ maxOutputTokens: 64_000, timeoutSeconds: 10 }).ok).toBe(true);
  });
  it.each([500, 64_001, 1.5, "32768", null])("maxOutputTokens %j sai", (v) => {
    expect(parseTranslationApiLimits({ maxOutputTokens: v })).toEqual({ ok: false, field: "translator.maxOutputTokens" });
  });
  it.each([9, 1801, 1.5, "900", null])("timeoutSeconds %j sai", (v) => {
    expect(parseTranslationApiLimits({ timeoutSeconds: v })).toEqual({ ok: false, field: "translator.timeoutSeconds" });
  });
  it.each([5, "x", null, [], true])("translator %j không phải object", (v) => {
    expect(parseTranslationApiLimits(v)).toEqual({ ok: false, field: "translator" });
  });
});

describe("readTranslationApiLimits", () => {
  it("đọc khối từ file; lỗi file / JSON / gốc không phải object → field translator", () => {
    expect(readTranslationApiLimits("/c.json", () => '{"translator":{"maxOutputTokens":50000}}')).toEqual({ ok: true, limits: { maxOutputTokens: 50_000, timeoutSeconds: 900 } });
    expect(readTranslationApiLimits("/c.json", () => "{}")).toEqual({ ok: true, limits: DEFAULT_TRANSLATION_API_LIMITS });
    expect(readTranslationApiLimits("/c.json", () => { throw new Error("ENOENT"); })).toEqual({ ok: false, field: "translator" });
    expect(readTranslationApiLimits("/c.json", () => "{bad")).toEqual({ ok: false, field: "translator" });
    expect(readTranslationApiLimits("/c.json", () => "[]")).toEqual({ ok: false, field: "translator" });
    expect(readTranslationApiLimits("/c.json", () => '{"translator":{"timeoutSeconds":5}}')).toEqual({ ok: false, field: "translator.timeoutSeconds" });
  });
});
