import { describe, expect, it } from "vitest";
import { PollRecorder } from "./poll-recorder.ts";
import type { PollRecordStore } from "./poll-record-store.port.ts";
import type { PollReport, PollRoundReport } from "./poll-report.ts";
import type { PollRecord, ProjectPollRecord } from "../domain/poll-record.ts";

const NOW = "2026-12-01T03:00:00.000Z";
const stats = { issues: 0, closed: 0, skipped: { pullRequest: 0, draftIssue: 0, inaccessible: 0 }, pages: 1, subIssuePages: 0, details: 0, missing: 0, newIssues: 0, newComments: 0, edited: 0, closedChanged: 0, failed: 0 };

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
const failure = (reason: "network" | "timeout" = "network"): PollReport => ({ status: "FAIL", cause: { type: "github", reason } });
const okReport: PollReport = { status: "OK", stats, ms: 1 };

/** Vòng giả với các project seq 1..n; `finishedAt` khác nhau để kiểm bản ghi theo project. */
function roundOf(...reports: PollReport[]): PollRoundReport {
  const projects = reports.map((report, i) => ({ seq: i + 1, projectId: `p${i + 1}`, finishedAt: `2026-12-01T02:5${i}:00.000Z`, report }));
  const head = reports.reduce((a, b) => (rank(b) > rank(a) ? b : a));
  return { ...head, projects };
}
const rank = (r: PollReport) => ({ SKIP: -1, OK: 0, BASELINE: 1, PARTIAL: 2, FAIL: 3 })[r.status];

function setup(opts: { failWrites?: boolean; failProjectWrite?: string } = {}) {
  const mem = memoryStore(opts.failWrites);
  const projectRecords = new Map<string, ProjectPollRecord>();
  const recorder = (run: () => Promise<PollRoundReport>) =>
    new PollRecorder({
      round: { run },
      store: mem.store,
      projectRecords: {
        recordProjectPoll: (id, r) => {
          if (id === opts.failProjectWrite) throw new Error("db hỏng");
          projectRecords.set(id, r);
        },
      },
      clock,
    });
  return { ...mem, projectRecords, recorder };
}

describe("PollRecorder (009 AC-17, một project)", () => {
  it.each(["BASELINE", "OK", "PARTIAL"] as const)("%s ghi lastPoll và lastSuccessAt bằng giờ Clock", async (status) => {
    const { state, recorder } = setup();
    const report = roundOf({ status, stats, ms: 1 });
    const out = await recorder(async () => report).run();
    expect(out).toBe(report);
    expect(state.last).toEqual({ finishedAt: NOW, status });
    expect(state.success).toBe(NOW);
  });

  it("FAIL ghi reason như dòng [poll], không đổi lastSuccessAt", async () => {
    const { state, recorder } = setup();
    state.success = "2026-12-01T02:00:00.000Z";
    const causes: Array<[PollReport, string]> = [
      [{ status: "FAIL", cause: { type: "github", reason: "network" } }, "github:network"],
      [{ status: "FAIL", cause: { type: "storage", sqliteCode: 5 } }, "storage"],
      [{ status: "FAIL", cause: { type: "internal" } }, "internal"],
    ];
    for (const [report, reason] of causes) {
      await recorder(async () => roundOf(report)).run();
      expect(state.last).toEqual({ finishedAt: NOW, status: "FAIL", reason });
    }
    expect(state.success).toBe("2026-12-01T02:00:00.000Z");
  });

  it("vòng ném lỗi: ghi FAIL internal rồi ném lại đúng lỗi đó", async () => {
    const { state, recorder } = setup();
    const boom = new Error("boom");
    await expect(recorder(async () => { throw boom; }).run()).rejects.toBe(boom);
    expect(state.last).toEqual({ finishedAt: NOW, status: "FAIL", reason: "internal" });
  });

  it("ghi setting ném lỗi thì nuốt: kết quả/lỗi vòng như cũ", async () => {
    const { recorder } = setup({ failWrites: true });
    const report = roundOf(okReport);
    await expect(recorder(async () => report).run()).resolves.toBe(report);
    const boom = new Error("boom");
    await expect(recorder(async () => { throw boom; }).run()).rejects.toBe(boom);
  });
});

describe("PollRecorder (013a AC-8, nhiều project)", () => {
  it("1 OK, 2 FAIL network, 3 BASELINE → gộp FAIL github:network; mỗi project một bản ghi với giờ riêng", async () => {
    const { state, projectRecords, recorder } = setup();
    state.success = "2026-12-01T01:00:00.000Z";
    await recorder(async () => roundOf(okReport, failure(), { status: "BASELINE", stats, ms: 1 })).run();
    expect(state.last).toEqual({ finishedAt: NOW, status: "FAIL", reason: "github:network" });
    expect(state.success).toBe("2026-12-01T01:00:00.000Z");
    expect(projectRecords.get("p1")).toEqual({ finishedAt: "2026-12-01T02:50:00.000Z", status: "OK" });
    expect(projectRecords.get("p2")).toEqual({ finishedAt: "2026-12-01T02:51:00.000Z", status: "FAIL", reason: "github:network" });
    expect(projectRecords.get("p3")).toEqual({ finishedAt: "2026-12-01T02:52:00.000Z", status: "BASELINE" });
  });

  it("{OK, PARTIAL} → PARTIAL; {OK, BASELINE} → BASELINE; mọi OK → OK; đều tiến lastSuccessAt", async () => {
    for (const [reports, status] of [
      [[okReport, { status: "PARTIAL", stats, ms: 1 }], "PARTIAL"],
      [[okReport, { status: "BASELINE", stats, ms: 1 }], "BASELINE"],
      [[okReport, okReport], "OK"],
    ] as Array<[PollReport[], string]>) {
      const { state, recorder } = setup();
      await recorder(async () => roundOf(...reports)).run();
      expect(state.last?.status).toBe(status);
      expect(state.success).toBe(NOW);
    }
  });

  it("reason của project FAIL có seq nhỏ nhất", async () => {
    const { state, recorder } = setup();
    await recorder(async () => roundOf(okReport, failure("timeout"), failure("network"))).run();
    expect(state.last).toEqual({ finishedAt: NOW, status: "FAIL", reason: "github:timeout" });
  });

  it("ghi bản ghi theo project lỗi: vòng vẫn xong, project khác vẫn được ghi, bản ghi gộp vẫn ghi", async () => {
    const { state, projectRecords, recorder } = setup({ failProjectWrite: "p1" });
    const report = roundOf(okReport, okReport);
    await expect(recorder(async () => report).run()).resolves.toBe(report);
    expect(projectRecords.has("p1")).toBe(false);
    expect(projectRecords.get("p2")?.status).toBe("OK");
    expect(state.last?.status).toBe("OK");
  });

  it("vòng không có project: không ghi gì", async () => {
    const { state, recorder } = setup();
    await recorder(async () => ({ ...okReport, projects: [] })).run();
    expect(state.last).toBeNull();
  });
});

describe("PollRecorder (120a AC-12, chu kỳ bỏ qua)", () => {
  const skip: PollReport = { status: "SKIP", reason: "removed", ms: 0 };

  it("project SKIP không có bản ghi theo project, không vào bản ghi gộp", async () => {
    const { state, projectRecords, recorder } = setup();
    await recorder(async () => roundOf(okReport, skip)).run();
    expect(projectRecords.has("p2")).toBe(false);
    expect(projectRecords.get("p1")?.status).toBe("OK");
    expect(state.last).toEqual({ finishedAt: NOW, status: "OK" });
    expect(state.success).toBe(NOW);
  });

  it("vòng chỉ có project SKIP: không ghi gì", async () => {
    const { state, projectRecords, recorder } = setup();
    await recorder(async () => roundOf(skip)).run();
    expect(projectRecords.size).toBe(0);
    expect(state.last).toBeNull();
    expect(state.success).toBeNull();
  });
});
