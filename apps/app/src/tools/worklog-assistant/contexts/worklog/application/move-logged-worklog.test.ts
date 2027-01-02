import { describe, expect, it } from "vitest";
import { AesGcmSecretCipher } from "../../../../../shared/infrastructure/secrets/aes-gcm-secret-cipher.ts";
import { InMemoryMasterKeyStore } from "../../../../../shared/infrastructure/secrets/in-memory-master-key-store.ts";
import type { JiraGateway } from "../../../shared/ports/jira-gateway.port.ts";
import { FakeJiraGateway, type FakeJiraWorklogSeed } from "../../../test-harness/fake-jira-gateway.ts";
import type { VnDate } from "../domain/vn-date.ts";
import { SqliteLoggedWorklogRepository } from "../infrastructure/sqlite-logged-worklog-repository.ts";
import { jiraConnectionFixture } from "../infrastructure/testing/jira-connection-fixture.ts";
import { SaveJiraToken } from "./jira-connection.ts";
import { JiraCredentials } from "./jira-credentials.ts";
import { MoveLoggedWorklog, type MoveLoggedWorklogDeps } from "./move-logged-worklog.ts";

const URL = "https://jira.move.test";
const TOKEN = "move-pat-mai-0123456789abcdefWXYZ";
const ME = { key: "mai.k", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };
const MAI = 7;
const AN = 8;
/** 10:00 thứ Ba 29/12/2026 giờ VN. */
const NOW = "2026-12-29T03:00:00Z";
const TODAY = "2026-12-29";
const YESTERDAY = "2026-12-28";
const SECRET_TEXT = "Mô tả riêng tư của mai";
const CMD = { worklogId: "501", issueKey: "SM-1", fromDate: TODAY, toDate: YESTERDAY };

/** SQLite `:memory:` thật, Jira giả, kết nối Jira thật qua `SaveJiraToken`. Worklog 501 của mai: SM-1, 09:15 hôm nay, 1,5 giờ. */
async function setup(over: Partial<MoveLoggedWorklogDeps> = {}, seed: Partial<FakeJiraWorklogSeed> = {}) {
  const masterKeys = new InMemoryMasterKeyStore();
  const f = jiraConnectionFixture({ masterKeys, cipher: new AesGcmSecretCipher(masterKeys) });
  f.setJiraUrl(URL);
  f.clock.set(NOW);
  const fake = new FakeJiraGateway();
  fake.setMyself(TOKEN, { user: ME });
  fake.setWorklogs(TOKEN, {
    issues: [
      {
        key: "SM-1",
        worklogs: [
          { id: "501", author: ME, started: "2026-12-29T09:15:00.000+0700", timeSpentSeconds: 5400, comment: SECRET_TEXT, ...seed },
          { id: "502", author: { key: "khac.k", name: "khac" }, started: "2026-12-29T09:15:00.000+0700", timeSpentSeconds: 3600 },
        ],
      },
    ],
  });
  const saved = await new SaveJiraToken({ ...f.deps, gateway: fake }).save(MAI, TOKEN);
  if (!saved.ok) throw new Error("không kết nối được");
  f.lines.length = 0;
  const logged = new SqliteLoggedWorklogRepository(f.db);
  const record = (owner: number, jiraWorklogId: string) =>
    logged.recordLogged({
      ownerUserId: owner, batchId: logged.startBatch(owner, NOW, "manual"), draftEntryId: 1, date: TODAY as VnDate, issueKey: "SM-1", jiraWorklogId, started: "2026-12-29T09:15:00.000+0700",
      timeSpentSeconds: 5400, comment: SECRET_TEXT, workRef: null, ticketSource: null, ruleSetId: null, ruleVersion: null, aiOrigin: null, verify: [], loggedAt: NOW,
    });
  const invalidated: number[] = [];
  const useCase = new MoveLoggedWorklog({
    credentials: new JiraCredentials(f.deps), gateway: fake, logged, shortDays: { invalidate: (u) => invalidated.push(u) }, clock: f.clock, log: (l) => f.lines.push(l), elapsedMs: () => 0, ...over,
  });
  const jiraEntry = async (id = "501") => {
    const r = await fake.readWorklog(URL as never, TOKEN as never, "SM-1", id, { timeoutMs: 1 });
    return r.kind === "ok" ? r.worklog : r.kind;
  };
  return { ...f, fake, logged, record, invalidated, useCase, jiraEntry, edits: () => fake.edits().edits, reads: () => fake.edits().reads };
}

describe("204 MoveLoggedWorklog: chuyển được", () => {
  it("đổi ngày trên Jira, giữ giờ bắt đầu, số giờ và mô tả; một lần đọc, một lần sửa, không đọc lại; bản đếm ngày thiếu thành cũ", async () => {
    const s = await setup();
    expect(await s.useCase.move(MAI, CMD)).toEqual({ ok: true, outcome: { status: "moved", changed: true, warnings: [] } });
    expect(s.edits()).toEqual([{ issueKey: "SM-1", worklogId: "501", body: { started: "2026-12-28T09:15:00.000+0700" }, asKey: ME.key }]);
    expect(s.reads()).toBe(1);
    expect(s.fake.stats().worklogWrites).toBe(0);
    expect(s.invalidated).toEqual([MAI]);
    expect(await s.jiraEntry()).toMatchObject({ startedAt: "2026-12-28T02:15:00.000Z", timeSpentSeconds: 5400, comment: SECRET_TEXT });
  });

  it("worklog do tool log: bản ghi đã log của đúng người theo ngày mới; người khác cùng id không đổi", async () => {
    const s = await setup();
    s.record(MAI, "501");
    s.record(MAI, "999");
    s.record(AN, "501");
    await s.useCase.move(MAI, CMD);
    expect(s.logged.loggedEntriesOf(MAI).map((r) => [r.jiraWorklogId, r.date, r.started])).toEqual([
      ["501", YESTERDAY, "2026-12-28T09:15:00.000+0700"],
      ["999", TODAY, "2026-12-29T09:15:00.000+0700"],
    ]);
    expect(s.logged.loggedEntriesOf(AN)[0]).toMatchObject({ date: TODAY });
  });

  it("Jira đã ở ngày đích (lần trước tưởng lỗi) → moved, changed false, không sửa thêm, bản ghi vẫn được theo ngày mới", async () => {
    const s = await setup({}, { started: "2026-12-28T09:15:00.000+0700" });
    s.record(MAI, "501");
    expect(await s.useCase.move(MAI, CMD)).toEqual({ ok: true, outcome: { status: "moved", changed: false, warnings: [] } });
    expect(s.edits()).toEqual([]);
    expect(s.logged.loggedEntriesOf(MAI)[0]).toMatchObject({ date: YESTERDAY, started: "2026-12-28T09:15:00.000+0700" });
  });

  it("Jira đổi luôn số giờ hay mô tả → moved kèm cảnh báo", async () => {
    const s = await setup();
    s.fake.setEdits(TOKEN, { steps: [{ ok: true, timeSpentSeconds: 60, comment: "" }] });
    expect(await s.useCase.move(MAI, CMD)).toEqual({ ok: true, outcome: { status: "moved", changed: true, warnings: ["check_time", "check_description"] } });
  });

  it("bản ghi của tool không cập nhật được → vẫn moved, có dòng log", async () => {
    const s = await setup({ logged: { recordMoved: () => { throw new Error("db"); } } });
    expect(await s.useCase.move(MAI, CMD)).toMatchObject({ ok: true, outcome: { status: "moved" } });
    expect(s.lines).toContain(`[jira] WORKLOG_MOVE_NOT_RECORDED by=${MAI}`);
  });
});

describe("204 MoveLoggedWorklog: dừng trước khi sửa, Jira không đổi", () => {
  it.each([
    [{ ...CMD, worklogId: "5/../1" }, { ok: false, error: "invalid_input" }],
    [{ ...CMD, issueKey: "sm-1" }, { ok: false, error: "invalid_input" }],
    [{ ...CMD, toDate: TODAY }, { ok: false, error: "invalid_input" }],
    [{ ...CMD, toDate: "2026-12-30" }, { ok: false, error: "invalid_date" }],
    [{ ...CMD, fromDate: "2026-12-30" }, { ok: false, error: "invalid_date" }],
    [{ ...CMD, toDate: "28/12/2026" }, { ok: false, error: "invalid_date" }],
  ])("%j → %j, không gọi Jira", async (command, expected) => {
    const s = await setup();
    const before = s.fake.stats().myselfCalls;
    expect(await s.useCase.move(MAI, command)).toEqual(expected);
    expect([s.fake.stats().myselfCalls - before, s.reads(), s.edits().length]).toEqual([0, 0, 0]);
  });

  it("worklog của người khác hoặc không có → worklog_not_found (không phân biệt)", async () => {
    const s = await setup();
    expect(await s.useCase.move(MAI, { ...CMD, worklogId: "502" })).toEqual({ ok: false, error: "worklog_not_found" });
    expect(await s.useCase.move(MAI, { ...CMD, worklogId: "777" })).toEqual({ ok: false, error: "worklog_not_found" });
    expect(s.edits()).toEqual([]);
  });

  it("worklog đang ở ngày khác ngày người dùng thấy → worklog_changed kèm ngày; giới hạn người xem → worklog_restricted", async () => {
    const other = await setup({}, { started: "2026-12-25T09:15:00.000+0700" });
    expect(await other.useCase.move(MAI, CMD)).toEqual({ ok: false, error: "worklog_changed", date: "2026-12-25" });
    const restricted = await setup({}, { visibility: { type: "role", value: "Developers" } });
    expect(await restricted.useCase.move(MAI, CMD)).toEqual({ ok: false, error: "worklog_restricted" });
    expect([...other.edits(), ...restricted.edits()]).toEqual([]);
  });

  it("chưa kết nối; token thuộc người khác; token hỏng lúc đọc → không sửa, kết nối cần nhập lại", async () => {
    const s = await setup();
    expect(await s.useCase.move(AN, CMD)).toEqual({ ok: false, error: "not_connected" });
    s.fake.setMyself(TOKEN, { user: { key: "khac.k", name: "khac" } });
    expect(await s.useCase.move(MAI, CMD)).toEqual({ ok: false, error: "needs_reentry", reason: "identity_changed" });
    expect(await s.useCase.move(MAI, CMD)).toEqual({ ok: false, error: "needs_reentry" });
    const t = await setup();
    t.fake.setEdits(TOKEN, { reads: [{ status: 401 }] });
    expect(await t.useCase.move(MAI, CMD)).toEqual({ ok: false, error: "needs_reentry" });
    expect(await t.useCase.move(MAI, CMD)).toEqual({ ok: false, error: "needs_reentry" });
    expect([...s.edits(), ...t.edits()]).toEqual([]);
  });

  it("Jira hỏng lúc kiểm danh tính hay lúc đọc → jira_check_failed", async () => {
    const s = await setup();
    s.fake.setEdits(TOKEN, { reads: [{ status: 503 }] });
    expect(await s.useCase.move(MAI, CMD)).toEqual({ ok: false, error: "jira_check_failed", check: { kind: "http", status: 503 } });
    s.fake.setMyself(TOKEN, { unreachable: "refused" });
    expect(await s.useCase.move(MAI, CMD)).toEqual({ ok: false, error: "jira_check_failed", check: { kind: "unreachable", reason: "refused" } });
    expect(s.edits()).toEqual([]);
  });

  it("hai lần chuyển cùng lúc của một người → lần sau move_in_progress; xong (kể cả lỗi) thì chuyển lại được", async () => {
    const s = await setup();
    s.fake.setEdits(TOKEN, { steps: [{ status: 400 }] });
    const first = s.useCase.move(MAI, CMD);
    expect(await s.useCase.move(MAI, { ...CMD, toDate: "2026-12-27" })).toEqual({ ok: false, error: "move_in_progress" });
    expect(await first).toMatchObject({ ok: true, outcome: { status: "failed" } });
    expect(await s.useCase.move(MAI, CMD)).toMatchObject({ ok: true, outcome: { status: "moved" } });
  });
});

describe("204 MoveLoggedWorklog: lần sửa lỗi", () => {
  it.each([
    [{ status: 400, errorMessages: ["Kỳ này đã khoá"] }, { kind: "rejected", status: 400, messages: ["Kỳ này đã khoá"] }],
    [{ status: 403, errorMessages: ["Không có quyền"] }, { kind: "forbidden", messages: ["Không có quyền"] }],
    [{ status: 404 }, { kind: "not_found" }],
    [{ unreachable: "refused" }, { kind: "unreachable", reason: "refused" }],
  ] as const)("Jira từ chối %j → failed kèm lý do, không đọc lại, không thử lại, không đụng bản ghi", async (step, error) => {
    const s = await setup();
    s.record(MAI, "501");
    s.fake.setEdits(TOKEN, { steps: [step] });
    expect(await s.useCase.move(MAI, CMD)).toEqual({ ok: true, outcome: { status: "failed", error } });
    expect([s.reads(), s.edits().length, s.invalidated]).toEqual([1, 1, []]);
    expect(s.logged.loggedEntriesOf(MAI)[0]).toMatchObject({ date: TODAY });
  });

  it("401 lúc sửa → needs_reentry, kết nối bị đánh dấu", async () => {
    const s = await setup();
    s.fake.setEdits(TOKEN, { steps: [{ status: 401 }] });
    expect(await s.useCase.move(MAI, CMD)).toEqual({ ok: false, error: "needs_reentry" });
    expect(await s.useCase.move(MAI, CMD)).toEqual({ ok: false, error: "needs_reentry" });
    expect(s.edits()).toHaveLength(1);
  });

  it.each([[{ unreachable: "timeout" }], [{ unreachable: "network" }], [{ status: 502 }], [{ notJira: true }], [{ redirect: 302 }]] as const)(
    "%j mà Jira đã sửa rồi → đọc lại một lần, thấy ngày mới → moved",
    async (step) => {
      const s = await setup();
      s.record(MAI, "501");
      s.fake.setEdits(TOKEN, { steps: [{ ...step, applied: true }] });
      expect(await s.useCase.move(MAI, CMD)).toEqual({ ok: true, outcome: { status: "moved", changed: true, warnings: [] } });
      expect([s.reads(), s.edits().length]).toEqual([2, 1]);
      expect(s.logged.loggedEntriesOf(MAI)[0]).toMatchObject({ date: YESTERDAY });
    },
  );

  it("không rõ, đọc lại vẫn ngày cũ → uncertain kèm ngày Jira đang ghi; đọc lại hỏng → jiraDate null; chuyển lại thì xong", async () => {
    const s = await setup();
    s.fake.setEdits(TOKEN, { steps: [{ unreachable: "timeout" }] });
    const error = { kind: "unreachable", reason: "timeout" };
    expect(await s.useCase.move(MAI, CMD)).toEqual({ ok: true, outcome: { status: "uncertain", error, jiraDate: TODAY } });
    expect(s.invalidated).toEqual([MAI]);
    s.fake.setEdits(TOKEN, { reads: [{ ok: true }, { status: 503 }], steps: [{ unreachable: "timeout", applied: true }] });
    expect(await s.useCase.move(MAI, CMD)).toEqual({ ok: true, outcome: { status: "uncertain", error, jiraDate: null } });
    expect(await s.useCase.move(MAI, CMD)).toEqual({ ok: true, outcome: { status: "moved", changed: false, warnings: [] } });
  });

  it("Jira trả 2xx mà ngày không đổi → đọc lại: vẫn cũ thì failed not_applied, không đọc được thì uncertain", async () => {
    const s = await setup();
    s.fake.setEdits(TOKEN, { steps: [{ ok: true, keepStarted: true }] });
    expect(await s.useCase.move(MAI, CMD)).toEqual({ ok: true, outcome: { status: "failed", error: { kind: "not_applied" } } });
    s.fake.setEdits(TOKEN, { reads: [{ ok: true }, { unreachable: "network" }], steps: [{ ok: true, keepStarted: true }] });
    expect(await s.useCase.move(MAI, CMD)).toEqual({ ok: true, outcome: { status: "uncertain", error: { kind: "not_applied" }, jiraDate: null } });
  });

  it("đọc lại bị 401 → uncertain, kết nối cần nhập lại; lưu dấu đó lỗi cũng không che kết quả", async () => {
    const steps = { reads: [{ ok: true }, { status: 401 }], steps: [{ unreachable: "timeout", applied: true }] } as const;
    const expected = { ok: true, outcome: { status: "uncertain", error: { kind: "unreachable", reason: "timeout" }, jiraDate: null } };
    const s = await setup();
    s.fake.setEdits(TOKEN, steps);
    expect(await s.useCase.move(MAI, CMD)).toEqual(expected);
    expect(await s.useCase.move(MAI, CMD)).toEqual({ ok: false, error: "needs_reentry" });
    const t = await setup();
    t.fake.setEdits(TOKEN, steps);
    const real = new JiraCredentials(t.deps);
    const credentials = { forUser: real.forUser.bind(real), reportIdentity: real.reportIdentity.bind(real), reportUnauthorized: () => { throw new Error("db"); } };
    const useCase = new MoveLoggedWorklog({ credentials, gateway: t.fake, logged: t.logged, shortDays: { invalidate: () => {} }, clock: t.clock, log: (l) => t.lines.push(l), elapsedMs: () => 0 });
    expect(await useCase.move(MAI, CMD)).toEqual(expected);
  });

  it("cổng Jira ném lỗi → coi như không rõ, không lộ message", async () => {
    const s = await setup();
    const gateway: Pick<JiraGateway, "whoAmI" | "readWorklog" | "updateWorklogStarted"> = {
      whoAmI: (u, a, o) => s.fake.whoAmI(u, a, o),
      readWorklog: (u, a, k, id, o) => s.fake.readWorklog(u, a, k, id, o),
      updateWorklogStarted: () => Promise.reject(new Error(`${URL} ${TOKEN}`)),
    };
    const t = new MoveLoggedWorklog({ credentials: new JiraCredentials(s.deps), gateway, logged: s.logged, shortDays: { invalidate: () => {} }, clock: s.clock, log: (l) => s.lines.push(l), elapsedMs: () => 0 });
    expect(await t.move(MAI, CMD)).toEqual({ ok: true, outcome: { status: "uncertain", error: { kind: "unreachable", reason: "network" }, jiraDate: TODAY } });
    expect(s.lines).toHaveLength(1);
    for (const secret of [URL, TOKEN]) expect(s.lines[0]).not.toContain(secret);
  });
});

describe("204 dòng log [jira] WORKLOG_MOVE", () => {
  it("chỉ mã và số đếm: không ticket, worklog id, ngày, mô tả, câu lỗi Jira, địa chỉ, token", async () => {
    const s = await setup();
    s.fake.setEdits(TOKEN, { reads: [{ status: 503 }], steps: [{ status: 400, errorMessages: ["Kỳ này đã khoá"] }, { unreachable: "timeout", applied: true }] });
    for (let i = 0; i < 3; i++) await s.useCase.move(MAI, CMD);
    expect(s.lines).toEqual([
      "[jira] WORKLOG_MOVE by=7 result=refused read=http status=503",
      "[jira] WORKLOG_MOVE by=7 result=failed write=rejected status=400 readBack=- verify=0 ms=0",
      "[jira] WORKLOG_MOVE by=7 result=moved write=unreachable reason=timeout readBack=ok verify=0 ms=0",
    ]);
    for (const secret of ["SM-1", "501", "2026-12", SECRET_TEXT, "Kỳ này", URL, TOKEN, ME.key]) expect(s.lines.join("\n")).not.toContain(secret);
  });
});
