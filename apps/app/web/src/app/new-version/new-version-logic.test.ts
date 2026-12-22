import { describe, expect, it } from "vitest";
import { newVersionAvailable, nextBaseline, parseServerVersion } from "./new-version-logic.ts";

describe("parseServerVersion (AC-10)", () => {
  it("thân /api/health hợp lệ → build.version", () => {
    expect(parseServerVersion({ ok: true, app: "bridge-tools", build: { version: "20261222-100000", commit: null } })).toBe("20261222-100000");
    expect(parseServerVersion({ ok: true, app: "bridge-tools", build: { version: "20261222-100000", commit: "abc1234" } })).toBe("20261222-100000");
  });

  it("dev / unknown là chuỗi như mọi chuỗi khác", () => {
    expect(parseServerVersion({ ok: true, build: { version: "dev", commit: null } })).toBe("dev");
    expect(parseServerVersion({ ok: true, build: { version: "unknown", commit: null } })).toBe("unknown");
  });

  it("sai hình → null (lần kiểm hỏng)", () => {
    for (const json of [{}, null, "x", 1, [], { build: null }, { build: [] }, { build: {} }, { build: { version: 20261222 } }, { build: { version: "" } }, { build: "20261222" }]) {
      expect(parseServerVersion(json), JSON.stringify(json)).toBeNull();
    }
  });
});

describe("nextBaseline (AC-10, D-2)", () => {
  it("chưa có mốc: lần kiểm thành công đầu tiên thành mốc", () => {
    expect(nextBaseline(null, "A")).toBe("A");
  });
  it("đã có mốc thì giữ nguyên", () => {
    expect(nextBaseline("A", "B")).toBe("A");
    expect(nextBaseline("A", "A")).toBe("A");
    expect(nextBaseline("A", null)).toBe("A");
  });
  it("lần kiểm hỏng không đặt mốc", () => {
    expect(nextBaseline(null, null)).toBeNull();
  });
});

describe("newVersionAvailable (AC-10, D-3)", () => {
  it("chưa có mốc hoặc chưa có lần kiểm thành công → không", () => {
    expect(newVersionAvailable(null, "A")).toBe(false);
    expect(newVersionAvailable("A", null)).toBe(false);
    expect(newVersionAvailable(null, null)).toBe(false);
  });
  it("so chuỗi chính xác", () => {
    expect(newVersionAvailable("A", "A")).toBe(false);
    expect(newVersionAvailable("A", "B")).toBe(true);
    expect(newVersionAvailable("dev", "dev")).toBe(false);
    expect(newVersionAvailable("20261222-090000", "unknown")).toBe(true);
    expect(newVersionAvailable("20261222-090000", "20261222-090000")).toBe(false);
  });
});
