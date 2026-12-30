import { describe, expect, it } from "vitest";
import { parseAutoLogResult } from "./auto-log-result.ts";

const raw = {
  id: 7,
  date: "2026-12-29",
  outcome: "partial",
  dueAt: "2026-12-30T03:00:00.000Z",
  ranAt: "2026-12-30T03:00:05.000Z",
  late: false,
  loggedLines: 1,
  loggedMinutes: 240,
  leftLines: 2,
  uncertainLines: 0,
  checkLines: 0,
  missingMinutes: null,
  stopped: "unauthorized",
};

describe("206 AutoLogResultDto", () => {
  it("đủ trường; khoá lạ bị bỏ qua", () => {
    expect(parseAutoLogResult({ ...raw, extra: 1, undo: { x: 1 } })).toEqual({ ...raw, undo: null });
  });
  it("207 đọc đủ khoá `undo`", () => {
    const undo = { available: true, undoneLines: 1, undoneMinutes: 120, uncertainLines: 1, openLines: 2 };
    expect(parseAutoLogResult({ ...raw, undo })?.undo).toEqual(undo);
  });
  it("thiếu id, ngày, mã lạ, số âm, stopped lạ → null", () => {
    for (const patch of [{ id: undefined }, { date: "29/12" }, { outcome: "x" }, { loggedLines: -1 }, { stopped: "x" }, { late: "no" }, { missingMinutes: undefined }])
      expect(parseAutoLogResult({ ...raw, ...patch })).toBeNull();
  });
});
