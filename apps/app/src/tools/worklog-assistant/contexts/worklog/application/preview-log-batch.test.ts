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

/** Bộ rule của mai như 095: Sao Mai kiểu B, SM-1, họp → SM-2, mẫu `sao-mai/{tên}#{số}`. */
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
      referencePatterns: ["sao-mai/{tên}#{số}"],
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
      [{ date, version, entries: rows.map((r) => ({ id: null, date, position: position++, logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "Sửa form sao-mai/web#12", ticketSource: "rules", aiOrigin: null, ...r })) }],
      "2026-12-10T03:00:00.000Z",
    )[0] ?? [];
  return { ...f, fake, credentials, drafts, logged, unitOfWork, rules, setRules: (r: DraftRuleSet | null) => (holder.rules = r), connect, seed };
}
import { PreviewLogBatch } from "./preview-log-batch.ts";

const D = (s: string) => s as VnDate;

function setup() {
  const s = logBatchFixture();
  const preview = new PreviewLogBatch({ credentials: s.credentials, gateway: s.fake, drafts: s.drafts, rules: s.rules, unitOfWork: s.unitOfWork, clock: s.clock, log: (l) => s.lines.push(l), elapsedMs: () => 0 });
  const reads = () => s.fake.stats().issueReads;
  return { ...s, preview, reads };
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
      [ids[1], ["reference_missing"], [], "Sao Mai dev"],
      [ids[2], ["ticket_missing"], [], null],
      [ids[3], [], [], "Sao Mai họp"],
      [ids[4], ["duration_missing"], [], "Sao Mai dev"],
      [ids[5], [], ["outside_rules"], "Việc ngoài"],
      [ids[6], ["ticket_not_found"], ["outside_rules"], null],
    ]);
    expect(r.preview).toMatchObject({
      today: "2026-12-11",
      days: [{ date: "2026-12-11", version: 1, loggableMinutes: 195, loggableLines: 3, blockedLines: 4 }],
      tickets: [
        { ticket: "SM-1", summary: "Sao Mai dev", lines: 1, minutes: 90 },
        { ticket: "SM-2", summary: "Sao Mai họp", lines: 1, minutes: 60 },
        { ticket: "QQ-5", summary: "Việc ngoài", lines: 1, minutes: 45 },
      ],
      loggableLines: 3,
      blockedLines: 4,
      maxLines: 30,
    });
    expect(r.preview.lines[0]).toEqual({ entryId: ids[0], date: "2026-12-11", logTicket: "SM-1", workRef: null, durationMinutes: 90, description: "Sửa form sao-mai/web#12", ticketSource: "rules", issueSummary: "Sao Mai dev", blocks: [], warnings: [] });
    expect(s.lines).toEqual(["[jira] ISSUE_CHECK by=7 tickets=4 result=ok ms=0"]);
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

  it("403 → ticket_forbidden; mọi dòng bị chặn → không đọc Jira, không dòng log", async () => {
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
    expect(s.reads()).toBe(before);
    expect(s.lines).toEqual([]);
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
