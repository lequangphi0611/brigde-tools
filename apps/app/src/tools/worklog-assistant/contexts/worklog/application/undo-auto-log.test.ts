import { beforeEach, describe, expect, it } from "vitest";
import { AesGcmSecretCipher } from "../../../../../shared/infrastructure/secrets/aes-gcm-secret-cipher.ts";
import { InMemoryMasterKeyStore } from "../../../../../shared/infrastructure/secrets/in-memory-master-key-store.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { FakeJiraGateway, type FakeJiraEditsScript, type FakeJiraWriteStep } from "../../../test-harness/fake-jira-gateway.ts";
import { isCleanLine, autoLogLinesOf } from "../domain/auto-log-plan.ts";
import type { VnDate } from "../domain/vn-date.ts";
import type { AiOrigin, DraftEntryWrite, DraftRuleSet } from "../domain/worklog-draft.ts";
import { SqliteAutoLogRunRepository } from "../infrastructure/sqlite-auto-log-run-repository.ts";
import { SqliteDraftRepository } from "../infrastructure/sqlite-draft-repository.ts";
import { SqliteEditExampleRepository } from "../infrastructure/sqlite-edit-example-repository.ts";
import { SqliteLoggedWorklogRepository } from "../infrastructure/sqlite-logged-worklog-repository.ts";
import { jiraConnectionFixture } from "../infrastructure/testing/jira-connection-fixture.ts";
import { AutoLogResults } from "./auto-log-results.ts";
import { ConfirmNotLogged } from "./confirm-not-logged.ts";
import { DraftBatchWriter, type LoggableEntry } from "./draft-batch-writer.ts";
import { DeleteJiraToken, SaveJiraToken } from "./jira-connection.ts";
import { JiraCredentials } from "./jira-credentials.ts";
import { LogBatchGate } from "./log-batch-gate.ts";
import { LogDraftBatch } from "./log-draft-batch.ts";
import { MoveLoggedWorklog } from "./move-logged-worklog.ts";
import { SaveDraftDay } from "./save-draft-day.ts";
import { UndoAutoLog, type UndoAutoLogDeps } from "./undo-auto-log.ts";

const MAI = 7;
const PAT = "e2e-pat-mai-0123456789abcdefWXYZ";
const ME = { key: "mai.k", name: "mai.jira-zq", displayName: "Mai" };
const D = (s: string) => s as VnDate;
const MON = D("2026-12-28");
const TUE = D("2026-12-29");
const RULES: DraftRuleSet = { ruleSetId: 3, version: 2, instruction: "", rows: [{ project: "Sao Mai", kind: "B", defaultLogTicket: "SM-1", workTypeTickets: [{ workType: "họp", ticket: "SM-2" }], signals: { jiraPrefixes: [], repos: [], keywords: [] } }] };
const NOW = "2026-12-30T03:00:00.000Z";
const ORIGIN: AiOrigin = { userText: "sửa form 1h", aiEntry: { date: TUE, logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "Sửa form" }, ruleSetId: 3, ruleVersion: 2, model: "m", at: "2026-12-29T07:00:00.000Z" };

type Over = { [K in "logged" | "drafts" | "gateway"]?: Partial<UndoAutoLogDeps[K]> } & Partial<Pick<UndoAutoLogDeps, "elapsedMs">>;

/** 10:00 thứ Tư 30/12/2026 giờ VN; mai đã kết nối Jira, Jira trống. */
async function setup() {
  const masterKeys = new InMemoryMasterKeyStore();
  const f = jiraConnectionFixture({ masterKeys, cipher: new AesGcmSecretCipher(masterKeys) });
  f.setJiraUrl("https://jira.e2e.test");
  f.clock.set(NOW);
  const jira = new FakeJiraGateway();
  jira.setMyself(PAT, { user: ME });
  jira.setWorklogs(PAT, { issues: ["SM-1", "SM-2"].map((key) => ({ key, summary: key, worklogs: [] })) });
  const saved = await new SaveJiraToken({ ...f.deps, gateway: jira }).save(MAI, PAT);
  if (!saved.ok) throw new Error(JSON.stringify(saved));
  const log = (l: string) => f.lines.push(l);
  const credentials = new JiraCredentials(f.deps);
  const drafts = new SqliteDraftRepository(f.db);
  const logged = new SqliteLoggedWorklogRepository(f.db);
  const examples = new SqliteEditExampleRepository(f.db);
  const runs = new SqliteAutoLogRunRepository(f.db);
  const unitOfWork = new SqliteUnitOfWork(f.db);
  const gate = new LogBatchGate();
  const invalidated: number[] = [];
  const shortDays = { invalidate: (u: number) => void invalidated.push(u) };
  const writer = new DraftBatchWriter({ credentials, gateway: jira, drafts, logged, examples, ruleVersions: { of: () => RULES }, shortDays, unitOfWork, clock: f.clock, log, elapsedMs: () => 0 });
  const results = new AutoLogResults({ runs, logged, unitOfWork, clock: f.clock });
  const entries = (date: VnDate = TUE) => drafts.entriesOfDates(MAI, [date]);
  const versionOf = (date: VnDate = TUE) => drafts.versionsOf(MAI, [date]).get(date) ?? 0;
  const row = (over: Partial<DraftEntryWrite> = {}): DraftEntryWrite => ({ id: null, date: TUE, position: 0, logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "Sửa form", ticketSource: "rules", aiOrigin: null, dateGuessed: false, held: false, uncertain: false, ...over });
  const seed = (rows: readonly Partial<DraftEntryWrite>[], date: VnDate = TUE) =>
    drafts.writeDays(MAI, [{ date, version: versionOf(date) + 1, entries: [...entries(date), ...rows.map((r, i) => row({ date, position: i, ...r }))] }], "2026-12-29T07:00:00.000Z")[0]!;
  /** Một lần tự log của ngày 29/12 đã xong, ghi bằng đường ghi thật; trả id của kết quả. */
  const autoLogged = async (rows: readonly Partial<DraftEntryWrite>[], opts: { steps?: readonly FakeJiraWriteStep[] } = {}): Promise<number> => {
    const ids = new Set(seed(rows).slice(-rows.length));
    const lines = entries().filter((e) => ids.has(e.id)) as LoggableEntry[];
    jira.setWrites(PAT, { steps: opts.steps ?? [] });
    runs.claim(MAI, TUE, NOW, NOW);
    const run = runs.of(MAI, TUE)!;
    runs.start(run.id, NOW);
    const credential = credentials.forUser(MAI);
    if (!credential.ok) throw new Error(credential.reason);
    const batch = await writer.write({ trigger: "scheduled", credential, identity: ME, lines, dates: [TUE], versions: new Map([[TUE, versionOf()]]), ruleSet: RULES, starts: undefined, onStarted: (id) => runs.attachBatch(run.id, id, lines.length) });
    const done = batch.results.filter((r) => r.status === "logged").length;
    runs.finish(run.id, { outcome: "logged", stopped: null, loggedLines: done, loggedMinutes: done * 60, leftLines: 0, uncertainLines: 0, checkLines: 0, guessedLines: 0, missingMinutes: null }, [], NOW);
    f.lines.length = 0;
    invalidated.length = 0;
    return run.id;
  };
  const undoWith = (over: Over = {}) => {
    const bind = <T extends object>(target: T, extra: Partial<T> | undefined): T => (extra === undefined ? target : new Proxy(target, { get: (t, k) => (k in extra ? Reflect.get(extra, k) : typeof Reflect.get(t, k) === "function" ? (Reflect.get(t, k) as (...a: unknown[]) => unknown).bind(t) : Reflect.get(t, k)) }));
    return new UndoAutoLog({ runs, logged: bind(logged, over.logged as never), drafts: bind(drafts, over.drafts as never), examples, credentials, gateway: bind(jira, over.gateway as never), gate, shortDays, unitOfWork, clock: f.clock, log, elapsedMs: over.elapsedMs ?? (() => 0) });
  };
  const undo = async (id: number, over: Over = {}) => {
    const r = await undoWith(over).undo(MAI, id);
    if (!r.ok) throw new Error(r.error);
    return r.undo;
  };
  /** Worklog của mai đang có trên Jira giả: [ticket, ngày bắt đầu, phút]. */
  const onJira = async () => {
    const r = await jira.listWorklogs("https://jira.e2e.test" as never, PAT as never, { from: "2026-12-01", to: "2026-12-31" } as never, { timeoutMs: 1 });
    if (r.kind !== "ok") throw new Error(r.kind);
    return r.worklogs.map((w) => [w.issueKey, w.id]);
  };
  const editOnJira = (over: Record<string, unknown>) => {
    const w = logged.loggedEntriesOf(MAI)[0]!;
    jira.setWorklogs(PAT, { issues: [{ key: "SM-1", summary: "SM-1", worklogs: [{ id: w.jiraWorklogId, author: { key: ME.key, name: ME.name }, started: w.started, timeSpentSeconds: w.timeSpentSeconds, comment: w.comment, ...over }] }, { key: "SM-2", summary: "SM-2", worklogs: [] }] });
  };
  const script = (s: FakeJiraEditsScript) => jira.setEdits(PAT, s);
  return {
    ...f, jira, credentials, drafts, logged, examples, runs, unitOfWork, gate, invalidated, writer, results, entries, versionOf, seed, autoLogged, undo, undoWith, onJira, editOnJira, script,
    disconnect: () => new DeleteJiraToken(f.deps).delete(MAI),
    day: () => {
      const r = results.ofDay(MAI, TUE);
      if (!r.ok) throw new Error(r.error);
      return r.result;
    },
    logByHand: (id: number) => new LogDraftBatch({ credentials, gateway: jira, drafts, rules: { current: () => RULES }, gate, writer, unitOfWork, clock: f.clock }).log(MAI, { days: [{ date: TUE, version: versionOf() }], entryIds: [id] }),
    move: (worklogId: string, to: string) => new MoveLoggedWorklog({ credentials, gateway: jira, logged, shortDays, clock: f.clock, log }).move(MAI, { worklogId, issueKey: "SM-1", fromDate: TUE, toDate: to }),
    save: (baseVersion: number, list: []) => new SaveDraftDay({ drafts, rules: { current: () => RULES }, unitOfWork, clock: f.clock, batchGate: gate }).save(MAI, TUE, { baseVersion, entries: list }),
  };
}

let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
});
const statuses = (r: { results: readonly { status: string; reason?: string }[] }) => r.results.map((x) => (x.reason === undefined ? x.status : `${x.status}:${x.reason}`));
const TWO = [{}, { logTicket: "SM-2", durationMinutes: 30, description: "Họp" }];

describe("207 AC-1, AC-2: hoàn tác hết", () => {
  it("xoá đúng các worklog lần đó tạo, dòng về cuối nháp y nội dung cũ, giữ lại; worklog khác còn nguyên", async () => {
    const id = await s.autoLogged([{ workRef: "PR 12", aiOrigin: ORIGIN, durationMinutes: 90 }, TWO[1]!]);
    const [kept] = s.seed([{ description: "dòng có sẵn" }]);
    const byHand = s.seed([{ description: "log tay", durationMinutes: 15 }])[1]!;
    expect((await s.logByHand(byHand)).ok).toBe(true);
    expect((await s.onJira()).length).toBe(3);
    const before = s.versionOf();
    s.invalidated.length = 0;

    const r = await s.undo(id);
    expect(r).toMatchObject({
      stopped: null,
      results: [
        { issueKey: "SM-1", date: TUE, minutes: 90, description: "Sửa form", issueUrl: "https://jira.e2e.test/browse/SM-1", status: "undone" },
        { issueKey: "SM-2", date: TUE, minutes: 30, description: "Họp", status: "undone" },
      ],
      days: [{ date: TUE, version: s.versionOf() }],
      result: { id, loggedLines: 2, undo: { available: false, undoneLines: 2, undoneMinutes: 120, uncertainLines: 0, openLines: 0 } },
    });
    expect(s.versionOf()).toBeGreaterThan(before);
    expect(s.jira.deletes().map((d) => [d.issueKey, d.asKey])).toEqual([["SM-1", ME.key], ["SM-2", ME.key]]);
    expect(await s.onJira()).toEqual([["SM-1", "700003"]]);
    expect(s.entries().map(({ id: entryId, position: _p, ...e }) => ({ ...e, first: entryId === kept }))).toEqual([
      { first: true, date: TUE, logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "dòng có sẵn", ticketSource: "rules", aiOrigin: null, dateGuessed: false, held: false, uncertain: false },
      { first: false, date: TUE, logTicket: "SM-1", workRef: "PR 12", durationMinutes: 90, description: "Sửa form", ticketSource: "rules", aiOrigin: ORIGIN, dateGuessed: false, held: true, uncertain: false },
      { first: false, date: TUE, logTicket: "SM-2", workRef: null, durationMinutes: 30, description: "Họp", ticketSource: "rules", aiOrigin: null, dateGuessed: false, held: true, uncertain: false },
    ]);
    expect(s.invalidated).toEqual([MAI]);
    expect(s.gate.isRunning(MAI)).toBe(false);
  });

  it("dòng về nháp không phải dòng sạch, nên không lịch nào tự log lại", async () => {
    await s.undo(await s.autoLogged([{}]));
    const lines = autoLogLinesOf(s.entries(), { today: D("2026-12-30"), ruleSet: RULES, jira: { worklogs: [], toolComments: new Map(), tickets: new Map([["SM-1", "ok"]]) } });
    expect(lines.map((l) => [isCleanLine(l), l.reasons])).toEqual([[false, ["held"]]]);
  });

  it("banner đóng ở mọi máy, trang ngày vẫn giữ kết quả kèm số đã hoàn tác; làm lại lần nữa → nothing_to_undo", async () => {
    const id = await s.autoLogged(TWO);
    expect(s.results.unseen(MAI)).toMatchObject([{ id, undo: { available: true, undoneLines: 0, undoneMinutes: 0, uncertainLines: 0, openLines: 2 } }]);
    await s.undo(id);
    expect(s.results.unseen(MAI)).toEqual([]);
    expect(s.day()).toMatchObject({ outcome: "logged", loggedLines: 2, undo: { available: false, undoneLines: 2, undoneMinutes: 90 } });
    expect(await s.undoWith().undo(MAI, id)).toEqual({ ok: false, error: "nothing_to_undo" });
    expect(s.jira.deletes()).toHaveLength(2);
  });

  it("tab khác còn giữ bản nháp cũ thì lưu bị từ chối, dòng vừa trả về không mất", async () => {
    const id = await s.autoLogged([{}]);
    const stale = s.versionOf();
    await s.undo(id);
    expect(s.save(stale, [])).toMatchObject({ ok: false, error: "version_conflict" });
    expect(s.entries()).toHaveLength(1);
  });

  it("ví dụ sửa sinh ra từ dòng đã hoàn tác bị bỏ, ví dụ khác giữ", async () => {
    const id = await s.autoLogged([{ aiOrigin: ORIGIN, durationMinutes: 90 }]);
    const keep = s.seed([{ aiOrigin: ORIGIN, durationMinutes: 45 }]).at(-1)!;
    await s.logByHand(keep);
    expect(s.examples.countOf(MAI)).toBe(2);
    await s.undo(id);
    expect(s.examples.listForRuleSet(MAI, 3).map((e) => e.logged.durationMinutes)).toEqual([45]);
  });

  it("worklog đã chuyển ngày trong tool (204) → vẫn hoàn tác, dòng về nháp của ngày mới", async () => {
    const id = await s.autoLogged([{}]);
    expect(await s.move("700001", MON)).toMatchObject({ ok: true, outcome: { status: "moved" } });
    expect(await s.undo(id)).toMatchObject({ results: [{ date: MON, status: "undone" }], days: [{ date: MON, version: 2 }] });
    expect([s.entries(TUE), s.entries(MON).length, await s.onJira()]).toEqual([[], 1, []]);
  });
});

describe("207 AC-3, AC-4: không xoá thứ tool không chắc là của lần tự log", () => {
  it.each([
    ["số giờ", { timeSpentSeconds: 7200 }],
    ["mô tả", { comment: "Sửa form và viết test" }],
    ["ngày", { started: "2026-12-28T09:00:00.000+0700" }],
    ["tác giả", { author: { key: "an.k", name: "an" } }],
    ["giới hạn người xem", { visibility: { type: "role", value: "Developers" } }],
  ])("đã đổi %s trên Jira → ở lại Jira, nháp không đổi, không gửi lệnh xoá", async (_what, over) => {
    const id = await s.autoLogged([{}]);
    s.editOnJira(over);
    const version = s.versionOf();
    const r = await s.undo(id);
    expect([statuses(r), r.days, s.jira.deletes(), s.entries(), s.versionOf()]).toEqual([["kept:changed"], [], [], [], version]);
    expect(r.result?.undo).toEqual({ available: true, undoneLines: 0, undoneMinutes: 0, uncertainLines: 0, openLines: 1 });
    expect([s.invalidated, s.results.unseen(MAI).length]).toEqual([[], 1]);
  });

  it("đã xoá trên Jira từ trước → gone, không thêm dòng vào nháp; dòng khác vẫn hoàn tác", async () => {
    const id = await s.autoLogged(TWO);
    s.jira.setWorklogs(PAT, { issues: [{ key: "SM-1", summary: "SM-1", worklogs: [] }, { key: "SM-2", summary: "SM-2", worklogs: [{ id: "700002", author: ME, started: s.logged.loggedEntriesOf(MAI)[1]!.started, timeSpentSeconds: 1800, comment: "Họp" }] }] });
    expect(statuses(await s.undo(id))).toEqual(["kept:gone", "undone"]);
    expect(s.entries().map((e) => e.logTicket)).toEqual(["SM-2"]);
  });

  it("nháp ngày đó đã đủ 30 dòng → draft_full, không đụng tới Jira", async () => {
    const id = await s.autoLogged([{}]);
    s.seed(Array.from({ length: 30 }, (_, i) => ({ description: `d${i}` })));
    expect(statuses(await s.undo(id))).toEqual(["kept:draft_full"]);
    expect([s.jira.edits().reads, s.jira.deletes().length, s.entries().length]).toEqual([0, 0, 30]);
  });
});

describe("207 AC-5, AC-6: Jira từ chối, mất kết nối", () => {
  it("Jira từ chối một worklog → còn trên Jira, dòng không ở nháp, dòng sau vẫn chạy; thử lại được", async () => {
    const id = await s.autoLogged(TWO);
    s.script({ deletes: [{ status: 403, errorMessages: ["Kỳ đã khoá"] }] });
    const r = await s.undo(id);
    expect(r).toMatchObject({ stopped: null, results: [{ status: "failed", error: { kind: "forbidden", messages: ["Kỳ đã khoá"] } }, { status: "undone" }], result: { undo: { available: true, undoneLines: 1 } } });
    expect(s.entries().map((e) => e.logTicket)).toEqual(["SM-2"]);
    expect(r.days).toEqual([{ date: TUE, version: s.versionOf() }]);
    expect(statuses(await s.undo(id))).toEqual(["undone"]);
    expect(s.entries().map((e) => [e.logTicket, e.held, e.uncertain])).toEqual([["SM-2", true, false], ["SM-1", true, false]]);
  });

  it("mất trả lời mà Jira đã xoá: đọc lại không thấy, ticket còn xem được → undone, đi tiếp", async () => {
    const id = await s.autoLogged(TWO);
    s.script({ deletes: [{ unreachable: "timeout", applied: true }] });
    expect(statuses(await s.undo(id))).toEqual(["undone", "undone"]);
    expect(s.entries().every((e) => !e.uncertain)).toBe(true);
  });

  it.each([
    ["đọc lại vẫn thấy", { deletes: [{ unreachable: "timeout" }] }],
    ["không đọc lại được", { deletes: [{ status: 502 }], reads: [{ ok: true }, { unreachable: "network" }] }],
  ] as const)("chưa rõ (%s) → dòng ở nháp mang dấu chưa rõ, dừng, không gửi lại lệnh", async (_what, script) => {
    const id = await s.autoLogged(TWO);
    s.script(script);
    const r = await s.undo(id);
    expect([statuses(r), r.stopped, s.jira.deletes().length]).toEqual([["uncertain", "not_attempted"], "uncertain", 1]);
    expect(s.entries().map((e) => [e.logTicket, e.held, e.uncertain])).toEqual([["SM-1", true, true]]);
    expect(r.result?.undo).toEqual({ available: true, undoneLines: 0, undoneMinutes: 0, uncertainLines: 1, openLines: 2 });
    expect(s.invalidated).toEqual([MAI]);
  });

  it("không đọc lại được vì ticket không còn xem được → không dám nói đã xoá", async () => {
    const id = await s.autoLogged([{}]);
    s.script({ deletes: [{ unreachable: "timeout", applied: true }] });
    s.jira.setIssueRead(PAT, { key: "SM-1", status: 404 });
    expect(statuses(await s.undo(id))).toEqual(["uncertain"]);
    expect(s.entries()).toMatchObject([{ uncertain: true }]);
  });

  it("lệnh xoá trả 404 mà đọc lại vẫn thấy → Jira không cho xoá: failed, dòng rời nháp", async () => {
    const id = await s.autoLogged(TWO);
    s.script({ deletes: [{ status: 404 }] });
    expect(await s.undo(id)).toMatchObject({ stopped: null, results: [{ status: "failed", error: { kind: "not_found" } }, { status: "undone" }] });
    expect(s.entries().map((e) => e.logTicket)).toEqual(["SM-2"]);
  });

  it("Jira báo từ chối mà thật ra đã xoá (vd. proxy trả 408, 403) → đọc lại thấy mất nên là undone, giờ công không biến mất ở cả hai nơi", async () => {
    for (const status of [408, 403, 400]) {
      s = await setup();
      const id = await s.autoLogged([{}]);
      s.script({ deletes: [{ status, applied: true }] });
      expect(statuses(await s.undo(id)), String(status)).toEqual(["undone"]);
      expect([await s.onJira(), s.entries().map((e) => e.uncertain)]).toEqual([[], [false]]);
    }
  });

  it("Jira từ chối, đọc lại hỏng → chưa rõ, dòng ở lại nháp; lỗi không câu nào của Jira thì không có khoá messages", async () => {
    const id = await s.autoLogged([{}]);
    s.script({ deletes: [{ status: 403 }, { status: 403 }], reads: [{ ok: true }, { status: 503 }] });
    expect(await s.undo(id)).toMatchObject({ stopped: "uncertain", results: [{ status: "uncertain" }] });
    expect(s.entries()).toMatchObject([{ uncertain: true, held: true }]);
    s = await setup();
    const other = await s.autoLogged([{}]);
    s.script({ deletes: [{ status: 403 }] });
    expect((await s.undo(other)).results[0]?.error).toEqual({ kind: "forbidden" });
  });

  it("dòng chưa rõ đã bị gộp thêm giờ của dòng khác → worklog vẫn hoàn tác xong nhưng dấu chưa rõ ở lại", async () => {
    const id = await s.autoLogged([{}]);
    s.script({ deletes: [{ unreachable: "timeout" }] });
    await s.undo(id);
    const [entry] = s.entries();
    s.drafts.writeDays(MAI, [{ date: TUE, version: s.versionOf() + 1, entries: [{ ...entry!, durationMinutes: 90 }] }], NOW);
    const r = await s.undo(id);
    expect([statuses(r), r.result?.undo?.available, await s.onJira()]).toEqual([["undone"], false, []]);
    expect(s.entries()).toMatchObject([{ id: entry!.id, durationMinutes: 90, uncertain: true, held: true }]);
  });

  it("worklog bị tool chuyển ngày ở tab khác trong lúc hoàn tác dòng trước → vẫn hoàn tác, dòng về ngày mới", async () => {
    const id = await s.autoLogged([{}, { description: "Việc hai" }]);
    let moved = false;
    const r = await s.undo(id, {
      gateway: {
        deleteWorklog: async (...args) => {
          if (!moved) moved = (await s.move("700002", MON)).ok;
          return s.jira.deleteWorklog(...args);
        },
      },
    });
    expect(r).toMatchObject({ results: [{ date: TUE, status: "undone" }, { date: MON, status: "undone" }], days: [{ date: MON }, { date: TUE }] });
    expect([s.entries(MON).map((e) => e.description), await s.onJira()]).toEqual([["Việc hai"], []]);
  });

  it("chưa rõ rồi hoàn tác lại: Jira không còn thì bỏ dấu ở đúng dòng đó, không thêm dòng; còn thì xoá lại", async () => {
    const id = await s.autoLogged([{}]);
    s.script({ deletes: [{ unreachable: "timeout" }] });
    await s.undo(id);
    const [entry] = s.entries();
    const seen = s.versionOf(); // tab khác đang thấy dấu chưa rõ ở phiên bản này
    s.jira.setWorklogs(PAT, { issues: [{ key: "SM-1", summary: "SM-1", worklogs: [] }] });
    expect(await s.undo(id)).toMatchObject({ results: [{ status: "undone" }], days: [{ date: TUE, version: seen + 1 }] });
    expect(s.save(seen, [])).toMatchObject({ ok: false, error: "version_conflict" });
    expect([s.entries().map((e) => [e.id, e.uncertain, e.held]), s.jira.deletes().length]).toEqual([[[entry!.id, false, true]], 1]);
  });

  it("chưa rõ, Jira vẫn còn → hoàn tác lại gửi lệnh xoá lần nữa, dùng lại dòng nháp; bị từ chối thì dòng đó vẫn ở nháp", async () => {
    const id = await s.autoLogged([{}]);
    s.script({ deletes: [{ unreachable: "timeout" }, { status: 403 }] });
    await s.undo(id);
    expect(statuses(await s.undo(id))).toEqual(["failed"]);
    expect(s.entries()).toMatchObject([{ uncertain: true }]);
    expect(statuses(await s.undo(id))).toEqual(["undone"]);
    expect([s.entries().map((e) => e.uncertain), await s.onJira(), s.jira.deletes().length]).toEqual([[false], [], 3]);
  });

  it("dòng chưa rõ đã được người dùng tự quyết thì hoàn tác không đụng tới nữa", async () => {
    const unsure = async () => {
      s = await setup();
      const id = await s.autoLogged([{}]);
      s.script({ deletes: [{ unreachable: "timeout" }] });
      await s.undo(id);
      return { id, entry: s.entries()[0]!.id };
    };
    const closed = async (id: number) => {
      expect(await s.undoWith().undo(MAI, id)).toEqual({ ok: false, error: "nothing_to_undo" });
      expect(s.day()?.undo).toEqual({ available: false, undoneLines: 0, undoneMinutes: 0, uncertainLines: 0, openLines: 0 });
    };
    const a = await unsure();
    new ConfirmNotLogged({ drafts: s.drafts, unitOfWork: s.unitOfWork, clock: s.clock, batchGate: s.gate }).confirm(MAI, { date: TUE, entryIds: [a.entry] });
    await closed(a.id);
    const b = await unsure();
    s.drafts.deleteEntry(MAI, b.entry, 9, NOW);
    await closed(b.id);
    // Log tay lại dòng đó mà cũng chưa rõ: dấu trên dòng giờ là của lần log tay, hoàn tác không được bỏ.
    const c = await unsure();
    s.jira.setWrites(PAT, { steps: [{ unreachable: "timeout" }] });
    expect(await s.logByHand(c.entry)).toMatchObject({ ok: true, result: { results: [{ status: "uncertain" }] } });
    await closed(c.id);
    expect(s.entries()).toMatchObject([{ uncertain: true }]);
  });

  it("tự quyết dòng chưa rõ khi chưa dòng nào hoàn tác → openLines cho biết chỉ còn một dòng để thử", async () => {
    const id = await s.autoLogged(TWO);
    s.script({ deletes: [{ unreachable: "timeout" }] });
    await s.undo(id);
    new ConfirmNotLogged({ drafts: s.drafts, unitOfWork: s.unitOfWork, clock: s.clock, batchGate: s.gate }).confirm(MAI, { date: TUE, entryIds: [s.entries()[0]!.id] });
    expect(s.day()).toMatchObject({ loggedLines: 2, undo: { available: true, undoneLines: 0, uncertainLines: 0, openLines: 1 } });
  });

  it("không đọc được worklog trước khi xoá → không gửi gì, dừng; 403 thì chỉ bỏ qua dòng đó", async () => {
    const id = await s.autoLogged(TWO);
    s.script({ reads: [{ status: 503 }] });
    expect(await s.undo(id)).toMatchObject({ stopped: "unreachable", results: [{ status: "failed", error: { kind: "http", status: 503 } }, { status: "not_attempted" }] });
    expect([s.jira.deletes(), s.entries(), s.invalidated]).toEqual([[], [], []]);
    s.script({ reads: [{ status: 403 }] });
    expect(statuses(await s.undo(id))).toEqual(["failed", "undone"]);
  });

  it("token hỏng lúc đọc hoặc lúc xoá → dừng, kết nối cần nhập lại, worklog còn, dòng không ở nháp", async () => {
    for (const script of [{ reads: [{ status: 401 }] }, { deletes: [{ status: 401 }] }] as const) {
      s = await setup();
      const id = await s.autoLogged(TWO);
      s.script(script);
      expect(await s.undo(id)).toMatchObject({ stopped: "unauthorized", results: [{ status: "failed", error: { kind: "unauthorized" } }, { status: "not_attempted" }] });
      expect([s.entries(), (await s.onJira()).length]).toEqual([[], 2]);
      expect(s.credentials.forUser(MAI)).toEqual({ ok: false, reason: "needs_reentry" });
    }
  });

  it("gần hết hạn tổng thì không bắt đầu dòng mới", async () => {
    const id = await s.autoLogged(TWO);
    let calls = 0;
    // Lần đọc đồng hồ thứ 5 trở đi (sau dòng đầu): đã trôi 101 giây.
    expect(await s.undo(id, { elapsedMs: () => ((calls += 1) >= 5 ? 101_000 : 0) })).toMatchObject({ stopped: "deadline", results: [{ status: "undone" }, { status: "not_attempted" }] });
  });
});

describe("207 AC-7: app tắt hay lưu lỗi giữa chừng không mất giờ công, không log trùng", () => {
  it("trước lệnh xoá, dòng đã nằm ở nháp với dấu chưa rõ và dấu giữ", async () => {
    const id = await s.autoLogged([{}]);
    let seen: unknown;
    await s.undo(id, { gateway: { deleteWorklog: async () => ((seen = s.entries().map((e) => [e.uncertain, e.held])), { kind: "unreachable", reason: "refused" }) } });
    expect(seen).toEqual([[true, true]]);
    expect(s.entries()).toEqual([]);
  });

  it("tiến trình chết ngay lúc đang xoá → lần sau vẫn thấy chưa rõ và hoàn tác tiếp được", async () => {
    const id = await s.autoLogged([{}]);
    let deleting: (() => void) | undefined;
    void s.undoWith({ gateway: { deleteWorklog: () => new Promise(() => deleting?.()) } }).undo(MAI, id);
    await new Promise<void>((r) => (deleting = r));
    s.gate.clear(); // khởi động lại: cổng trong bộ nhớ rỗng
    expect(s.day()?.undo).toMatchObject({ available: true, uncertainLines: 1 });
    expect(statuses(await s.undo(id))).toEqual(["undone"]);
    expect(s.entries().map((e) => [e.uncertain, e.held])).toEqual([[false, true]]);
  });

  it("không lưu được trước khi xoá → không gửi lệnh xoá", async () => {
    const id = await s.autoLogged(TWO);
    const r = await s.undo(id, { logged: { startUndo: () => { throw new Error("db"); } } });
    expect([statuses(r), r.stopped, s.jira.deletes(), s.entries()]).toEqual([["not_attempted", "not_attempted"], "storage", [], []]);
  });

  it("Jira đã xoá mà không lưu được → uncertain, dòng vẫn ở nháp; Jira từ chối mà không lưu được → cũng vậy", async () => {
    for (const [script, over] of [
      [{}, { logged: { finishUndo: () => { throw new Error("db"); } } }],
      [{ deletes: [{ status: 403 }] }, { logged: { cancelUndo: () => { throw new Error("db"); } } }],
    ] as const) {
      s = await setup();
      const id = await s.autoLogged(TWO);
      s.script(script);
      expect(await s.undo(id, over)).toMatchObject({ stopped: "storage", results: [{ status: "uncertain", error: { kind: "storage" } }, { status: "not_attempted" }] });
      expect(s.entries()).toMatchObject([{ uncertain: true, held: true }]);
    }
  });
});

describe("207 AC-8, AC-9: chặn trước khi tới Jira, đúng người, không lộ dữ liệu", () => {
  it("kết quả của người khác, id lạ, lần chưa xong hay chưa ghi gì → result_not_found", async () => {
    const id = await s.autoLogged([{}]);
    const notFound = { ok: false, error: "result_not_found" };
    expect(await s.undoWith().undo(8, id)).toEqual(notFound);
    expect(await s.undoWith().undo(MAI, 999)).toEqual(notFound);
    s.runs.claim(MAI, MON, NOW, NOW);
    expect(await s.undoWith().undo(MAI, s.runs.of(MAI, MON)!.id)).toEqual(notFound);
    expect(s.jira.edits().reads).toBe(0);
  });

  it("quá 7 ngày → undo_expired và hết nút; đang log → batch_in_progress", async () => {
    const id = await s.autoLogged([{}]);
    s.gate.tryEnter(MAI);
    expect(await s.undoWith().undo(MAI, id)).toEqual({ ok: false, error: "batch_in_progress" });
    expect(s.gate.isRunning(MAI)).toBe(true);
    s.gate.leave(MAI);
    s.clock.set("2027-01-06T03:00:00.000Z");
    expect(s.day()?.undo?.available).toBe(true);
    s.clock.set("2027-01-06T03:00:01.000Z");
    expect(s.day()?.undo?.available).toBe(false);
    expect(await s.undoWith().undo(MAI, id)).toEqual({ ok: false, error: "undo_expired" });
    expect(s.gate.isRunning(MAI)).toBe(false);
  });

  it("chưa kết nối, token của tài khoản khác, Jira không trả lời lúc kiểm danh tính → không xoá gì", async () => {
    const id = await s.autoLogged([{}]);
    s.jira.setMyself(PAT, { unreachable: "timeout" });
    expect(await s.undoWith().undo(MAI, id)).toMatchObject({ ok: false, error: "jira_check_failed", check: { kind: "unreachable" } });
    s.jira.setMyself(PAT, { user: { key: "an.k", name: "an" } });
    expect(await s.undoWith().undo(MAI, id)).toEqual({ ok: false, error: "needs_reentry", reason: "identity_changed" });
    s.disconnect();
    expect(await s.undoWith().undo(MAI, id)).toEqual({ ok: false, error: "not_connected" });
    expect([s.jira.edits().reads, s.jira.deletes(), s.entries()]).toEqual([0, [], []]);
  });

  it("lần không log dòng nào thì không có phần hoàn tác", async () => {
    s.runs.claim(MAI, TUE, NOW, NOW);
    s.runs.finish(1, { outcome: "below_threshold", stopped: null, loggedLines: 0, loggedMinutes: 0, leftLines: 1, uncertainLines: 0, checkLines: 0, guessedLines: 0, missingMinutes: 30 }, [], NOW);
    expect(s.day()?.undo).toBeNull();
  });

  it("dòng log chỉ có mã và số; cổng Jira ném lỗi chứa token cũng không lộ", async () => {
    const id = await s.autoLogged(TWO);
    s.script({ deletes: [{ status: 403, errorMessages: ["Kỳ SM-1 đã khoá"] }] });
    await s.undo(id);
    expect(s.lines).toEqual([
      `[jira] WORKLOG_DELETE by=${MAI} result=forbidden readBack=present ms=0`,
      `[jira] WORKLOG_DELETE by=${MAI} result=deleted readBack=- ms=0`,
      `[worklog] AUTO_LOG_UNDO user=${MAI} lines=2 undone=1 kept=0 failed=1 uncertain=0 skipped=0 stopped=- ms=0`,
    ]);
    const boom = () => Promise.reject(new Error(`https://jira.e2e.test ${PAT}`));
    const r = await s.undo(id, { gateway: { deleteWorklog: boom, readIssue: boom } });
    expect(statuses(r)).toEqual(["uncertain"]);
    expect(JSON.stringify([r, s.lines]).includes(PAT)).toBe(false);
  });
});
