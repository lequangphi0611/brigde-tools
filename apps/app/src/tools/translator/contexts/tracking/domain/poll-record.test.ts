import { describe, expect, it } from "vitest";
import { aggregatePollRecord } from "./poll-record.ts";

const T = "2026-12-01T03:00:00Z";
describe("aggregatePollRecord (013a AC-8)", () => {
  it("FAIL thắng, reason của project FAIL đầu tiên", () => {
    expect(aggregatePollRecord(T, [{ status: "OK" }, { status: "FAIL", reason: "github:network" }, { status: "FAIL", reason: "storage" }, { status: "BASELINE" }])).toEqual({
      finishedAt: T, status: "FAIL", reason: "github:network",
    });
  });
  it("PARTIAL > BASELINE > OK", () => {
    expect(aggregatePollRecord(T, [{ status: "OK" }, { status: "PARTIAL" }]).status).toBe("PARTIAL");
    expect(aggregatePollRecord(T, [{ status: "OK" }, { status: "BASELINE" }]).status).toBe("BASELINE");
    expect(aggregatePollRecord(T, [{ status: "OK" }, { status: "OK" }]).status).toBe("OK");
  });
  it("một project giữ nguyên", () => {
    expect(aggregatePollRecord(T, [{ status: "FAIL", reason: "internal" }])).toEqual({ finishedAt: T, status: "FAIL", reason: "internal" });
    expect(aggregatePollRecord(T, [{ status: "OK" }])).toEqual({ finishedAt: T, status: "OK" });
  });
});
