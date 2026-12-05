import { describe, expect, it } from "vitest";
import { parseCurrentRelease, releaseId } from "./release-id.ts";

describe("releaseId", () => {
  it("giờ UTC thành YYYYMMDD-HHmmss", () => {
    expect(releaseId("2026-12-03T10:15:00Z")).toBe("20261203-101500");
    expect(releaseId("2026-01-02T03:04:05.678Z")).toBe("20260102-030405");
  });
  it("ném khi không phải ISO", () => {
    expect(() => releaseId("hôm qua")).toThrow();
  });
});

describe("parseCurrentRelease", () => {
  it("bỏ BOM và xuống dòng", () => {
    expect(parseCurrentRelease("\uFEFF20261203-101500\r\n")).toEqual({ ok: true, id: "20261203-101500" });
    expect(parseCurrentRelease("20261203-101500")).toEqual({ ok: true, id: "20261203-101500" });
  });
  it("không có file: current_missing", () => {
    expect(parseCurrentRelease(null)).toEqual({ ok: false, code: "current_missing" });
  });
  it.each(["", "   \n", "..\\x", "2026-12-03", "20261203-10150", "20261203-101500\\..\\x", "x20261203-101500"])("id sai dạng %j: release_invalid", (t) => {
    expect(parseCurrentRelease(t)).toEqual({ ok: false, code: "release_invalid" });
  });
});
