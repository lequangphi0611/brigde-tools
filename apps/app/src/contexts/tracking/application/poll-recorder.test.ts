import { describe, expect, it } from "vitest";
import { PollRecorder } from "./poll-recorder.ts";
import type { PollRecordStore } from "./poll-record-store.port.ts";
import type { PollReport } from "./poll-report.ts";
import type { PollRecord } from "../domain/poll-record.ts";

const NOW = "2026-12-01T03:00:00.000Z";
const stats = { issues: 0, closed: 0, skipped: { pullRequest: 0, draftIssue: 0, inaccessible: 0 }, pages: 1, details: 0, missing: 0, newIssues: 0, newComments: 0, edited: 0, closedChanged: 0, failed: 0 };

function memoryStore(failWrites = false) {
  const state: { last: PollRecord | null; success: string | null } = { last: null, success: null };
  const store: PollRecordStore = {
    last: () => state.last,
    lastSuccessAt: () => state.success,
    record: (r, success) => {
      if (failWrites) throw new Error("db hỏng");
      state.last = r;
      if (success) state.success = r.finishedAt;
    },
  };
  return { state, store };
}
const clock = { now: () => new Date(NOW) };

describe("PollRecorder (AC-17)", () => {
  it.each(["BASELINE", "OK", "PARTIAL"] as const)("%s ghi lastPoll và lastSuccessAt bằng giờ Clock", async (status) => {
    const { state, store } = memoryStore();
    const report: PollReport = { status, stats, ms: 1 };
    const out = await new PollRecorder({ cycle: { run: async () => report }, store, clock }).run();
    expect(out).toBe(report);
    expect(state.last).toEqual({ finishedAt: NOW, status });
    expect(state.success).toBe(NOW);
  });

  it("FAIL ghi reason như dòng [poll], không đổi lastSuccessAt", async () => {
    const { state, store } = memoryStore();
    state.success = "2026-12-01T02:00:00.000Z";
    const causes: Array<[PollReport, string]> = [
      [{ status: "FAIL", cause: { type: "github", reason: "network" } }, "github:network"],
      [{ status: "FAIL", cause: { type: "storage", sqliteCode: 5 } }, "storage"],
      [{ status: "FAIL", cause: { type: "internal" } }, "internal"],
    ];
    for (const [report, reason] of causes) {
      await new PollRecorder({ cycle: { run: async () => report }, store, clock }).run();
      expect(state.last).toEqual({ finishedAt: NOW, status: "FAIL", reason });
    }
    expect(state.success).toBe("2026-12-01T02:00:00.000Z");
  });

  it("chu kỳ ném lỗi: ghi FAIL internal rồi ném lại đúng lỗi đó", async () => {
    const { state, store } = memoryStore();
    const boom = new Error("boom");
    await expect(new PollRecorder({ cycle: { run: async () => { throw boom; } }, store, clock }).run()).rejects.toBe(boom);
    expect(state.last).toEqual({ finishedAt: NOW, status: "FAIL", reason: "internal" });
  });

  it("ghi setting ném lỗi thì nuốt: kết quả/lỗi chu kỳ như cũ", async () => {
    const { store } = memoryStore(true);
    const report: PollReport = { status: "OK", stats, ms: 1 };
    await expect(new PollRecorder({ cycle: { run: async () => report }, store, clock }).run()).resolves.toBe(report);
    const boom = new Error("boom");
    await expect(new PollRecorder({ cycle: { run: async () => { throw boom; } }, store, clock }).run()).rejects.toBe(boom);
  });
});
