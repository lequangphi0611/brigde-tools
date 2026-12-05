import { describe, expect, it } from "vitest";
import { parseCurrentBuildSource, zipFreshness } from "./zip-freshness.ts";

const current = parseCurrentBuildSource(JSON.stringify({ version: "20261203-051000", builtAt: "2026-12-03T05:10:00Z", source: { zip: "a.zip", sha256: "S", downloadedAt: "2026-12-03T05:00:00Z" } }));

describe("zipFreshness", () => {
  it("cùng sha256: already_deployed", () => {
    expect(zipFreshness({ sha256: "S", mtimeMs: Date.parse("2027-01-01T00:00:00Z") }, current)).toEqual({ result: "already_deployed" });
  });
  it("mtime bằng hoặc sớm hơn: older; muộn hơn 1 giây: ok", () => {
    expect(zipFreshness({ sha256: "T", mtimeMs: Date.parse("2026-12-03T05:00:00Z") }, current)).toEqual({ result: "older", currentDownloadedAt: "2026-12-03T05:00:00Z" });
    expect(zipFreshness({ sha256: "T", mtimeMs: Date.parse("2026-12-02T05:00:00Z") }, current).result).toBe("older");
    expect(zipFreshness({ sha256: "T", mtimeMs: Date.parse("2026-12-03T05:00:01Z") }, current)).toEqual({ result: "ok" });
  });
  it("bản 020a không có source: so với builtAt", () => {
    const old = parseCurrentBuildSource(JSON.stringify({ version: "x", commit: null, builtAt: "2026-12-03T10:15:00Z" }));
    expect(zipFreshness({ sha256: "T", mtimeMs: Date.parse("2026-12-03T10:15:00Z") }, old).result).toBe("older");
    expect(zipFreshness({ sha256: "T", mtimeMs: Date.parse("2026-12-03T10:15:01Z") }, old).result).toBe("ok");
  });
  it("không có / hỏng: unknown", () => {
    expect(zipFreshness({ sha256: "T", mtimeMs: 1 }, null)).toEqual({ result: "unknown" });
    expect(parseCurrentBuildSource("{hỏng")).toBeNull();
    expect(parseCurrentBuildSource("[]")).toBeNull();
    expect(parseCurrentBuildSource("{}")).toBeNull();
  });
});
