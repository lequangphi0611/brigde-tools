import { describe, expect, it } from "vitest";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { AesGcmSecretCipher } from "../../../../../shared/infrastructure/secrets/aes-gcm-secret-cipher.ts";
import { InMemoryMasterKeyStore } from "../../../../../shared/infrastructure/secrets/in-memory-master-key-store.ts";
import { FakeJiraGateway } from "../../../test-harness/fake-jira-gateway.ts";
import type { VnDate } from "../domain/vn-date.ts";
import type { DraftEntryWrite, DraftRuleSet } from "../domain/worklog-draft.ts";
import { SqliteDraftRepository } from "../infrastructure/sqlite-draft-repository.ts";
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
  return { ...f, fake, credentials, drafts, logged, unitOfWork, rules, setRules: (r: DraftRuleSet | null) => (holder.rules = r), connect, seed };
}
import { PreviewLogBatch, type PreviewLogBatchDeps } from "./preview-log-batch.ts";
import { ReadMyWorklogs } from "./read-my-worklogs.ts";

const D = (s: string) => s as VnDate;

function setup(over: Partial<Pick<PreviewLogBatchDeps, "myWorklogs" | "logged">> = {}) {
  const s = logBatchFixture();
  /** Dòng log của `ReadMyWorklogs` (một `[jira] WORKLOG_READ` mỗi lần đọc worklog), tách khỏi dòng log của preview. */
  const worklogLines: string[] = [];
  const myWorklogs = new ReadMyWorklogs({ credentials: s.credentials, gateway: s.fake, clock: s.clock, log: (l) => worklogLines.push(l), elapsedMs: () => 0 });
  const preview = new PreviewLogBatch({
    credentials: s.credentials,
    gateway: s.fake,
    myWorklogs,
    logged: s.logged,
    drafts: s.drafts,
    rules: s.rules,
    unitOfWork: s.unitOfWork,
    clock: s.clock,
    log: (l) => s.lines.push(l),
    elapsedMs: () => 0,
    ...over,
  });
  const reads = () => s.fake.stats().issueReads;
  const worklogReads = () => s.fake.stats().worklogReads;
  return { ...s, preview, reads, worklogReads, worklogLines };
}

describe("096 PreviewLogBatch (D-9, AC-12)", () => {
  it("ngày sai dạng, tương lai, trùng, rỗng, > 31 ngày → invalid_date, không gọi Jira", async () => {
    const s = setup();
    await s.connect();
    const days31 = Array.from({ length: 32 }, (_, i) => new Date(Date.UTC(2026, 10, 10 + i)).toISOString().slice(0, 10));
    for (const dates of [[], ["2026-12-12"], ["2026-12-11", "2026-12-11"], ["2026-02-30"], ["11/12/2026"], days31]) {
      expect(await s.preview.preview(LB.MAI, dates)).toEqual({ ok: false, error: "invalid_date" });
    }
    expect(await s.preview.preview(LB.MAI, days31.slice(1))).toMatchObject({ ok: true });
    expect(s.reads()).toBe(0);
  });

  it("chưa đặt địa chỉ / chưa kết nối → 409, không gọi Jira", async () => {
    const s = setup();
    s.seed(LB.TODAY, [{}]);
    expect(await s.preview.preview(LB.MAI, ["2026-12-11"])).toEqual({ ok: false, error: "not_connected" });
    s.settings.values.clear();
    expect(await s.preview.preview(LB.MAI, ["2026-12-11"])).toEqual({ ok: false, error: "jira_url_not_set" });
    expect(s.reads()).toBe(0);
  });

  it("205: dòng đang giữ lại có held, không bị chặn; dòng khác không có khoá đó", async () => {
    const s = setup();
    await s.connect();
    s.seed(LB.TODAY, [{ held: true }, { description: "Việc khác" }]);
    const r = await s.preview.preview(LB.MAI, ["2026-12-11"]);
    if (!r.ok) throw new Error(r.error);
    expect(r.preview.lines.map((l) => ("held" in l ? l.held : null))).toEqual([true, null]);
    expect(r.preview.lines[0]!.blocks).toEqual(r.preview.lines[1]!.blocks);
  });

  it("AC-2: kiểm bằng code rồi readIssue tuần tự mỗi ticket một lần chỉ cho dòng chưa bị chặn; 404 → ticket_not_found; tóm tắt; không whoAmI", async () => {
    const s = setup();
    await s.connect();
    s.fake.addIssues(LB.T_MAI, [{ key: "QQ-5", summary: "Việc ngoài" }]);
    const myself0 = s.fake.stats().myselfCalls;
    const ids = s.seed(LB.TODAY, [
      { logTicket: "SM-1", durationMinutes: 90, description: "Sửa form sao-mai/web#12" },
      { logTicket: "SM-1", durationMinutes: 30, description: "Sửa form" },
      { logTicket: null, ticketSource: null, durationMinutes: 30, description: "Review" },
      { logTicket: "SM-2", durationMinutes: 60, description: "Họp khách" },
      { logTicket: "SM-1", durationMinutes: null, description: "sao-mai/web#13" },
      { logTicket: "QQ-5", durationMinutes: 45, description: "Việc ngoài", ticketSource: "user" },
      { logTicket: "SM-404", durationMinutes: 30, description: "Ticket lạ", ticketSource: "user" },
    ]);
    const r = await s.preview.preview(LB.MAI, ["2026-12-11"]);
    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(s.reads()).toBe(4);
    expect(s.fake.stats().myselfCalls).toBe(myself0);
    expect(r.preview.lines.map((l) => [l.entryId, l.blocks, l.warnings, l.issueSummary])).toEqual([
      [ids[0], [], [], "Sao Mai dev"],
      [ids[1], [], [], "Sao Mai dev"],
      [ids[2], ["ticket_missing"], [], null],
      [ids[3], [], [], "Sao Mai họp"],
      [ids[4], ["duration_missing"], [], "Sao Mai dev"],
      [ids[5], [], ["outside_rules"], "Việc ngoài"],
      [ids[6], ["ticket_not_found"], ["outside_rules"], null],
    ]);
    expect(r.preview).toMatchObject({
      today: "2026-12-11",
      days: [{ date: "2026-12-11", version: 1, loggableMinutes: 225, loggableLines: 4, blockedLines: 3 }],
      tickets: [
        { ticket: "SM-1", summary: "Sao Mai dev", lines: 2, minutes: 120 },
        { ticket: "SM-2", summary: "Sao Mai họp", lines: 1, minutes: 60 },
        { ticket: "QQ-5", summary: "Việc ngoài", lines: 1, minutes: 45 },
      ],
      loggableLines: 4,
      blockedLines: 3,
      maxLines: 30,
    });
    expect(r.preview.lines[0]).toEqual({ entryId: ids[0], date: "2026-12-11", logTicket: "SM-1", workRef: null, durationMinutes: 90, description: "Sửa form sao-mai/web#12", ticketSource: "rules", issueSummary: "Sao Mai dev", startTime: "09:00", blocks: [], warnings: [], duplicates: [] });
    expect(r.preview.lines.map((l) => l.startTime)).toEqual(["09:00", "10:30", null, "11:00", null, "12:00", null]);
    expect(s.lines).toEqual(["[jira] ISSUE_CHECK by=7 tickets=4 result=ok ms=0"]);
  });

  it("203 AC-3, AC-4: dòng ngày đoán có dateGuessed, dòng ngày rõ không có khoá; không thành cảnh báo hay mã chặn", async () => {
    const s = setup();
    await s.connect();
    s.seed(LB.TODAY, [{ dateGuessed: true }, {}, { dateGuessed: true, durationMinutes: null }]);
    const r = await s.preview.preview(LB.MAI, [LB.TODAY]);
    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(r.preview.today).toBe(LB.TODAY);
    expect(r.preview.lines.map((l) => [l.dateGuessed, "dateGuessed" in l, l.blocks, l.warnings])).toEqual([
      [true, true, [], []],
      [undefined, false, [], []],
      [true, true, ["duration_missing"], []],
    ]);
  });

  it("nhiều ngày: ngày không có dòng bị bỏ; dòng theo ngày rồi thứ tự nháp; không lộ aiOrigin, PAT, key/name Jira", async () => {
    const s = setup();
    await s.connect();
    const [b] = s.seed(LB.YESTERDAY, [{ aiOrigin: { userText: "bí mật", aiEntry: { date: LB.YESTERDAY, logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "x" }, ruleSetId: 3, ruleVersion: 2, model: "m", at: LB.NOW } }], 4);
    const [c, d] = s.seed(LB.TODAY, [{}, { logTicket: "SM-2", description: "Họp" }]);
    const r = await s.preview.preview(LB.MAI, ["2026-12-11", "2026-12-09", "2026-12-10"]);
    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(r.preview.days.map((x) => [x.date, x.version])).toEqual([["2026-12-10", 4], ["2026-12-11", 1]]);
    expect(r.preview.lines.map((l) => l.entryId)).toEqual([b, c, d]);
    expect(s.reads()).toBe(2);
    const text = JSON.stringify(r);
    for (const secret of ["aiOrigin", "bí mật", LB.T_MAI, "mai.k", "mai.jira-zq", "Mai Nguyen", "jira.e2e.test"]) expect(text).not.toContain(secret);
  });

  it("403 → ticket_forbidden; dòng thiếu giờ vẫn kiểm ticket (192 AC-31)", async () => {
    const s = setup();
    await s.connect();
    s.fake.setIssueRead(LB.T_MAI, { key: "SM-2", status: 403 });
    s.seed(LB.TODAY, [{ logTicket: "SM-2", description: "Họp" }]);
    const r = await s.preview.preview(LB.MAI, ["2026-12-11"]);
    expect(r).toMatchObject({ ok: true, preview: { lines: [{ blocks: ["ticket_forbidden"] }], loggableLines: 0 } });
    s.seed(LB.TODAY, [{ durationMinutes: null }], 2);
    s.lines.length = 0;
    const before = s.reads();
    expect(await s.preview.preview(LB.MAI, ["2026-12-11"])).toMatchObject({ ok: true, preview: { loggableLines: 0, blockedLines: 1 } });
    expect(s.reads()).toBe(before + 1);
    expect(s.lines).toHaveLength(1);
  });

  it("192 AC-31: báo hết lý do một lần, kể cả ticket của dòng đã thiếu giờ; Jira lỗi ở ticket đó không làm hỏng hộp, 401 thì vẫn báo", async () => {
    const s = setup();
    await s.connect();
    s.seed(LB.TODAY, [{}, { logTicket: "SM-404", durationMinutes: null, description: "" }]);
    expect(await s.preview.preview(LB.MAI, ["2026-12-11"])).toMatchObject({ ok: true, preview: { lines: [{ blocks: [] }, { blocks: ["duration_missing", "description_missing", "ticket_not_found"] }] } });
    s.fake.setIssueRead(LB.T_MAI, { key: "SM-404", status: 500 });
    expect(await s.preview.preview(LB.MAI, ["2026-12-11"])).toMatchObject({ ok: true, preview: { loggableLines: 1, lines: [{}, { blocks: ["duration_missing", "description_missing"] }] } });
    s.fake.setIssueRead(LB.T_MAI, { key: "SM-404", status: 401 });
    expect(await s.preview.preview(LB.MAI, ["2026-12-11"])).toEqual({ ok: false, error: "needs_reentry" });
  });

  it("192 AC-30: giờ bắt đầu né worklog đã có của ngày; hết chỗ → 16:00 kèm time_overlap", async () => {
    const s = setup();
    await s.connect();
    s.fake.setWorklogs(LB.T_MAI, jiraOf([jw("1", "2026-12-11", "09:00", 90)]));
    s.seed(LB.TODAY, [{ durationMinutes: 300 }, { durationMinutes: 60, logTicket: "SM-2" }]);
    const r = await s.preview.preview(LB.MAI, ["2026-12-11"]);
    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(r.preview.lines.map((l) => [l.startTime, l.warnings])).toEqual([["10:30", []], ["15:30", []]]);
    s.fake.setWorklogs(LB.T_MAI, jiraOf([jw("1", "2026-12-11", "09:00", 480)]));
    expect(await s.preview.preview(LB.MAI, ["2026-12-11"])).toMatchObject({ ok: true, preview: { lines: [{ startTime: "16:00", warnings: ["time_overlap"] }, { startTime: "16:00", warnings: ["time_overlap"] }] } });
  });

  it("401 → reportUnauthorized + needs_reentry, dừng đọc ngay", async () => {
    const s = setup();
    await s.connect();
    s.fake.setIssueRead(LB.T_MAI, { key: "SM-1", status: 401 });
    s.seed(LB.TODAY, [{}, { logTicket: "SM-2", description: "Họp" }]);
    expect(await s.preview.preview(LB.MAI, ["2026-12-11"])).toEqual({ ok: false, error: "needs_reentry" });
    expect(s.reads()).toBe(1);
    expect(s.credentials.forUser(LB.MAI)).toEqual({ ok: false, reason: "needs_reentry" });
    expect(s.lines).toEqual(["[jira] PAT_NEEDS_REENTRY user=7 cause=jira_rejected", "[jira] ISSUE_CHECK by=7 tickets=2 result=unauthorized ms=0"]);
  });

  it.each([
    [{ unreachable: "refused" as const }, { kind: "unreachable", reason: "refused" }],
    [{ status: 500 }, { kind: "http", status: 500 }],
    [{ redirect: 302 }, { kind: "redirect" }],
    [{ notJira: true as const }, { kind: "not_jira" }],
  ])("lỗi khác %j → jira_check_failed %j, không kết quả một phần, kết nối giữ nguyên", async (script, check) => {
    const s = setup();
    await s.connect();
    s.fake.setIssueRead(LB.T_MAI, { key: "SM-1", ...script });
    s.seed(LB.TODAY, [{}, { logTicket: "SM-2", description: "Họp" }]);
    expect(await s.preview.preview(LB.MAI, ["2026-12-11"])).toEqual({ ok: false, error: "jira_check_failed", check });
    expect(s.reads()).toBe(1);
    expect(s.credentials.forUser(LB.MAI)).toMatchObject({ ok: true });
  });

  it("> 30 ticket khác nhau → too_many_tickets { max: 30 }, không gọi Jira; signal đã huỷ → jira_check_failed timeout", async () => {
    const s = setup();
    await s.connect();
    s.setRules(null);
    s.seed(LB.YESTERDAY, Array.from({ length: 16 }, (_, i) => ({ logTicket: `AA-${i + 1}`, ticketSource: "user" as const })));
    s.seed(LB.TODAY, Array.from({ length: 15 }, (_, i) => ({ logTicket: `BB-${i + 1}`, ticketSource: "user" as const })));
    expect(await s.preview.preview(LB.MAI, ["2026-12-10", "2026-12-11"])).toEqual({ ok: false, error: "too_many_tickets", max: 30 });
    expect(s.reads()).toBe(0);
    const ac = new AbortController();
    ac.abort();
    expect(await s.preview.preview(LB.MAI, ["2026-12-11"], { signal: ac.signal })).toEqual({ ok: false, error: "jira_check_failed", check: { kind: "unreachable", reason: "timeout" } });
    expect(s.reads()).toBe(0);
  });

  it("chỉ nháp của chính người gọi", async () => {
    const s = setup();
    await s.connect();
    s.seed(LB.TODAY, [{}], 1, LB.AN);
    expect(await s.preview.preview(LB.MAI, ["2026-12-11"])).toMatchObject({ ok: true, preview: { days: [], lines: [], tickets: [] } });
    expect(D("2026-12-11")).toBe(LB.TODAY);
  });
});

/** Worklog giả trên Jira của mai (hoặc của người khác qua `author`), `HH:mm` giờ VN. */
const jw = (id: string, date: string, hhmm: string, minutes: number, author: { key?: string; name?: string } = { key: LB.J_MAI.key, name: LB.J_MAI.name }) => ({
  id,
  author,
  started: `${date}T${hhmm}:00.000+0700`,
  timeSpentSeconds: minutes * 60,
});
type Jw = ReturnType<typeof jw> & { readonly comment?: unknown };
const jiraOf = (sm1: Jw[], sm2: Jw[] = []) => ({
  issues: [
    { key: "SM-1", summary: "Sao Mai dev", worklogs: sm1 },
    { key: "SM-2", summary: "Sao Mai họp", worklogs: sm2 },
  ],
});
/** Bản ghi đã log của tool (096) cho một worklog id. */
function recordTool(s: ReturnType<typeof setup>, jiraWorklogId: string, comment: string, owner: number = LB.MAI) {
  const batchId = s.logged.startBatch(owner, LB.NOW, "manual");
  s.logged.recordLogged({
    ownerUserId: owner,
    batchId,
    draftEntryId: 999,
    date: LB.TODAY,
    issueKey: "SM-1",
    jiraWorklogId,
    started: "2026-12-11T09:00:00.000+0700",
    timeSpentSeconds: 5400,
    comment,
    workRef: null,
    ticketSource: "rules",
    ruleSetId: 3,
    ruleVersion: 2,
    aiOrigin: null,
    verify: [],
    loggedAt: LB.NOW,
  });
}
/** Bọc một `range` để ghi lại khoảng đã hỏi. */
function spyRange(inner: Pick<ReadMyWorklogs, "range">) {
  const calls: Array<[number, string, string]> = [];
  return {
    calls,
    myWorklogs: { range: (userId: number, from: string, to: string, opts?: { readonly signal?: AbortSignal }) => (calls.push([userId, from, to]), inner.range(userId, from, to, opts)) },
  };
}

describe("097 PreviewLogBatch: cảnh báo log trùng (D-2, AC-6)", () => {
  it("AC-1: trùng theo ticket + ngày + giờ lệch ≤ 15 phút, chỉ worklog của chính mình; đúng một lần đọc worklog; không chặn; DTO không lộ địa chỉ/tác giả/comment", async () => {
    const s = setup();
    await s.connect();
    s.fake.setWorklogs(
      LB.T_MAI,
      jiraOf([jw("30001", "2026-12-11", "09:00", 90), jw("30002", "2026-12-11", "14:00", 60, { key: "khac.k", name: "khac.jira-zq" })], [jw("30003", "2026-12-10", "10:00", 60)]),
    );
    const ids = s.seed(LB.TODAY, [
      { logTicket: "SM-1", durationMinutes: 90, description: "Sửa form đăng nhập sao-mai/web#12" },
      { logTicket: "SM-1", durationMinutes: 60, description: "Review sao-mai/web#13" },
      { logTicket: "SM-2", durationMinutes: 60, description: "Họp daily" },
      { logTicket: "SM-1", durationMinutes: 75, description: "Sửa CSS sao-mai/web#14" },
    ]);
    const r = await s.preview.preview(LB.MAI, ["2026-12-11"]);
    if (!r.ok) throw new Error(JSON.stringify(r));
    const dup = { worklogId: "30001", startTime: "09:00", timeSpentSeconds: 5400, source: "jira", match: ["duration"] };
    expect(r.preview.lines.map((l) => [l.entryId, l.blocks, l.warnings, l.duplicates])).toEqual([
      [ids[0], [], ["possible_duplicate"], [dup]],
      [ids[1], [], [], []],
      [ids[2], [], [], []],
      [ids[3], [], ["possible_duplicate"], [dup]],
    ]);
    expect(r.preview).toMatchObject({ duplicateCheck: "checked", loggableLines: 4, blockedLines: 0 });
    expect(s.worklogReads()).toBe(1);
    expect(s.worklogLines).toHaveLength(1);
    expect(s.worklogLines[0]).toMatch(/^\[jira\] WORKLOG_READ /);
    expect(s.lines).toEqual(["[jira] ISSUE_CHECK by=7 tickets=2 result=ok ms=0"]);
    const text = JSON.stringify(r);
    for (const secret of ["issueUrl", "jira.e2e.test", "mai.k", "mai.jira-zq", "khac.k", "author", "comment", "startedAt"]) expect(text).not.toContain(secret);
  });

  it("AC-2: description bằng nhau sau chuẩn hoá với worklog do tool đã log (source tool) dù giờ khác; comment không ra DTO", async () => {
    const s = setup();
    await s.connect();
    s.fake.setWorklogs(LB.T_MAI, jiraOf([jw("700001", "2026-12-11", "09:00", 90)]));
    recordTool(s, "700001", "Sửa form sao-mai/web#12");
    const ids = s.seed(LB.TODAY, [
      { logTicket: "SM-1", durationMinutes: 30, description: "  sửa FORM   Sao-Mai/web#12 " },
      { logTicket: "SM-1", durationMinutes: 30, description: "Viết test sao-mai/web#15" },
    ]);
    const r = await s.preview.preview(LB.MAI, ["2026-12-11"]);
    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(r.preview.lines.map((l) => [l.entryId, l.warnings, l.duplicates])).toEqual([
      [ids[0], ["possible_duplicate"], [{ worklogId: "700001", startTime: "09:00", timeSpentSeconds: 5400, source: "tool", match: ["description"] }]],
      [ids[1], [], []],
    ]);
    expect(JSON.stringify(r)).not.toContain("Sửa form sao-mai/web#12");
  });

  it("(113 D-3, AC-10) comment Jira của worklog log tay (nay đọc được) không dùng để so description, không ra DTO preview", async () => {
    const s = setup();
    await s.connect();
    s.fake.setWorklogs(LB.T_MAI, jiraOf([{ ...jw("30001", "2026-12-11", "09:00", 90), comment: "Sửa form sao-mai/web#12" }]));
    const ids = s.seed(LB.TODAY, [{ logTicket: "SM-1", durationMinutes: 30, description: "Sửa form sao-mai/web#12" }]);
    const r = await s.preview.preview(LB.MAI, ["2026-12-11"]);
    if (!r.ok) throw new Error(JSON.stringify(r));
    // Giờ lệch > 15 phút, worklog không phải của tool → không trùng (097 giữ nguyên: description chỉ so với comment tool đã gửi).
    expect(r.preview.lines.map((l) => [l.entryId, l.warnings, l.duplicates])).toEqual([[ids[0], [], []]]);
    const text = JSON.stringify(r);
    expect(text.split("Sửa form sao-mai/web#12").length - 1).toBe(1); // chỉ description của chính dòng nháp
    expect(text).not.toMatch(/"comment"|"description":null/);
  });

  it("khoảng đọc = ngày nhỏ nhất..lớn nhất của dòng có ticket (dòng không ticket không mở rộng); không dòng có ticket → không gọi range, checked", async () => {
    const s0 = setup();
    const spy = spyRange(new ReadMyWorklogs({ credentials: s0.credentials, gateway: s0.fake, clock: s0.clock, log: () => {} }));
    const s = { ...s0, preview: new PreviewLogBatch({ credentials: s0.credentials, gateway: s0.fake, myWorklogs: spy.myWorklogs, logged: s0.logged, drafts: s0.drafts, rules: s0.rules, unitOfWork: s0.unitOfWork, clock: s0.clock, log: () => {} }) };
    await s.connect();
    s.seed(D("2026-12-08"), [{ logTicket: null, ticketSource: null }]);
    s.seed(D("2026-12-09"), [{}]);
    s.seed(LB.YESTERDAY, [{ logTicket: "SM-2", description: "Họp" }]);
    s.seed(LB.TODAY, [{ logTicket: null, ticketSource: null }]);
    expect(await s.preview.preview(LB.MAI, ["2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"])).toMatchObject({ ok: true, preview: { duplicateCheck: "checked" } });
    expect(spy.calls).toEqual([[LB.MAI, "2026-12-09", "2026-12-10"]]);

    spy.calls.length = 0;
    s.seed(D("2026-12-09"), [{ logTicket: null, ticketSource: null }], 2);
    s.seed(LB.YESTERDAY, [{ logTicket: null, ticketSource: null }], 2);
    const r = await s.preview.preview(LB.MAI, ["2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"]);
    expect(r).toMatchObject({ ok: true, preview: { duplicateCheck: "checked" } });
    if (r.ok) expect(r.preview.lines.every((l) => l.duplicates.length === 0 && !l.warnings.includes("possible_duplicate"))).toBe(true);
    expect(spy.calls).toEqual([]);
  });

  it("đọc ticket lỗi / 401 / too_many_tickets / chưa kết nối → không gọi range", async () => {
    const s0 = setup();
    const spy = spyRange({ range: async () => { throw new Error("không được gọi"); } });
    const preview = new PreviewLogBatch({ credentials: s0.credentials, gateway: s0.fake, myWorklogs: spy.myWorklogs, logged: s0.logged, drafts: s0.drafts, rules: s0.rules, unitOfWork: s0.unitOfWork, clock: s0.clock, log: () => {} });
    s0.seed(LB.TODAY, [{}]);
    expect(await preview.preview(LB.MAI, ["2026-12-11"])).toEqual({ ok: false, error: "not_connected" });
    await s0.connect();
    s0.fake.setIssueRead(LB.T_MAI, { key: "SM-1", status: 500 });
    expect(await preview.preview(LB.MAI, ["2026-12-11"])).toMatchObject({ ok: false, error: "jira_check_failed" });
    s0.setRules(null);
    s0.seed(LB.TODAY, Array.from({ length: 31 }, (_, i) => ({ logTicket: `AA-${i + 1}`, ticketSource: "user" as const })), 2);
    expect(await preview.preview(LB.MAI, ["2026-12-11"])).toEqual({ ok: false, error: "too_many_tickets", max: 30 });
    s0.setRules(LB_RULES);
    s0.seed(LB.TODAY, [{}], 3);
    s0.fake.setIssueRead(LB.T_MAI, { key: "SM-1", status: 401 });
    expect(await preview.preview(LB.MAI, ["2026-12-11"])).toEqual({ ok: false, error: "needs_reentry" });
    expect(spy.calls).toEqual([]);
  });

  it("range 401 → reportUnauthorized + needs_reentry (sau khi đọc ticket thành công)", async () => {
    const s = setup();
    await s.connect();
    s.fake.addIssues(LB.T_MAI, [{ key: "SM-1", summary: "Sao Mai dev" }]);
    s.fake.setWorklogs(LB.T_MAI, { status: 401 });
    s.seed(LB.TODAY, [{}]);
    expect(await s.preview.preview(LB.MAI, ["2026-12-11"])).toEqual({ ok: false, error: "needs_reentry" });
    expect(s.reads()).toBe(1);
    expect(s.worklogReads()).toBe(1);
    expect(s.credentials.forUser(LB.MAI)).toEqual({ ok: false, reason: "needs_reentry" });
  });

  it.each([
    ["500", { status: 500 }],
    ["too_many_issues", { limit: "too_many_issues" as const }],
    ["unreachable", { unreachable: "timeout" as const }],
  ])("range lỗi khác (%s) → 200, duplicateCheck unavailable, blocks/warnings 096 nguyên vẹn, kết nối giữ", async (_label, script) => {
    const s = setup();
    await s.connect();
    s.setRules(null);
    s.fake.addIssues(LB.T_MAI, [{ key: "SM-1", summary: "Sao Mai dev" }]);
    s.fake.setWorklogs(LB.T_MAI, script);
    const ids = s.seed(LB.TODAY, [{ ticketSource: "outside" }, { durationMinutes: null }]);
    const r = await s.preview.preview(LB.MAI, ["2026-12-11"]);
    expect(r).toMatchObject({
      ok: true,
      preview: {
        duplicateCheck: "unavailable",
        lines: [
          { entryId: ids[0], blocks: [], warnings: ["outside_rules", "ticket_from_ai_outside"], duplicates: [] },
          { entryId: ids[1], blocks: ["duration_missing"], warnings: ["outside_rules"], duplicates: [] },
        ],
        loggableLines: 1,
      },
    });
    expect(s.credentials.forUser(LB.MAI)).toMatchObject({ ok: true });
  });

  it("range ném ngoại lệ, trả not_connected/invalid_date, hay commentsOf ném → unavailable, 200", async () => {
    for (const over of [
      { myWorklogs: { range: async () => { throw new Error("https://jira.e2e.test bí mật"); } } },
      { myWorklogs: { range: async () => ({ ok: false as const, error: "not_connected" as const }) } },
      { myWorklogs: { range: async () => ({ ok: false as const, error: "invalid_date" as const, today: LB.TODAY }) } },
      { logged: { commentsOf: () => { throw new Error("db"); } } },
    ]) {
      const s = setup(over);
      await s.connect();
      s.fake.setWorklogs(LB.T_MAI, jiraOf([jw("30001", "2026-12-11", "09:00", 60)]));
      s.seed(LB.TODAY, [{}]);
      const r = await s.preview.preview(LB.MAI, ["2026-12-11"]);
      expect(r).toMatchObject({ ok: true, preview: { duplicateCheck: "unavailable", lines: [{ blocks: [], warnings: [], duplicates: [] }] } });
      expect(JSON.stringify(r)).not.toContain("bí mật");
    }
  });

  it("commentsOf chỉ nhận id của worklog cùng ticket + ngày với một dòng; dòng bị chặn vẫn được xét trùng", async () => {
    const asked: string[][] = [];
    const s = setup({ logged: { commentsOf: (_u, ids) => (asked.push([...ids]), new Map()) } });
    await s.connect();
    s.fake.setWorklogs(
      LB.T_MAI,
      jiraOf([jw("1", "2026-12-11", "09:00", 60), jw("2", "2026-12-10", "09:00", 60)], [jw("3", "2026-12-11", "11:00", 60), jw("4", "2026-12-10", "10:00", 60)]),
    );
    s.seed(LB.TODAY, [{ durationMinutes: null }]);
    s.seed(LB.YESTERDAY, [{ logTicket: "SM-2", description: "Họp" }]);
    const r = await s.preview.preview(LB.MAI, ["2026-12-10", "2026-12-11"]);
    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(asked).toEqual([["4", "1"]]);
    // Dòng bị chặn (thiếu thời lượng) chỉ xét description (không có trong bản ghi tool → không khớp); dòng họp hôm qua khớp 4 theo giờ.
    expect(r.preview.lines.map((l) => [l.logTicket, l.blocks, l.warnings, l.duplicates.map((d) => d.worklogId)])).toEqual([
      ["SM-2", [], ["possible_duplicate"], ["4"]],
      ["SM-1", ["duration_missing"], [], []],
    ]);
  });

  it("dòng bị chặn mà trùng → vẫn có possible_duplicate (không đổi số dòng sẽ log)", async () => {
    const s = setup();
    await s.connect();
    s.fake.setWorklogs(LB.T_MAI, jiraOf([jw("1", "2026-12-11", "09:00", 60)]));
    s.fake.setIssueRead(LB.T_MAI, { key: "SM-1", status: 403 });
    s.seed(LB.TODAY, [{ durationMinutes: 60, description: "Sửa form" }]);
    const r = await s.preview.preview(LB.MAI, ["2026-12-11"]);
    expect(r).toMatchObject({ ok: true, preview: { loggableLines: 0, blockedLines: 1, lines: [{ blocks: ["ticket_forbidden"], warnings: ["possible_duplicate"], duplicates: [{ worklogId: "1" }] }] } });
  });
});

describe("102 PreviewLogBatch trên Jira Cloud (AC-10)", () => {
  it("readIssue bằng JiraCloudAuth đã lưu; ticket không có → ticket_not_found; không email/token/accountId trong kết quả và log", async () => {
    const API = "cloud-api-mai-0123456789abcdefWXYZ";
    const EMAIL = "mai@example.test";
    const ACC = "712020:e2e-mai-0001";
    const s = setup();
    s.settings.set(JIRA_FLAVOR_SETTING_KEY, "cloud");
    s.fake.setMyself(API, { cloudUser: { accountId: ACC, email: EMAIL } });
    s.fake.setWorklogs(API, { issues: [{ key: "SM-1", summary: "Sao Mai dev", worklogs: [] }] });
    expect((await new SaveJiraToken({ ...s.deps, gateway: s.fake }).save(LB.MAI, { email: EMAIL, apiToken: API })).ok).toBe(true);
    s.lines.length = 0;
    s.seed(LB.TODAY, [{ logTicket: "SM-1" }, { logTicket: "SM-9" }]);
    const r = await s.preview.preview(LB.MAI, ["2026-12-11"]);
    expect(r).toMatchObject({ ok: true });
    expect(s.reads()).toBe(2);
    expect(JSON.stringify(r)).toContain("ticket_not_found");
    expect(JSON.stringify(r)).toContain("Sao Mai dev");
    const text = JSON.stringify([r, s.lines, s.worklogLines]);
    for (const secret of [EMAIL, API, ACC]) expect(text).not.toContain(secret);
  });
});
