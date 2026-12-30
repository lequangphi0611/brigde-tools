import { describe, expect, it, vi } from "vitest";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { AesGcmSecretCipher } from "../../../../../shared/infrastructure/secrets/aes-gcm-secret-cipher.ts";
import { InMemoryMasterKeyStore } from "../../../../../shared/infrastructure/secrets/in-memory-master-key-store.ts";
import { FakeJiraGateway } from "../../../test-harness/fake-jira-gateway.ts";
import type { VnDate } from "../domain/vn-date.ts";
import type { DraftEntryWrite, DraftRuleSet } from "../domain/worklog-draft.ts";
import { SqliteDraftRepository } from "../infrastructure/sqlite-draft-repository.ts";
import { SqliteEditExampleRepository } from "../infrastructure/sqlite-edit-example-repository.ts";
import { SqliteLoggedWorklogRepository } from "../infrastructure/sqlite-logged-worklog-repository.ts";
import { jiraConnectionFixture } from "../infrastructure/testing/jira-connection-fixture.ts";
import { SaveJiraToken } from "./jira-connection.ts";
import { JiraCredentials } from "./jira-credentials.ts";
import { JIRA_FLAVOR_SETTING_KEY } from "./jira-setup.ts";

/** Dữ liệu chung của test 096 (như e2e): mai, Jira `https://jira.e2e.test`, đồng hồ 10:00 thứ Sáu 11/12/2026 giờ VN. */
const LB = {
  URL: "https://jira.e2e.test",
  T_MAI: "e2e-pat-mai-0123456789abcdefWXYZ",
  J_MAI: { key: "mai.k", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" },
  MAI: 7,
  AN: 8,
  NOW: "2026-12-11T03:00:00Z",
  TODAY: "2026-12-11" as VnDate,
  YESTERDAY: "2026-12-10" as VnDate,
} as const;

/** Bộ rule của mai như 095: Sao Mai kiểu B, SM-1, họp → SM-2. */
const LB_RULES: DraftRuleSet = {
  ruleSetId: 3,
  version: 2,
  instruction: "",
  rows: [
    {
      project: "Sao Mai",
      kind: "B",
      defaultLogTicket: "SM-1",
      workTypeTickets: [{ workType: "họp", ticket: "SM-2" }],
      signals: { jiraPrefixes: ["SM"], repos: [], keywords: [] },
    },
  ],
};

/**
 * Đồ dựng cho test application của 096 (chỉ test dùng): SQLite `:memory:` thật, `FakeJiraGateway`, kết nối Jira thật qua `SaveJiraToken`,
 * kho nháp + kho đã log thật. Jira của mai: SM-1 "Sao Mai dev", SM-2 "Sao Mai họp" (chưa có worklog).
 */
function logBatchFixture() {
  const masterKeys = new InMemoryMasterKeyStore();
  const f = jiraConnectionFixture({ masterKeys, cipher: new AesGcmSecretCipher(masterKeys) });
  f.setJiraUrl(LB.URL);
  f.clock.set(LB.NOW);
  const fake = new FakeJiraGateway();
  fake.setMyself(LB.T_MAI, { user: LB.J_MAI });
  fake.setWorklogs(LB.T_MAI, { issues: [{ key: "SM-1", summary: "Sao Mai dev", worklogs: [] }, { key: "SM-2", summary: "Sao Mai họp", worklogs: [] }] });
  const credentials = new JiraCredentials(f.deps);
  const drafts = new SqliteDraftRepository(f.db);
  const logged = new SqliteLoggedWorklogRepository(f.db);
  const examples = new SqliteEditExampleRepository(f.db);
  const unitOfWork = new SqliteUnitOfWork(f.db);
  const holder = { rules: LB_RULES as DraftRuleSet | null };
  const rules = { current: () => holder.rules };
  const connect = async () => {
    const r = await new SaveJiraToken({ ...f.deps, gateway: fake }).save(LB.MAI, LB.T_MAI);
    if (!r.ok) throw new Error(`không kết nối được: ${JSON.stringify(r)}`);
    f.lines.length = 0;
  };
  let position = 0;
  /** Ghi nháp một ngày (thay cả ngày); trả id theo thứ tự. */
  const seed = (date: VnDate, rows: Partial<DraftEntryWrite>[], version = 1, owner: number = LB.MAI): number[] =>
    drafts.writeDays(
      owner,
      [{ date, version, entries: rows.map((r) => ({ id: null, date, position: position++, logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "Sửa form sao-mai/web#12", ticketSource: "rules", aiOrigin: null, dateGuessed: false, held: false, uncertain: false, ...r })) }],
      "2026-12-10T03:00:00.000Z",
    )[0] ?? [];
  /** (099) Phiên bản của bộ rule đọc qua `RuleSetVersionReader.of`: mặc định mọi phiên bản của bộ 3 có bảng như LB_RULES. */
  const versionHolder = { of: (_u: number, id: number, version: number): DraftRuleSet | null => (id === LB_RULES.ruleSetId ? { ...LB_RULES, version } : null) };
  const versionReads: string[] = [];
  const ruleVersions = {
    of: (u: number, id: number, version: number) => {
      versionReads.push(`${u}:${id}:${version}`);
      return versionHolder.of(u, id, version);
    },
  };
  return { ...f, fake, credentials, drafts, logged, examples, ruleVersions, versionReads, setVersionOf: (fn: typeof versionHolder.of) => (versionHolder.of = fn), unitOfWork, rules, setRules: (r: DraftRuleSet | null) => (holder.rules = r), connect, seed };
}
import type { JiraGateway } from "../../../shared/ports/jira-gateway.port.ts";
import type { AiOrigin } from "../domain/worklog-draft.ts";
import { LogBatchGate } from "./log-batch-gate.ts";
import { PreviewLogBatch } from "./preview-log-batch.ts";
import { GetDraftDay, SaveDraftDay } from "./save-draft-day.ts";
import { DraftBatchWriter, LOG_BATCH_CALL_TIMEOUT_MS, LOG_BATCH_DEADLINE_MS, type DraftBatchWriterDeps } from "./draft-batch-writer.ts";
import { LogDraftBatch, type LogDraftBatchDeps } from "./log-draft-batch.ts";

/** Log tay gồm use case và lõi ghi: test truyền chung một bộ phụ thuộc. */
type Deps = Omit<LogDraftBatchDeps, "writer"> & DraftBatchWriterDeps;

const origin = (logTicket: string | null, at: string): AiOrigin => ({
  userText: "sáng sửa form",
  aiEntry: { date: LB.TODAY, logTicket, workRef: null, durationMinutes: 90, description: "Sửa form" },
  ruleSetId: 3,
  ruleVersion: 2,
  model: "m",
  at,
});

function setup(over: Partial<Deps> = {}) {
  const s = logBatchFixture();
  const gate = new LogBatchGate();
  const invalidated: number[] = [];
  let clockMs = 0;
  const deps: Deps = {
    credentials: s.credentials,
    gateway: s.fake,
    drafts: s.drafts,
    logged: s.logged,
    rules: s.rules,
    examples: s.examples,
    ruleVersions: s.ruleVersions,
    gate,
    shortDays: { invalidate: (u) => invalidated.push(u) },
    unitOfWork: s.unitOfWork,
    clock: s.clock,
    log: (l) => s.lines.push(l),
    elapsedMs: () => clockMs,
    ...over,
  };
  const useCase = new LogDraftBatch({ ...deps, writer: new DraftBatchWriter(deps) });
  const stats = () => s.fake.stats();
  return { ...s, gate, invalidated, useCase, stats, advance: (ms: number) => (clockMs += ms), batchLine: () => s.lines.filter((l) => l.startsWith("[worklog] LOG_BATCH")) };
}

describe("096 LogDraftBatch: kiểm trước khi ghi (D-9, AC-12)", () => {
  it("thân sai → invalid_input / invalid_date / too_many_lines; không vào cổng, không gọi Jira", async () => {
    const s = setup();
    await s.connect();
    const ok = { days: [{ date: "2026-12-11", version: 1 }], entryIds: [1] };
    const cases: Array<[unknown, unknown]> = [
      [{ ...ok, days: [] }, { ok: false, error: "invalid_input" }],
      [{ ...ok, entryIds: [] }, { ok: false, error: "invalid_input" }],
      [{ ...ok, entryIds: [1, 1] }, { ok: false, error: "invalid_input" }],
      [{ ...ok, entryIds: [0] }, { ok: false, error: "invalid_input" }],
      [{ ...ok, entryIds: [1.5] }, { ok: false, error: "invalid_input" }],
      [{ ...ok, days: [{ date: "2026-12-11", version: -1 }] }, { ok: false, error: "invalid_input" }],
      [{ ...ok, days: [{ date: "2026-12-12", version: 0 }] }, { ok: false, error: "invalid_date" }],
      [{ ...ok, days: [{ date: "2026-12-11", version: 1 }, { date: "2026-12-11", version: 1 }] }, { ok: false, error: "invalid_date" }],
      [{ ...ok, entryIds: Array.from({ length: 31 }, (_, i) => i + 1) }, { ok: false, error: "too_many_lines", max: 30 }],
    ];
    for (const [command, want] of cases) expect(await s.useCase.log(LB.MAI, command as never)).toEqual(want);
    expect(s.gate.isRunning(LB.MAI)).toBe(false);
    expect(s.stats()).toMatchObject({ myselfCalls: 1, worklogWrites: 0 });
  });

  it("cổng: lô thứ hai của cùng người → batch_in_progress; người khác không bị chặn; cổng nhả cả khi ngoại lệ", async () => {
    const s = setup();
    await s.connect();
    const [id] = s.seed(LB.TODAY, [{}]);
    s.gate.tryEnter(LB.MAI);
    expect(await s.useCase.log(LB.MAI, { days: [{ date: "2026-12-11", version: 1 }], entryIds: [id ?? 0] })).toEqual({ ok: false, error: "batch_in_progress" });
    expect(await s.useCase.log(LB.AN, { days: [{ date: "2026-12-11", version: 0 }], entryIds: [1] })).toEqual({ ok: false, error: "not_connected" });
    expect(s.gate.isRunning(LB.AN)).toBe(false);
    s.gate.leave(LB.MAI);
    const boom = setup({ drafts: { versionsOf: () => { throw new Error("db"); }, entriesOfDates: () => [], deleteEntry: () => false, setUncertain: () => {}, setVersion: () => {} } });
    await boom.connect();
    await expect(boom.useCase.log(LB.MAI, { days: [{ date: "2026-12-11", version: 0 }], entryIds: [1] })).rejects.toThrow("db");
    expect(boom.gate.isRunning(LB.MAI)).toBe(false);
  });

  it("phiên bản lệch → draft_changed { dates } (trước kiểm entryId); entryId lạ / của người khác / ngày khác → invalid_input; dòng bị chặn → lines_blocked; không gọi Jira", async () => {
    const s = setup();
    await s.connect();
    const [a, b] = s.seed(LB.TODAY, [{}, { durationMinutes: null }]);
    const [y] = s.seed(LB.YESTERDAY, [{}], 2);
    const [other] = s.seed(LB.TODAY, [{}], 1, LB.AN);
    const day = (version = 1) => [{ date: "2026-12-11", version }];
    expect(await s.useCase.log(LB.MAI, { days: [{ date: "2026-12-10", version: 1 }, ...day(1)], entryIds: [999] })).toEqual({ ok: false, error: "draft_changed", dates: ["2026-12-10"] });
    expect(await s.useCase.log(LB.MAI, { days: day(), entryIds: [999] })).toEqual({ ok: false, error: "invalid_input" });
    expect(await s.useCase.log(LB.MAI, { days: day(), entryIds: [other ?? 0] })).toEqual({ ok: false, error: "invalid_input" });
    expect(await s.useCase.log(LB.MAI, { days: day(), entryIds: [y ?? 0] })).toEqual({ ok: false, error: "invalid_input" });
    expect(await s.useCase.log(LB.MAI, { days: day(), entryIds: [a ?? 0, b ?? 0] })).toEqual({ ok: false, error: "lines_blocked", entryIds: [b] });
    expect(s.stats()).toMatchObject({ myselfCalls: 1, worklogWrites: 0, issueReads: 0 });
    expect(s.drafts.entriesOfDates(LB.MAI, [LB.TODAY])).toHaveLength(2);
    expect(s.batchLine()).toEqual([]);
  });

  it("192 AC-30: ghi đúng giờ hộp xác nhận đã hiện; thiếu, thừa, trùng dòng hay giờ ngoài khoảng → invalid_input, không ghi", async () => {
    const s = setup();
    await s.connect();
    const [a, b] = s.seed(LB.TODAY, [{ durationMinutes: 60 }, { durationMinutes: 30 }]) as [number, number];
    const cmd = (starts: { entryId: number; startTime: string }[]) => ({ days: [{ date: "2026-12-11", version: 1 }], entryIds: [a, b], starts });
    for (const starts of [
      [],
      [{ entryId: a, startTime: "10:30" }],
      [{ entryId: a, startTime: "10:30" }, { entryId: a, startTime: "11:30" }],
      [{ entryId: a, startTime: "10:30" }, { entryId: 999, startTime: "11:30" }],
      [{ entryId: a, startTime: "10:30" }, { entryId: b, startTime: "23:30" }],
    ]) expect(await s.useCase.log(LB.MAI, cmd(starts)), JSON.stringify(starts)).toEqual({ ok: false, error: "invalid_input" });
    expect(s.stats().worklogWrites).toBe(0);
    expect(await s.useCase.log(LB.MAI, cmd([{ entryId: b, startTime: "14:15" }, { entryId: a, startTime: "10:30" }]))).toMatchObject({ ok: true, result: { stopped: null } });
    expect(s.fake.writes().map((w) => (w.body as { started: string }).started)).toEqual(["2026-12-11T10:30:00.000+0700", "2026-12-11T14:15:00.000+0700"]);
  });

  it("whoAmI đúng một lần trước lần ghi đầu: khác key → reportIdentity changed + needs_reentry identity_changed; 401 → needs_reentry; lỗi khác → identity_check_failed; không ghi", async () => {
    const changed = setup();
    await changed.connect();
    const [id] = changed.seed(LB.TODAY, [{}]);
    const cmd = { days: [{ date: "2026-12-11", version: 1 }], entryIds: [id ?? 0] };
    changed.fake.setMyself(LB.T_MAI, { user: { key: "khac.k", name: "khac" } });
    expect(await changed.useCase.log(LB.MAI, cmd)).toEqual({ ok: false, error: "needs_reentry", reason: "identity_changed" });
    expect(changed.stats()).toMatchObject({ myselfCalls: 2, worklogWrites: 0 });
    expect(changed.credentials.forUser(LB.MAI)).toEqual({ ok: false, reason: "needs_reentry" });

    const unauth = setup();
    await unauth.connect();
    unauth.seed(LB.TODAY, [{}]);
    unauth.fake.setMyself(LB.T_MAI, { status: 401 });
    expect(await unauth.useCase.log(LB.MAI, cmd)).toEqual({ ok: false, error: "needs_reentry" });
    expect(unauth.credentials.forUser(LB.MAI)).toEqual({ ok: false, reason: "needs_reentry" });

    const down = setup();
    await down.connect();
    down.seed(LB.TODAY, [{}]);
    down.fake.setMyself(LB.T_MAI, { unreachable: "refused" });
    expect(await down.useCase.log(LB.MAI, cmd)).toEqual({ ok: false, error: "identity_check_failed", check: { kind: "unreachable", reason: "refused" } });
    expect(down.credentials.forUser(LB.MAI)).toMatchObject({ ok: true });
    expect(down.stats().worklogWrites).toBe(0);
    expect(down.gate.isRunning(LB.MAI)).toBe(false);

    const forbidden = setup();
    await forbidden.connect();
    forbidden.seed(LB.TODAY, [{}]);
    forbidden.fake.setMyself(LB.T_MAI, { status: 403 });
    expect(await forbidden.useCase.log(LB.MAI, cmd)).toEqual({ ok: false, error: "identity_check_failed", check: { kind: "forbidden" } });
    expect(forbidden.stats().worklogWrites).toBe(0);
  });
});

describe("096 LogDraftBatch: ghi (D-9, D-10, D-11, AC-12)", () => {
  it("AC-1: ghi tuần tự 09:00 cộng dồn; mỗi dòng xoá khỏi nháp + bản ghi đã log; phiên bản tăng một lần mỗi ngày; một dòng LOG_BATCH; invalidate", async () => {
    const s = setup();
    await s.connect();
    const at = "2026-12-11T02:30:00.000Z";
    const [a, b] = s.seed(LB.TODAY, [
      { logTicket: "SM-1", durationMinutes: 90, description: "Sửa form sao-mai/web#12", workRef: "sao-mai/web#12", aiOrigin: origin("SM-1", at) },
      { logTicket: "SM-2", durationMinutes: 60, description: "Họp khách", aiOrigin: origin("SM-1", "2026-12-11T02:50:00.000Z") },
    ]);
    const r = await s.useCase.log(LB.MAI, { days: [{ date: "2026-12-11", version: 1 }], entryIds: [b ?? 0, a ?? 0] });
    expect(r).toEqual({
      ok: true,
      result: {
        results: [
          { entryId: a, date: "2026-12-11", logTicket: "SM-1", status: "logged", worklogId: "700001", issueUrl: "https://jira.e2e.test/browse/SM-1" },
          { entryId: b, date: "2026-12-11", logTicket: "SM-2", status: "logged", worklogId: "700002", issueUrl: "https://jira.e2e.test/browse/SM-2" },
        ],
        stopped: null,
        days: [{ date: "2026-12-11", version: 2 }],
      },
    });
    expect(s.fake.writes()).toEqual([
      { issueKey: "SM-1", body: { comment: "Sửa form sao-mai/web#12", started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 5400 }, query: "", asKey: "mai.k" },
      { issueKey: "SM-2", body: { comment: "Họp khách", started: "2026-12-11T10:30:00.000+0700", timeSpentSeconds: 3600 }, query: "", asKey: "mai.k" },
    ]);
    expect(s.stats()).toMatchObject({ myselfCalls: 2, worklogWrites: 2, issueReads: 0 });
    expect(s.drafts.entriesOfDates(LB.MAI, [LB.TODAY])).toEqual([]);
    expect(s.drafts.versionsOf(LB.MAI, [LB.TODAY]).get(LB.TODAY)).toBe(2);
    const records = s.logged.loggedEntriesOf(LB.MAI);
    expect(records).toHaveLength(2);
    expect(records[0]).toEqual({
      ownerUserId: 7,
      batchId: 1,
      draftEntryId: a,
      date: "2026-12-11",
      issueKey: "SM-1",
      jiraWorklogId: "700001",
      started: "2026-12-11T09:00:00.000+0700",
      timeSpentSeconds: 5400,
      comment: "Sửa form sao-mai/web#12",
      workRef: "sao-mai/web#12",
      ticketSource: "rules",
      ruleSetId: 3,
      ruleVersion: 2,
      aiOrigin: origin("SM-1", at),
      verify: [],
      loggedAt: "2026-12-11T03:00:00.000Z",
    });
    expect(s.logged.batchesOf(LB.MAI)).toEqual([
      { id: 1, ownerUserId: 7, startedAt: "2026-12-11T03:00:00.000Z", trigger: "manual", counts: { finishedAt: "2026-12-11T03:00:00.000Z", lines: 2, logged: 2, failed: 0, uncertain: 0, notAttempted: 0, stopped: null, verifyWarnings: 0, aiLines: 2, keptTicket: 1, g2Seconds: 1800 } },
    ]);
    expect(s.lines).toEqual([
      "[jira] WORKLOG_WRITE by=7 result=created ms=0",
      "[jira] WORKLOG_WRITE by=7 result=created ms=0",
      "[worklog] LOG_BATCH user=7 lines=2 logged=2 failed=0 uncertain=0 skipped=0 stopped=- verify=0 aiLines=2 keptTicket=1 g2s=1800 examples=2 ms=0 by=manual",
    ]);
    expect(s.invalidated).toEqual([7]);
    expect(s.gate.isRunning(LB.MAI)).toBe(false);
    // Gửi lại đúng thân vừa thành công: phiên bản đã tăng → draft_changed.
    expect(await s.useCase.log(LB.MAI, { days: [{ date: "2026-12-11", version: 1 }], entryIds: [a ?? 0, b ?? 0] })).toEqual({ ok: false, error: "draft_changed", dates: ["2026-12-11"] });
  });

  it("hai ngày: ngày tăng dần, mỗi ngày bắt đầu 09:00; phiên bản mỗi ngày tăng một lần; ngày không có dòng đã log giữ phiên bản", async () => {
    const s = setup();
    await s.connect();
    const [t1] = s.seed(LB.TODAY, [{ durationMinutes: 30 }]);
    const [y1, y2] = s.seed(LB.YESTERDAY, [{ durationMinutes: 120 }, { durationMinutes: 30 }], 3);
    s.seed("2026-12-09" as VnDate, [{}], 5);
    const r = await s.useCase.log(LB.MAI, { days: [{ date: "2026-12-11", version: 1 }, { date: "2026-12-10", version: 3 }, { date: "2026-12-09", version: 5 }], entryIds: [t1 ?? 0, y2 ?? 0, y1 ?? 0] });
    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(r.result.results.map((x) => [x.entryId, x.status])).toEqual([[y1, "logged"], [y2, "logged"], [t1, "logged"]]);
    expect(r.result.days).toEqual([{ date: "2026-12-09", version: 5 }, { date: "2026-12-10", version: 4 }, { date: "2026-12-11", version: 2 }]);
    expect(s.fake.writes().map((w) => (w.body as { started: string }).started)).toEqual(["2026-12-10T09:00:00.000+0700", "2026-12-10T11:00:00.000+0700", "2026-12-11T09:00:00.000+0700"]);
  });

  it("rejected/forbidden/not_found/4xx → failed, đi tiếp; dòng lỗi ở lại nháp; thông điệp Jira chỉ tới response, không vào log", async () => {
    const s = setup();
    await s.connect();
    s.fake.addIssues(LB.T_MAI, [{ key: "SM-3" }, { key: "SM-4" }]);
    const ids = s.seed(LB.TODAY, [{}, { logTicket: "SM-404", ticketSource: "user" }, { logTicket: "SM-3", ticketSource: "user" }, { logTicket: "SM-4", ticketSource: "user" }, { logTicket: "SM-2", description: "Họp" }]);
    s.fake.setWrites(LB.T_MAI, { steps: [{ status: 400, errorMessages: ["Ticket đang ở kỳ đã khoá"] }, { status: 403 }, { status: 409 }] });
    const r = await s.useCase.log(LB.MAI, { days: [{ date: "2026-12-11", version: 1 }], entryIds: ids });
    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(r.result.results.map((x) => [x.status, x.error])).toEqual([
      ["failed", { kind: "rejected", status: 400, messages: ["Ticket đang ở kỳ đã khoá"] }],
      ["failed", { kind: "not_found" }],
      ["failed", { kind: "forbidden" }],
      ["failed", { kind: "http", status: 409 }],
      ["logged", undefined],
    ]);
    expect(r.result.stopped).toBeNull();
    expect(r.result.days).toEqual([{ date: "2026-12-11", version: 2 }]);
    expect(s.drafts.entriesOfDates(LB.MAI, [LB.TODAY]).map((e) => e.id)).toEqual(ids.slice(0, 4));
    expect(s.lines.join("\n")).not.toMatch(/khoá|SM-|2026-12|700001|Sửa form|e2e-pat/);
    expect(s.batchLine()).toEqual(["[worklog] LOG_BATCH user=7 lines=5 logged=1 failed=4 uncertain=0 skipped=0 stopped=- verify=0 aiLines=0 keptTicket=0 g2s=- examples=0 ms=0 by=manual"]);
  });

  it.each([
    [{ status: 401 }, "failed", "unauthorized", { kind: "unauthorized" }],
    [{ unreachable: "dns" as const }, "failed", "unreachable", { kind: "unreachable", reason: "dns" }],
    [{ unreachable: "refused" as const }, "failed", "unreachable", { kind: "unreachable", reason: "refused" }],
    [{ unreachable: "tls" as const }, "failed", "unreachable", { kind: "unreachable", reason: "tls" }],
    [{ unreachable: "timeout" as const }, "uncertain", "uncertain", { kind: "unreachable", reason: "timeout" }],
    [{ unreachable: "network" as const }, "uncertain", "uncertain", { kind: "unreachable", reason: "network" }],
    [{ notJira: true as const }, "uncertain", "uncertain", { kind: "not_jira" }],
    [{ redirect: 302 }, "uncertain", "uncertain", { kind: "redirect", status: 302 }],
    [{ status: 502 }, "uncertain", "uncertain", { kind: "http", status: 502 }],
  ])("%j → %s, dừng %s; dòng sau not_attempted", async (step, status, stopped, error) => {
    const s = setup();
    await s.connect();
    const ids = s.seed(LB.TODAY, [{}, {}, { logTicket: "SM-2", description: "Họp" }]);
    s.fake.setWrites(LB.T_MAI, { steps: [{ ok: true }, step] });
    const r = await s.useCase.log(LB.MAI, { days: [{ date: "2026-12-11", version: 1 }], entryIds: ids });
    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(r.result.results.map((x) => x.status)).toEqual(["logged", status, "not_attempted"]);
    expect(r.result.results[1]?.error).toEqual(error);
    expect(r.result.stopped).toBe(stopped);
    expect(s.stats().worklogWrites).toBe(2);
    expect(s.drafts.entriesOfDates(LB.MAI, [LB.TODAY]).map((e) => e.id)).toEqual(ids.slice(1));
    expect(s.credentials.forUser(LB.MAI).ok).toBe(stopped !== "unauthorized");
    expect(s.invalidated).toEqual([7]);
    expect(s.batchLine()[0]).toContain(`stopped=${stopped}`);
  });

  it("hạn tổng 120 giây → dòng chưa ghi not_attempted, stopped deadline", async () => {
    const holder: { s?: ReturnType<typeof setup> } = {};
    const gateway: Pick<JiraGateway, "whoAmI" | "addWorklog"> = {
      whoAmI: (b, t, o) => holder.s!.fake.whoAmI(b, t, o),
      addWorklog: async (b, t, k, r, o) => {
        holder.s!.advance(LOG_BATCH_DEADLINE_MS);
        return holder.s!.fake.addWorklog(b, t, k, r, o);
      },
    };
    const s = setup({ gateway });
    holder.s = s;
    await s.connect();
    const ids = s.seed(LB.TODAY, [{}, {}]);
    const r = await s.useCase.log(LB.MAI, { days: [{ date: "2026-12-11", version: 1 }], entryIds: ids });
    expect(r).toMatchObject({ ok: true, result: { stopped: "deadline", results: [{ status: "logged" }, { status: "not_attempted" }] } });
    expect(s.stats().worklogWrites).toBe(1);
  });

  it("còn ít hơn một timeout (10 giây) của hạn lô → không gửi lần ghi với timeout rút ngắn; dòng này và sau not_attempted, stopped deadline", async () => {
    const holder: { s?: ReturnType<typeof setup> } = {};
    const timeouts: number[] = [];
    const gateway: Pick<JiraGateway, "whoAmI" | "addWorklog"> = {
      whoAmI: (b, t, o) => holder.s!.fake.whoAmI(b, t, o),
      addWorklog: async (b, t, k, r, o) => {
        timeouts.push(o.timeoutMs);
        holder.s!.advance(LOG_BATCH_DEADLINE_MS - LOG_BATCH_CALL_TIMEOUT_MS + 1); // còn 9,999 giây
        return holder.s!.fake.addWorklog(b, t, k, r, o);
      },
    };
    const s = setup({ gateway });
    holder.s = s;
    await s.connect();
    const ids = s.seed(LB.TODAY, [{}, {}, {}]);
    const r = await s.useCase.log(LB.MAI, { days: [{ date: "2026-12-11", version: 1 }], entryIds: ids });
    expect(r).toMatchObject({ ok: true, result: { stopped: "deadline", results: [{ status: "logged" }, { status: "not_attempted" }, { status: "not_attempted" }], days: [{ date: "2026-12-11", version: 2 }] } });
    expect(timeouts).toEqual([LOG_BATCH_CALL_TIMEOUT_MS]);
    expect(s.stats().worklogWrites).toBe(1);
    expect(s.drafts.entriesOfDates(LB.MAI, [LB.TODAY]).map((e) => e.id)).toEqual(ids.slice(1));
    expect(s.batchLine()[0]).toContain("stopped=deadline");
  });

  it("221 AC-3 dòng Jira từ chối là lỗi thao tác; Jira đã ghi mà app không lưu được là lỗi hệ thống; không báo thông điệp của Jira", async () => {
    const reported: unknown[] = [];
    const s = setup({ errors: { report: (e) => void reported.push(e) } });
    await s.connect();
    const ids = s.seed(LB.TODAY, [{}, {}, {}]);
    s.fake.setWrites(LB.T_MAI, { steps: [{ status: 400, errorMessages: ["Ticket đang ở kỳ đã khoá"] }, { status: 409 }] });
    vi.spyOn(s.logged, "recordLogged").mockImplementation(() => {
      throw new Error("disk");
    });
    await s.useCase.log(LB.MAI, { days: [{ date: "2026-12-11", version: 1 }], entryIds: ids });
    expect(reported).toEqual([
      { kind: "input", tool: "worklog-assistant", code: "worklog_refused", detail: "rejected", userId: LB.MAI },
      { kind: "system", tool: "worklog-assistant", code: "worklog_not_saved", userId: LB.MAI },
    ]);
  });

  it("ngoại lệ ở bước sau created (log ném lỗi) → uncertain + storage, dừng lô, dòng ở lại nháp; không ném 500", async () => {
    const holder: { lines?: string[] } = {};
    const s = setup({
      log: (l) => {
        if (l.startsWith("[jira] WORKLOG_WRITE")) throw new Error("log sink down");
        holder.lines?.push(l);
      },
    });
    holder.lines = s.lines;
    await s.connect();
    const ids = s.seed(LB.TODAY, [{}, {}]);
    const r = await s.useCase.log(LB.MAI, { days: [{ date: "2026-12-11", version: 1 }], entryIds: ids });
    expect(r).toEqual({
      ok: true,
      result: {
        results: [
          { entryId: ids[0], date: "2026-12-11", logTicket: "SM-1", status: "uncertain", error: { kind: "storage" } },
          { entryId: ids[1], date: "2026-12-11", logTicket: "SM-1", status: "not_attempted" },
        ],
        stopped: "storage",
        days: [{ date: "2026-12-11", version: 2 }],
      },
    });
    expect(s.stats().worklogWrites).toBe(1);
    expect(s.drafts.entriesOfDates(LB.MAI, [LB.TODAY]).map((e) => e.id)).toEqual(ids);
    expect(s.logged.loggedEntriesOf(LB.MAI)).toEqual([]);
    expect(s.gate.isRunning(LB.MAI)).toBe(false);
    expect(s.batchLine()[0]).toContain("stopped=storage");
  });

  it("deleteEntry trả false sau created → rollback (không bản ghi đã log), uncertain + storage, dừng lô", async () => {
    const s0 = logBatchFixture();
    const s = setup({
      drafts: {
        versionsOf: (o, d) => s0.drafts.versionsOf(o, d),
        entriesOfDates: (o, d) => s0.drafts.entriesOfDates(o, d),
        deleteEntry: () => false,
        setUncertain: (o, ids, on) => s0.drafts.setUncertain(o, ids, on),
        setVersion: (o, d, v, at) => s0.drafts.setVersion(o, d, v, at),
      },
      logged: { startBatch: (o, a, t) => s0.logged.startBatch(o, a, t), setSending: () => {}, recordLogged: (x) => s0.logged.recordLogged(x), finishBatch: () => {} },
      unitOfWork: s0.unitOfWork,
    });
    await s.connect();
    s0.seed(LB.TODAY, [{}, {}]);
    const ids = s0.drafts.entriesOfDates(LB.MAI, [LB.TODAY]).map((e) => e.id);
    const r = await s.useCase.log(LB.MAI, { days: [{ date: "2026-12-11", version: 1 }], entryIds: ids });
    expect(r).toMatchObject({ ok: true, result: { stopped: "storage", results: [{ status: "uncertain", error: { kind: "storage" } }, { status: "not_attempted" }], days: [{ date: "2026-12-11", version: 2 }] } });
    expect(s0.logged.loggedEntriesOf(LB.MAI)).toEqual([]);
    expect(s.invalidated).toEqual([LB.MAI]);
  });

  it("lỗi DB sau khi Jira đã tạo → uncertain + storage, dòng ở lại nháp (rollback), phiên bản đã tăng từ lúc gửi (206); vẫn invalidate vì Jira đã có worklog", async () => {
    const s0 = logBatchFixture();
    const s = setup({
      logged: {
        startBatch: (o, a, t) => s0.logged.startBatch(o, a, t),
        setSending: () => {},
        recordLogged: () => {
          throw new Error("disk full");
        },
        finishBatch: () => {},
      },
    });
    await s.connect();
    const ids = s.seed(LB.TODAY, [{}, {}]);
    const deps = { days: [{ date: "2026-12-11", version: 1 }], entryIds: ids };
    const r = await s.useCase.log(LB.MAI, deps);
    expect(r).toEqual({
      ok: true,
      result: {
        results: [
          { entryId: ids[0], date: "2026-12-11", logTicket: "SM-1", status: "uncertain", error: { kind: "storage" } },
          { entryId: ids[1], date: "2026-12-11", logTicket: "SM-1", status: "not_attempted" },
        ],
        stopped: "storage",
        days: [{ date: "2026-12-11", version: 2 }],
      },
    });
    expect(s.drafts.entriesOfDates(LB.MAI, [LB.TODAY]).map((e) => e.id)).toEqual(ids);
    expect(s.invalidated).toEqual([LB.MAI]);
  });

  it("đọc lại response: ngày VN khác → check_day, tác giả khác → check_author; lưu verify; đếm verify", async () => {
    const s = setup();
    await s.connect();
    const ids = s.seed(LB.TODAY, [{}, {}]);
    s.fake.setWrites(LB.T_MAI, { steps: [{ ok: true, startedOverride: "2026-12-10T09:00:00.000+0700", authorOverride: { key: "khac.k", name: "khac" } }] });
    const r = await s.useCase.log(LB.MAI, { days: [{ date: "2026-12-11", version: 1 }], entryIds: ids });
    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(r.result.results.map((x) => x.warnings)).toEqual([["check_day", "check_author"], undefined]);
    expect(s.logged.loggedEntriesOf(LB.MAI).map((x) => x.verify)).toEqual([["day", "author"], []]);
    expect(s.batchLine()[0]).toContain(" verify=1 ");
    expect(JSON.stringify(r)).not.toMatch(/khac|mai\.k|mai\.jira|e2e-pat/);
  });

  it("ticket từ AI ngoài bộ rule vẫn log được (chỉ cảnh báo); bộ rule null → rule_set_id null", async () => {
    const s = setup();
    await s.connect();
    s.setRules(null);
    s.fake.addIssues(LB.T_MAI, [{ key: "QQ-5" }]);
    const ids = s.seed(LB.TODAY, [{ logTicket: "QQ-5", ticketSource: "outside", description: "Việc" }]);
    const r = await s.useCase.log(LB.MAI, { days: [{ date: "2026-12-11", version: 1 }], entryIds: ids });
    expect(r).toMatchObject({ ok: true, result: { results: [{ status: "logged" }] } });
    expect(s.logged.loggedEntriesOf(LB.MAI)[0]).toMatchObject({ ruleSetId: null, ruleVersion: null, ticketSource: "outside" });
  });

  it("097 AC-6: dòng trùng worklog đã có vẫn được log; lô không đọc worklog (cảnh báo trùng chỉ thuộc bước xem)", async () => {
    const s = setup();
    await s.connect();
    s.fake.setWorklogs(LB.T_MAI, {
      issues: [
        { key: "SM-1", summary: "Sao Mai dev", worklogs: [{ id: "30001", author: { key: LB.J_MAI.key, name: LB.J_MAI.name }, started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 5400 }] },
        { key: "SM-2", summary: "Sao Mai họp", worklogs: [] },
      ],
    });
    const reads0 = s.stats().worklogReads;
    const ids = s.seed(LB.TODAY, [{ logTicket: "SM-1", durationMinutes: 90, description: "Sửa form sao-mai/web#12" }]);
    const r = await s.useCase.log(LB.MAI, { days: [{ date: "2026-12-11", version: 1 }], entryIds: ids });
    expect(r).toMatchObject({ ok: true, result: { results: [{ status: "logged" }], stopped: null } });
    expect(s.stats().worklogReads).toBe(reads0);
    expect(s.fake.writes()).toHaveLength(1);
  });
});

describe("102 LogDraftBatch trên Jira Cloud (D-6, AC-10)", () => {
  const API = "cloud-api-mai-0123456789abcdefWXYZ";
  const EMAIL = "mai@example.test";
  const ACC = "712020:e2e-mai-0001";

  it("whoAmI một lần bằng JiraCloudAuth; mỗi dòng đúng một lần ghi, asKey = accountId, thân ba khoá; đọc lại tác giả theo accountId → logged", async () => {
    const s = setup();
    s.settings.set(JIRA_FLAVOR_SETTING_KEY, "cloud");
    s.fake.setMyself(API, { cloudUser: { accountId: ACC, email: EMAIL, displayName: "Mai Nguyễn" } });
    s.fake.setWorklogs(API, { issues: [{ key: "SM-1", summary: "Sao Mai dev", worklogs: [] }, { key: "SM-2", summary: "Sao Mai họp", worklogs: [] }] });
    expect((await new SaveJiraToken({ ...s.deps, gateway: s.fake }).save(LB.MAI, { email: EMAIL, apiToken: API })).ok).toBe(true);
    s.lines.length = 0;
    const [a, b] = s.seed(LB.TODAY, [
      { logTicket: "SM-1", durationMinutes: 90, description: "Sửa form sao-mai/web#12", workRef: "sao-mai/web#12" },
      { logTicket: "SM-2", durationMinutes: 60, description: "Họp khách" },
    ]);
    const myself0 = s.stats().myselfCalls;
    const r = await s.useCase.log(LB.MAI, { days: [{ date: "2026-12-11", version: 1 }], entryIds: [a ?? 0, b ?? 0] });
    expect(r).toMatchObject({ ok: true, result: { results: [{ status: "logged" }, { status: "logged" }], stopped: null } });
    expect(s.fake.writes()).toEqual([
      { issueKey: "SM-1", body: { comment: "Sửa form sao-mai/web#12", started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 5400 }, query: "", asKey: ACC },
      { issueKey: "SM-2", body: { comment: "Họp khách", started: "2026-12-11T10:30:00.000+0700", timeSpentSeconds: 3600 }, query: "", asKey: ACC },
    ]);
    expect(s.stats().myselfCalls - myself0).toBe(1);
    const text = JSON.stringify([r, s.lines]);
    for (const secret of [EMAIL, API, ACC]) expect(text).not.toContain(secret);
  });
});

describe("099 LogDraftBatch: ghi ví dụ sửa (D-5, AC-9)", () => {
  const AT = "2026-12-11T02:30:00.000Z";
  /** Dòng AI: đề xuất đầu tiên phiên bản 1 của bộ 3 (bộ đang dùng là phiên bản 2). */
  const aiFirst = (over: Partial<AiOrigin> = {}): AiOrigin => ({ ...origin("SM-1", AT), ruleVersion: 1, ...over });
  const cmd = (ids: number[]) => ({ days: [{ date: "2026-12-11", version: 1 }], entryIds: ids });

  it("chỉ dòng AI có sửa: ví dụ ghi cùng bản ghi đã log (logged_entry_id), aiEntry = đề xuất đầu tiên; mỗi (bộ, phiên bản) đọc một lần; examples=<n>", async () => {
    const s = setup();
    await s.connect();
    const chatFirst: AiOrigin = {
      ...origin("SM-2", "2026-12-11T02:40:00.000Z"),
      userText: "họp thì log vào ticket họp",
      aiEntry: { date: LB.TODAY, logTicket: "SM-2", workRef: null, durationMinutes: 60, description: "Họp sprint" },
      firstProposal: { userText: "họp sprint 1 tiếng", aiEntry: { date: LB.TODAY, logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "Họp sprint" }, ruleSetId: 3, ruleVersion: 1 },
    };
    const ids = s.seed(LB.TODAY, [
      // sửa trên bảng (tham chiếu + description)
      { workRef: "sao-mai/web#12", durationMinutes: 90, description: "Sửa form sao-mai/web#12", aiOrigin: aiFirst() },
      // sửa bằng chat (ticket)
      { logTicket: "SM-2", durationMinutes: 60, description: "Họp sprint", aiOrigin: chatFirst },
      // AI nguyên văn
      { workRef: "sao-mai/web#12", durationMinutes: 90, description: "Sửa form sao-mai/web#12", aiOrigin: aiFirst({ aiEntry: { date: LB.TODAY, logTicket: "SM-1", workRef: "sao-mai/web#12", durationMinutes: 90, description: "Sửa form sao-mai/web#12" } }) },
      // gõ tay
      { logTicket: "SM-2", durationMinutes: 30, description: "Họp daily", aiOrigin: null },
    ]);
    const r = await s.useCase.log(LB.MAI, cmd(ids));
    expect(r).toMatchObject({ ok: true, result: { stopped: null } });
    expect(s.versionReads).toEqual(["7:3:1"]);
    const list = s.examples.listForRuleSet(LB.MAI, 3);
    expect(list.map((e) => [e.userText, e.ruleSetId, e.ruleVersion, e.aiEntry.logTicket, e.logged.logTicket, e.createdAt])).toEqual([
      ["họp sprint 1 tiếng", 3, 1, "SM-1", "SM-2", "2026-12-11T03:00:00.000Z"],
      ["sáng sửa form", 3, 1, "SM-1", "SM-1", "2026-12-11T03:00:00.000Z"],
    ]);
    expect(list[1]).toMatchObject({
      aiEntry: { logTicket: "SM-1", workRef: null, durationMinutes: 90, description: "Sửa form" },
      logged: { date: LB.TODAY, logTicket: "SM-1", workRef: "sao-mai/web#12", durationMinutes: 90, description: "Sửa form sao-mai/web#12" },
    });
    const refs = s.db.raw.prepare("SELECT logged_entry_id FROM worklog_edit_example ORDER BY id").all() as { logged_entry_id: number }[];
    const loggedIds = s.db.raw.prepare("SELECT id FROM worklog_logged_entry ORDER BY id").all() as { id: number }[];
    expect(refs.map((x) => x.logged_entry_id)).toEqual([loggedIds[0]!.id, loggedIds[1]!.id]);
    expect(s.batchLine()[0]).toContain(" examples=2 ");
  });

  it("không ví dụ khi bộ đang dùng khác bộ của đề xuất đầu tiên, bộ null, hoặc phiên bản đầu không tương thích / không đọc được", async () => {
    const s = setup();
    await s.connect();
    const ids = s.seed(LB.TODAY, [
      { workRef: "sao-mai/web#12", description: "Sửa form sao-mai/web#12", aiOrigin: aiFirst() },
      { workRef: "sao-mai/web#12", description: "Sửa form sao-mai/web#12", aiOrigin: aiFirst({ ruleSetId: 9 }) },
    ]);
    s.setVersionOf((_u, _id, version) => ({ ...LB_RULES, version, rows: [{ ...LB_RULES.rows[0]!, defaultLogTicket: "SM-9" }] }));
    expect(await s.useCase.log(LB.MAI, cmd(ids))).toMatchObject({ ok: true, result: { stopped: null } });
    expect(s.examples.countOf(LB.MAI)).toBe(0);
    expect(s.versionReads).toEqual(["7:3:1"]); // bộ 9 khác bộ đang dùng: không đọc
    expect(s.batchLine()[0]).toContain(" examples=0 ");

    const s2 = setup();
    await s2.connect();
    s2.setVersionOf(() => {
      throw new Error("đọc lỗi");
    });
    const ids2 = s2.seed(LB.TODAY, [{ workRef: "sao-mai/web#12", description: "Sửa form sao-mai/web#12", aiOrigin: aiFirst() }]);
    expect(await s2.useCase.log(LB.MAI, cmd(ids2))).toMatchObject({ ok: true, result: { results: [{ status: "logged" }] } });
    expect(s2.examples.countOf(LB.MAI)).toBe(0);

    const s3 = setup();
    await s3.connect();
    s3.setRules(null);
    const ids3 = s3.seed(LB.TODAY, [{ workRef: "sao-mai/web#12", description: "Sửa form sao-mai/web#12", aiOrigin: aiFirst() }]);
    expect(await s3.useCase.log(LB.MAI, cmd(ids3))).toMatchObject({ ok: true, result: { results: [{ status: "logged" }] } });
    expect(s3.examples.countOf(LB.MAI)).toBe(0);
    expect(s3.versionReads).toEqual([]);
  });

  it("add ném lỗi → dòng uncertain storage, không bản ghi đã log, không ví dụ, dòng nháp còn (cùng UnitOfWork)", async () => {
    const s = setup({
      examples: {
        add: () => {
          throw new Error("disk full");
        },
      },
    });
    await s.connect();
    const ids = s.seed(LB.TODAY, [{ workRef: "sao-mai/web#12", description: "Sửa form sao-mai/web#12", aiOrigin: aiFirst() }, {}]);
    const r = await s.useCase.log(LB.MAI, cmd(ids));
    expect(r).toEqual({
      ok: true,
      result: {
        results: [
          { entryId: ids[0], date: "2026-12-11", logTicket: "SM-1", status: "uncertain", error: { kind: "storage" } },
          { entryId: ids[1], date: "2026-12-11", logTicket: "SM-1", status: "not_attempted" },
        ],
        stopped: "storage",
        days: [{ date: "2026-12-11", version: 2 }],
      },
    });
    expect(s.logged.loggedEntriesOf(LB.MAI)).toEqual([]);
    expect(s.examples.countOf(LB.MAI)).toBe(0);
    expect(s.drafts.entriesOfDates(LB.MAI, [LB.TODAY]).map((e) => e.id)).toEqual(ids);
  });
});

describe("206 AC-9, ADR-0077 mục 5: ý định ghi và dấu chưa rõ, cả khi log tay", () => {
  const command = (ids: number[]) => ({ days: [{ date: LB.TODAY as string, version: 1 }], entryIds: ids });

  it("lưu ý định trước mỗi lần gửi: đúng dòng đang gửi mang dấu chưa rõ; log được thì không còn dấu nào", async () => {
    const seen: unknown[] = [];
    const holder: { s?: ReturnType<typeof setup> } = {};
    const gateway: Deps["gateway"] = {
      whoAmI: (...a) => holder.s!.fake.whoAmI(...a),
      addWorklog: (...a) => {
        const { drafts, logged } = holder.s!;
        seen.push([drafts.entriesOfDates(LB.MAI, [LB.TODAY]).map((e) => e.uncertain), logged.progressOf(1).sendingEntryId]);
        return holder.s!.fake.addWorklog(...a);
      },
    };
    const s = (holder.s = setup({ gateway }));
    await s.connect();
    const ids = s.seed(LB.TODAY, [{}, {}]);
    expect(await s.useCase.log(LB.MAI, command(ids))).toMatchObject({ ok: true, result: { stopped: null } });
    expect(seen).toEqual([[[true, false], ids[0]], [[true], ids[1]]]);
    expect(s.logged.progressOf(1)).toEqual({ loggedLines: 2, loggedMinutes: 120, checkLines: 0, sendingEntryId: null });
  });

  it("Jira chắc chắn chưa ghi thì trả lại dấu cũ của dòng; không chắc thì dấu ở lại sau khi lô xong", async () => {
    const s = setup();
    await s.connect();
    const ids = s.seed(LB.TODAY, [{ uncertain: true }, {}, {}, {}]);
    s.fake.setWrites(LB.T_MAI, { steps: [{ status: 400 }, { status: 400 }, { unreachable: "timeout" }] });
    expect(await s.useCase.log(LB.MAI, command(ids))).toMatchObject({ ok: true, result: { results: [{ status: "failed" }, { status: "failed" }, { status: "uncertain" }, { status: "not_attempted" }] } });
    expect(s.drafts.entriesOfDates(LB.MAI, [LB.TODAY]).map((e) => e.uncertain)).toEqual([true, false, true, false]);
    expect(s.logged.progressOf(1).sendingEntryId).toBe(ids[2]);
  });

  it("đã gửi thì phiên bản ngày tăng một lần, kể cả khi không dòng nào log được: hộp mở từ trước không gửi lại dòng vừa thành chưa rõ", async () => {
    const s = setup();
    await s.connect();
    const ids = s.seed(LB.TODAY, [{}, {}]);
    s.fake.setWrites(LB.T_MAI, { steps: [{ status: 400 }, { unreachable: "timeout" }] });
    expect(await s.useCase.log(LB.MAI, command(ids))).toMatchObject({ ok: true, result: { days: [{ date: LB.TODAY, version: 2 }] } });
    expect(await s.useCase.log(LB.MAI, command(ids))).toEqual({ ok: false, error: "draft_changed", dates: [LB.TODAY] });
    expect(s.stats().worklogWrites).toBe(2);
    // Hộp mở lại, người dùng thấy dấu và vẫn chọn log: được.
    expect(await s.useCase.log(LB.MAI, { days: [{ date: LB.TODAY, version: 2 }], entryIds: [ids[1]!] })).toMatchObject({ ok: true, result: { results: [{ status: "logged" }] } });
  });

  it("không lưu được ý định thì không gửi, dừng lô", async () => {
    const s0 = logBatchFixture();
    const s = setup({ drafts: { versionsOf: () => new Map([[LB.TODAY, 1]]), entriesOfDates: () => s0.drafts.entriesOfDates(LB.MAI, [LB.TODAY]), deleteEntry: () => false, setUncertain: () => { throw new Error("disk"); }, setVersion: () => {} } });
    await s.connect();
    const ids = s0.seed(LB.TODAY, [{}]);
    expect(await s.useCase.log(LB.MAI, command(ids))).toMatchObject({ ok: true, result: { stopped: "storage", results: [{ status: "not_attempted" }] } });
    expect(s.stats().worklogWrites).toBe(0);
  });
});

describe("206: đọc nháp giữa lô và ticket đã gửi của dòng chưa rõ", () => {
  const rulesPort = { current: () => LB_RULES };

  it("bản đọc giữa lô mang phiên bản trước lô: lưu theo nó sau lô là version_conflict, không unknown_entry, không dựng lại dòng đã log", async () => {
    const s = setup();
    await s.connect();
    const [a, b] = s.seed(LB.TODAY, [{ description: "a" }, { description: "b" }]) as [number, number];
    const deps = { drafts: s.drafts, rules: rulesPort, unitOfWork: s.unitOfWork, clock: s.clock, batchGate: s.gate };
    const read = () => {
      const r = new GetDraftDay(deps).read(LB.MAI, LB.TODAY);
      if (!r.ok) throw new Error("read");
      return r;
    };
    const during: ReturnType<typeof read>[] = [];
    const add = s.fake.addWorklog.bind(s.fake);
    s.fake.addWorklog = async (...args) => {
      during.push(read());
      return add(...args);
    };
    await s.useCase.log(LB.MAI, { days: [{ date: LB.TODAY, version: 1 }], entryIds: [a, b] });
    expect(during.map((d) => [d.version, d.entries.map((e) => e.id)])).toEqual([[1, [a, b]], [1, [b]]]);
    expect(read()).toMatchObject({ version: 2, entries: [] });
    const stale = during[1]!;
    const save = new SaveDraftDay(deps).save(LB.MAI, LB.TODAY, { baseVersion: stale.version, entries: stale.entries.map((e) => ({ id: e.id, logTicket: e.logTicket, workRef: e.workRef, durationMinutes: e.durationMinutes, description: e.description })) });
    expect(save).toEqual({ ok: false, error: "version_conflict", current: { version: 2 } });
  });

  it("xem trước giữa lô mang phiên bản trước lô: POST theo nó là draft_changed, dòng chưa rõ không bị gửi lần hai", async () => {
    const s = setup();
    await s.connect();
    const [a, b] = s.seed(LB.TODAY, [{ description: "a" }, { description: "b" }]) as [number, number];
    const preview = new PreviewLogBatch({
      credentials: s.credentials,
      gateway: s.fake,
      myWorklogs: { range: async () => ({ ok: false, error: "jira_unavailable" }) as never },
      logged: s.logged,
      drafts: s.drafts,
      rules: rulesPort,
      gate: s.gate,
      unitOfWork: s.unitOfWork,
      clock: s.clock,
      log: () => {},
    });
    let sends = 0;
    let during: Awaited<ReturnType<PreviewLogBatch["preview"]>> | undefined;
    const add = s.fake.addWorklog.bind(s.fake);
    s.fake.addWorklog = async (...args) => {
      sends += 1;
      if (sends === 2) {
        during = await preview.preview(LB.MAI, [LB.TODAY]);
        s.fake.setWrites(LB.T_MAI, { steps: [{ unreachable: "timeout" }] });
      }
      return add(...args);
    };
    await s.useCase.log(LB.MAI, { days: [{ date: LB.TODAY, version: 1 }], entryIds: [a, b] });
    expect(s.drafts.entryOf(LB.MAI, b)).toMatchObject({ uncertain: true });
    const after = await preview.preview(LB.MAI, [LB.TODAY]);
    expect(after.ok && after.preview.lines[0]).toMatchObject({ uncertain: true, uncertainTicket: "SM-1" });
    if (during?.ok !== true) throw new Error("preview");
    const days = during.preview.days.map((d) => ({ date: d.date, version: d.version }));
    expect(await s.useCase.log(LB.MAI, { days, entryIds: [b] })).toEqual({ ok: false, error: "draft_changed", dates: [LB.TODAY] });
    expect(sends).toBe(2);
  });

  it("dấu chưa rõ giữ ticket đã gửi qua lần sửa; Jira từ chối lần gửi lại thì trả về ticket cũ", async () => {
    const s = setup();
    await s.connect();
    const [a] = s.seed(LB.TODAY, [{}]) as [number];
    const entry = () => s.drafts.entryOf(LB.MAI, a)!;
    const issueUrlOf = (k: string) => `${LB.URL}/browse/${k}`;
    const deps = { drafts: s.drafts, rules: rulesPort, unitOfWork: s.unitOfWork, clock: s.clock, issueUrlOf };
    s.fake.setWrites(LB.T_MAI, { steps: [{ unreachable: "timeout" }, { status: 400 }] });
    await s.useCase.log(LB.MAI, { days: [{ date: LB.TODAY, version: 1 }], entryIds: [a] });
    const saved = new SaveDraftDay(deps).save(LB.MAI, LB.TODAY, { baseVersion: 2, entries: [{ id: a, logTicket: "SM-2", workRef: null, durationMinutes: 60, description: "đổi" }] });
    expect(saved.ok && saved.entries[0]).toMatchObject({ logTicket: "SM-2", uncertain: true, uncertainTicket: "SM-1", issueUrl: `${LB.URL}/browse/SM-1` });
    await s.useCase.log(LB.MAI, { days: [{ date: LB.TODAY, version: 3 }], entryIds: [a] });
    expect(entry()).toMatchObject({ uncertain: true, uncertainTicket: "SM-1" });
  });

  it("dấu cũ không có ticket thì không có link; xác nhận chưa có thì bỏ cả ticket", async () => {
    const s = setup();
    await s.connect();
    const [a] = s.seed(LB.TODAY, [{ uncertain: true, uncertainTicket: null }]) as [number];
    const get = () => new GetDraftDay({ drafts: s.drafts, unitOfWork: s.unitOfWork, clock: s.clock, issueUrlOf: (k) => `u/${k}` }).read(LB.MAI, LB.TODAY);
    const before = get();
    expect(before.ok && before.entries[0]).toMatchObject({ uncertain: true });
    expect(before.ok && ["issueUrl" in before.entries[0]!, "uncertainTicket" in before.entries[0]!]).toEqual([false, false]);
    s.drafts.setUncertain(LB.MAI, [a], true);
    expect(s.drafts.entryOf(LB.MAI, a)!.uncertainTicket).toBe("SM-1");
    s.drafts.setUncertain(LB.MAI, [a], false);
    expect("uncertainTicket" in s.drafts.entryOf(LB.MAI, a)!).toBe(false);
  });
});
