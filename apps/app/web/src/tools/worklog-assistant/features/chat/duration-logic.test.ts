import { describe, expect, it } from "vitest";
import { parseDurationInput } from "./duration-logic.ts";

describe("parseDurationInput (095 AC-15)", () => {
  it.each([
    ["1.5", 90],
    ["1,5", 90],
    ["2", 120],
    ["1h", 60],
    ["1h30", 90],
    ["1h30m", 90],
    ["45m", 45],
    ["45p", 45],
    // UI-5 làm rõ 1: ô điền sẵn theo formatWorklogDuration.
    ["1h 30m", 90],
    ["2h", 120],
    ["0.25", 15],
    [" 1H30M ", 90],
    ["24h", 1440],
    ["1m", 1],
  ])("%s → %d phút", (raw, minutes) => {
    expect(parseDurationInput(raw)).toEqual({ ok: true, minutes });
  });

  it("trống → null", () => {
    expect(parseDurationInput("")).toEqual({ ok: true, minutes: null });
    expect(parseDurationInput("   ")).toEqual({ ok: true, minutes: null });
  });

  it.each(["abc", "0", "25h", "-1", "1h60", "0m", "1.5.2", "h", "1 h 30 x", "1441m"])("%s → lỗi", (raw) => {
    expect(parseDurationInput(raw)).toEqual({ ok: false });
  });
});
