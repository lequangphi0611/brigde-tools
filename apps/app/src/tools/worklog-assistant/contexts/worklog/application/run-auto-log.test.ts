import { beforeEach, describe, expect, it } from "vitest";
import { AesGcmSecretCipher } from "../../../../../shared/infrastructure/secrets/aes-gcm-secret-cipher.ts";
import { InMemoryMasterKeyStore } from "../../../../../shared/infrastructure/secrets/in-memory-master-key-store.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { FakeJiraGateway, type FakeJiraWriteStep } from "../../../test-harness/fake-jira-gateway.ts";
import { DEFAULT_AUTO_LOG_DAYS, type AutoLogDayInput } from "../domain/auto-log-schedule.ts";
import type { VnDate } from "../domain/vn-date.ts";
import type { DraftEntry, DraftEntryWrite, DraftRuleSet } from "../domain/worklog-draft.ts";
import { SqliteAutoLogRunRepository } from "../infrastructure/sqlite-auto-log-run-repository.ts";
import { SqliteAutoLogScheduleRepository } from "../infrastructure/sqlite-auto-log-schedule-repository.ts";
import { SqliteDayOffRepository } from "../infrastructure/sqlite-day-off-repository.ts";
import { SqliteDraftRepository } from "../infrastructure/sqlite-draft-repository.ts";
import { SqliteEditExampleRepository } from "../infrastructure/sqlite-edit-example-repository.ts";
import { SqliteLoggedWorklogRepository } from "../infrastructure/sqlite-logged-worklog-repository.ts";
import { jiraConnectionFixture } from "../infrastructure/testing/jira-connection-fixture.ts";
import { AutoLogClaims } from "./auto-log-claims.ts";
import { AutoLogResults } from "./auto-log-results.ts";
import { ReadAutoLogSchedule, SetAutoLogSchedule } from "./auto-log-schedule.ts";
import { ConfirmNotLogged } from "./confirm-not-logged.ts";
import { SetDayOff } from "./day-off.ts";
import { DraftBatchWriter, type DraftBatchWriterDeps } from "./draft-batch-writer.ts";
import { HoldDraftEntries } from "./hold-draft-entries.ts";
import { DeleteJiraToken, SaveJiraToken } from "./jira-connection.ts";
import { JiraCredentials } from "./jira-credentials.ts";
import { JiraReadCache } from "./jira-read-cache.ts";
import { LogBatchGate } from "./log-batch-gate.ts";
import { PreviewAutoLog } from "./preview-auto-log.ts";
import { ReadMyWorklogs } from "./read-my-worklogs.ts";
import { ReadTicketTitles } from "./read-ticket-titles.ts";
import { RunAutoLog, type RunAutoLogDeps } from "./run-auto-log.ts";

const MAI = 7;
const AN = 8;
const PATS: Record<number, string> = { [MAI]: "e2e-pat-mai-0123456789abcdefWXYZ", [AN]: "e2e-pat-an-00123456789abcdefWXYZ" };
const ME: Record<number, { key: string; name: string; displayName: string }> = { [MAI]: { key: "mai.k", name: "mai.jira-zq", displayName: "Mai" }, [AN]: { key: "an.k", name: "an.jira-zq", displayName: "An" } };
const D = (s: string) => s as VnDate;
const FRI = D("2026-12-25");
const SAT = D("2026-12-26");
const SUN = D("2026-12-27");
const MON = D("2026-12-28");
const TUE = D("2026-12-29");
const RULES: DraftRuleSet = {
  ruleSetId: 3, version: 2, instruction: "",
  rows: [{ project: "Sao Mai", kind: "B", defaultLogTicket: "SM-1", workTypeTickets: [{ workType: "họp", ticket: "SM-2" }], signals: { jiraPrefixes: [], repos: [], keywords: [] } }],
};
/** 10:00 giờ VN ngày 30/12: giờ hẹn mặc định của nháp thứ Ba 29/12. */
const DUE = "2026-12-30T03:00:00Z";
const vn = (day: string, time: string) => new Date(`${day}T${time}:00+07:00`).toISOString();
/** Trong lúc app đọc Jira hoặc kiểm danh tính: chạy `fn` một lần. */
type Hook = { at: "whoAmI" | "addWorklog" | null; fn: () => void };

/** 14:00 thứ Ba 29/12/2026 giờ VN; mai và an đã kết nối Jira; mai đã bật tự log 10:00 ngày làm việc kế tiếp, ngưỡng 6h. */
async function setup(over: { writer?: Partial<DraftBatchWriterDeps>; run?: Partial<RunAutoLogDeps> } = {}) {
  const masterKeys = new InMemoryMasterKeyStore();
  const f = jiraConnectionFixture({ masterKeys, cipher: new AesGcmSecretCipher(masterKeys) });
  f.setJiraUrl("https://jira.e2e.test");
  f.clock.set("2026-12-29T07:00:00Z");
  const jira = new FakeJiraGateway();
  const log = (l: string) => f.lines.push(l);
  const hook: Hook = { at: null, fn: () => {} };
  const fire = (at: Hook["at"]) => {
    if (hook.at !== at) return;
    hook.at = null;
    hook.fn();
  };
  const gateway = {
    whoAmI: (...a: Parameters<FakeJiraGateway["whoAmI"]>) => (fire("whoAmI"), jira.whoAmI(...a)),
    addWorklog: (...a: Parameters<FakeJiraGateway["addWorklog"]>) => (fire("addWorklog"), jira.addWorklog(...a)),
  };
  const worklogs = (list: readonly { started: string; minutes: number; key?: string; comment?: string }[], user = MAI) =>
    jira.setWorklogs(PATS[user]!, {
      issues: ["SM-1", "SM-2", "SM-3"].map((key) => ({
        key, summary: key,
        worklogs: list.filter((x) => (x.key ?? "SM-3") === key).map((x) => ({ author: { key: ME[user]!.key, name: ME[user]!.name }, started: x.started, timeSpentSeconds: x.minutes * 60, ...(x.comment === undefined ? {} : { comment: x.comment }) })),
      })),
    });
  const credentials = new JiraCredentials(f.deps);
  const drafts = new SqliteDraftRepository(f.db);
  const logged = new SqliteLoggedWorklogRepository(f.db);
  const unitOfWork = new SqliteUnitOfWork(f.db);
  const dayOffs = new SqliteDayOffRepository(f.db);
  const schedules = new SqliteAutoLogScheduleRepository(f.db);
  const runs = new SqliteAutoLogRunRepository(f.db);
  const claims = new AutoLogClaims({ schedules, dayOffs, runs, clock: f.clock });
  const holder = { rules: RULES as DraftRuleSet | null };
  const rules = { current: () => holder.rules };
  const gate = new LogBatchGate();
  const chatting = new Set<number>();
  const locked = new Set<number>();
  const signals: (number | undefined)[] = [];
  const invalidated: number[] = [];
  const cache = new JiraReadCache(f.clock);
  const myWorklogs = new ReadMyWorklogs({ credentials, gateway: jira, clock: f.clock, log, elapsedMs: () => 0, cache });
  const ticketTitles = new ReadTicketTitles({ credentials, gateway: jira, log, elapsedMs: () => 0, cache });
  const scheduleDeps = { schedules, dayOffs, credentials, unitOfWork, clock: f.clock };
  const view = new ReadAutoLogSchedule({ ...scheduleDeps, runs });
  const set = new SetAutoLogSchedule({ ...scheduleDeps, claims, view, log });
  const writer = new DraftBatchWriter({
    credentials, gateway, drafts, logged, examples: new SqliteEditExampleRepository(f.db), ruleVersions: { of: () => null }, shortDays: { invalidate: (u) => (invalidated.push(u), cache.forgetDays(u)) },
    unitOfWork, clock: f.clock, log, elapsedMs: () => 0, ...over.writer,
  });
  const deps: RunAutoLogDeps = {
    schedules, runs, claims, dayOffs, credentials, gateway, myWorklogs, ticketTitles, drafts, rules, logged, gate, writer, unitOfWork, clock: f.clock, log,
    accounts: { isActive: (u) => !locked.has(u) },
    chat: { isBusy: (u) => chatting.has(u) },
    signals: { signal: (_topics, target) => signals.push(target?.userId) },
    within: (_at, run) => run(),
    ...over.run,
  };
  const run = new RunAutoLog(deps);
  const results = new AutoLogResults({ runs, logged, unitOfWork, clock: f.clock });
  const preview = new PreviewAutoLog({ ...scheduleDeps, runs, drafts, rules, logged, myWorklogs, ticketTitles, cache });
  const entries = (date: VnDate = TUE, user = MAI): DraftEntry[] => drafts.entriesOfDates(user, [date]);
  let version = 0;
  const seed = (date: VnDate, rows: Partial<DraftEntryWrite>[], opts: { user?: number; savedAt?: string } = {}): number[] =>
    drafts.writeDays(opts.user ?? MAI, [{ date, version: (version += 1), entries: rows.map((r, i) => ({ id: null, date, position: i, logTicket: "SM-1", workRef: null, durationMinutes: 120, description: `việc ${date} ${i}`, ticketSource: "rules", aiOrigin: null, dateGuessed: false, held: false, uncertain: false, ...r })) }], opts.savedAt ?? "2026-12-29T07:00:00.000Z")[0]!;
  for (const user of [MAI, AN]) {
    jira.setMyself(PATS[user]!, { user: ME[user]! });
    worklogs([], user);
    const r = await new SaveJiraToken({ ...f.deps, gateway: jira }).save(user, PATS[user]!);
    if (!r.ok) throw new Error(JSON.stringify(r));
  }
  const turnOn = (days: readonly AutoLogDayInput[] = DEFAULT_AUTO_LOG_DAYS, thresholdMinutes = 360, user = MAI) => {
    const r = set.set(user, { enabled: true, days, thresholdMinutes });
    if (!r.ok) throw new Error(JSON.stringify(r));
  };
  turnOn();
  f.lines.length = 0;
  return {
    ...f, deps0: f.deps, jira, hook, worklogs, credentials, drafts, logged, unitOfWork, dayOffs, schedules, runs, holder, gate, chatting, locked, signals, invalidated, view, set, turnOn, deps, run, results, seed, entries,
    dayOff: new SetDayOff({ dayOffs, claims, unitOfWork, clock: f.clock }),
    hold: new HoldDraftEntries({ drafts, unitOfWork, clock: f.clock, batchGate: gate }),
    confirm: new ConfirmNotLogged({ drafts, unitOfWork, clock: f.clock, batchGate: gate }),
    /** Đặt giờ rồi chạy một vòng. */
    tick: async (at: string = DUE) => {
      f.clock.set(at);
      await run.round();
    },
    writes: () => jira.writes().map((w) => [w.issueKey, (w.body as { started: string }).started, (w.body as { timeSpentSeconds: number }).timeSpentSeconds / 60]),
    script: (...steps: FakeJiraWriteStep[]) => jira.setWrites(PATS[MAI]!, { steps }),
    result: (date: VnDate = TUE, user = MAI) => {
      const r = results.ofDay(user, date);
      if (!r.ok) throw new Error(r.error);
      return r.result;
    },
    see: async (date: VnDate = TUE, check: "none" | "missing" = "missing") => {
      const r = await preview.preview(MAI, date, check);
      if (!r.ok) throw new Error(r.error);
      return r.preview;
    },
    disconnect: () => new DeleteJiraToken(f.deps).delete(MAI),
    runLines: () => f.lines.filter((l) => l.startsWith("[worklog] AUTO_LOG_RUN")),
  };
}

type Setup = Awaited<ReturnType<typeof setup>>;
let s: Setup;
beforeEach(async () => {
  s = await setup();
});

const THREE = [{ durationMinutes: 180 }, { logTicket: "SM-2", durationMinutes: 120 }, { durationMinutes: 120, dateGuessed: true }];

describe("206 AC-1, AC-2: log đủ, log một phần", () => {
  it("221: mỗi ngày tự log chạy trong chỗ báo lỗi của chủ nháp; dòng bị từ chối và lỗi bất ngờ đều có người", async () => {
    const scopes: unknown[] = [];
    const reported: unknown[] = [];
    let inside: unknown = null;
    const errors = { report: (e: object) => void reported.push([inside, e]) };
    const within: RunAutoLogDeps["within"] = async (at, run) => {
      scopes.push((inside = at));
      try {
        return await run();
      } finally {
        inside = null;
      }
    };
    const s = await setup({ writer: { errors }, run: { errors, within } });
    s.seed(TUE, [{}, {}, {}, {}]);
    s.script({ status: 400, errorMessages: ["kỳ đã khoá"] });
    await s.tick();
    const mine = { source: "auto-log", userId: MAI };
    expect(scopes).toEqual([mine]);
    expect(reported).toEqual([[mine, { kind: "input", tool: "worklog-assistant", code: "worklog_refused", detail: "rejected", userId: MAI }]]);

    const broken = await setup({ run: { errors, within: () => Promise.reject(new Error("SM-1 bí mật")) } });
    broken.seed(TUE, [{}]);
    reported.length = 0;
    await broken.tick();
    expect(reported).toEqual([[null, { kind: "system", tool: "worklog-assistant", code: "auto_log_failed", source: "auto-log", userId: MAI }]]);
  });

  it("chưa tới giờ thì không gì; tới giờ thì log ba dòng đúng ngày, xếp giờ nối nhau, rời nháp, báo số dòng và tổng giờ", async () => {
    s.seed(TUE, THREE);
    await s.tick("2026-12-30T02:59:59Z");
    expect([s.writes(), s.result(), s.runs.of(MAI, TUE)]).toEqual([[], null, null]);
    await s.tick();
    expect(s.writes()).toEqual([["SM-1", "2026-12-29T09:00:00.000+0700", 180], ["SM-2", "2026-12-29T12:00:00.000+0700", 120], ["SM-1", "2026-12-29T14:00:00.000+0700", 120]]);
    expect(s.entries()).toEqual([]);
    expect(s.result()).toEqual({
      id: 1, date: TUE, outcome: "logged", dueAt: "2026-12-30T03:00:00.000Z", ranAt: "2026-12-30T03:00:00.000Z", late: false, loggedLines: 3, loggedMinutes: 420, leftLines: 0, uncertainLines: 0, checkLines: 0,
      missingMinutes: null, stopped: null, undo: { available: true, undoneLines: 0, undoneMinutes: 0, uncertainLines: 0, openLines: 3 }, checks: [],
    });
    expect(s.invalidated).toEqual([MAI]);
    expect(new Set(s.signals)).toEqual(new Set([MAI]));
  });

  it("giờ bắt đầu tránh worklog đã có của ngày", async () => {
    s.worklogs([{ started: "2026-12-29T09:00:00.000+0700", minutes: 60 }]);
    s.seed(TUE, [{ durationMinutes: 300 }]);
    await s.tick();
    expect(s.writes()).toEqual([["SM-1", "2026-12-29T10:00:00.000+0700", 300]]);
  });

  it("dòng thiếu ticket, dòng giữ lại, dòng chưa rõ ở lại; bảng nháp nói lý do từng dòng", async () => {
    const ids = s.seed(TUE, [{ durationMinutes: 180 }, { durationMinutes: 200 }, { logTicket: null }, { held: true }, { uncertain: true }]);
    await s.tick();
    expect(s.result()).toMatchObject({ outcome: "partial", loggedLines: 2, loggedMinutes: 380, leftLines: 3, uncertainLines: 0 });
    const seen = await s.see();
    expect(seen).toMatchObject({ state: "done", at: "2026-12-30T03:00:00.000Z", result: { outcome: "partial", loggedLines: 2 } });
    expect(seen.lines.map((l) => [l.entryId, l.reasons.includes("ticket_missing"), l.reasons.includes("held"), l.reasons.includes("uncertain")])).toEqual([
      [ids[2], true, false, false], [ids[3], false, true, false], [ids[4], false, false, true],
    ]);
  });

  it("Jira trả về sai ngày hay sai người: vẫn tính đã log, kèm số dòng cần kiểm và ticket ở trang ngày", async () => {
    s.seed(TUE, [{ durationMinutes: 200 }, { logTicket: "SM-2", durationMinutes: 200 }]);
    s.script({ ok: true, startedOverride: "2026-12-28T09:00:00.000+0700" }, { ok: true, authorOverride: { key: "x", name: "x" } });
    await s.tick();
    expect(s.result()).toMatchObject({ outcome: "logged", loggedLines: 2, checkLines: 2, checks: [{ issueKey: "SM-1", checks: ["day"] }, { issueKey: "SM-2", checks: ["author"] }] });
    expect(JSON.stringify(s.results.unseen(MAI))).not.toMatch(/SM-/);
  });
});

describe("206 AC-3, AC-4: ngưỡng, nháp trống", () => {
  const other = { logTicket: null };
  it.each([
    ["1h + 5h: đúng 6h là đủ", 60, 300, 0, { outcome: "logged", loggedLines: 1 }, 1],
    ["0h + 5h30, dòng khác 2h: thiếu 30 phút, không log dòng nào", 0, 330, 120, { outcome: "below_threshold", missingMinutes: 30, loggedLines: 0, leftLines: 2 }, 0],
    ["8h + 1h: vẫn log dòng sạch", 480, 60, 0, { outcome: "logged", loggedLines: 1 }, 1],
    ["8h + không dòng sạch, dòng khác 2h", 480, 0, 120, { outcome: "no_clean_line", loggedLines: 0, leftLines: 1, missingMinutes: null }, 0],
  ])("%s", async (_name, logged, clean, rest, want, writes) => {
    if (logged > 0) s.worklogs([{ started: "2026-12-29T08:00:00.000+0700", minutes: logged }]);
    s.seed(TUE, [...(clean > 0 ? [{ durationMinutes: clean }] : []), ...(rest > 0 ? [{ ...other, durationMinutes: rest }] : [])]);
    await s.tick();
    expect(s.result()).toMatchObject(want);
    expect(s.writes()).toHaveLength(writes);
  });

  it("không dòng nào còn cơ hội sạch thì không hỏi Jira", async () => {
    s.seed(TUE, [{ logTicket: null }, { held: true }]);
    const before = s.jira.stats();
    await s.tick();
    expect(s.result()).toMatchObject({ outcome: "no_clean_line", leftLines: 2 });
    expect(s.jira.stats()).toEqual(before);
  });

  it("nháp trống: thiếu giờ thì nhắc còn thiếu bao nhiêu; đủ ngưỡng thì im", async () => {
    s.worklogs([{ started: "2026-12-29T08:00:00.000+0700", minutes: 60 }]);
    await s.tick();
    expect(s.result()).toMatchObject({ outcome: "empty_draft", missingMinutes: 300, leftLines: 0 });
    s = await setup();
    s.worklogs([{ started: "2026-12-29T08:00:00.000+0700", minutes: 360 }]);
    await s.tick();
    expect([s.result(), s.results.unseen(MAI), s.runs.of(MAI, TUE)?.result?.outcome, (await s.see()).state]).toEqual([null, [], "skipped", "passed"]);
  });

  it("nháp trống ở T7, CN, ngày nghỉ thì không nhắc và không hỏi Jira", async () => {
    s.turnOn(([1, 2, 6, 7] as const).map((weekday) => ({ weekday, time: "18:00", when: "same_day" })));
    s.dayOff.mark(MAI, TUE);
    const before = s.jira.stats().worklogReads;
    await s.tick(vn(TUE, "18:00"));
    await s.tick(vn("2027-01-02", "18:00"));
    await s.tick(vn("2027-01-03", "18:00"));
    expect([TUE, D("2027-01-02"), D("2027-01-03")].map((d) => s.runs.of(MAI, d)?.result?.outcome)).toEqual(["skipped", "skipped", "skipped"]);
    expect(s.jira.stats().worklogReads).toBe(before);
  });
});

describe("206 AC-5: app tắt lúc tới giờ", () => {
  it("chạy lại trong 24 giờ: log bù, báo muộn và giờ chạy thật; đúng 24 giờ vẫn log", async () => {
    s.seed(TUE, THREE);
    await s.tick("2026-12-31T03:00:00Z");
    expect(s.result()).toMatchObject({ outcome: "logged", late: true, ranAt: "2026-12-31T03:00:00.000Z", dueAt: "2026-12-30T03:00:00.000Z" });
  });

  it("quá 24 giờ: không log, nháp còn nguyên, báo lỡ; nháp trống thì im", async () => {
    s.seed(TUE, THREE);
    await s.tick("2026-12-31T03:00:01Z");
    expect(s.result()).toMatchObject({ outcome: "missed", leftLines: 3, loggedLines: 0 });
    expect([s.entries().length, s.writes().length]).toEqual([3, 0]);
    s = await setup();
    await s.tick("2026-12-31T03:00:01Z");
    expect(s.runs.of(MAI, TUE)?.result?.outcome).toBe("skipped");
  });

  it("nhịp hẹn giờ trễ vài phút không tính là muộn", async () => {
    s.seed(TUE, THREE);
    await s.tick("2026-12-30T03:09:59Z");
    expect(s.result()).toMatchObject({ outcome: "logged", late: false });
  });
});

describe("206 AC-6: đang soạn hay đang log lúc tới giờ", () => {
  it("nháp vừa lưu: đợi đủ 5 phút yên rồi log bản mới nhất, không tính là muộn; bảng nháp nói đang đợi", async () => {
    s.seed(TUE, THREE, { savedAt: "2026-12-30T02:58:00.000Z" });
    await s.tick();
    expect([s.writes().length, (await s.see()).state, s.results.unseen(MAI)]).toEqual([0, "waiting_idle", []]);
    s.clock.set("2026-12-30T03:01:00Z");
    s.seed(TUE, [{ durationMinutes: 400 }], { savedAt: "2026-12-30T03:01:00.000Z" });
    await s.tick("2026-12-30T03:05:59Z");
    expect(s.writes()).toEqual([]);
    await s.tick("2026-12-30T03:06:00Z");
    expect(s.writes()).toEqual([["SM-1", "2026-12-29T09:00:00.000+0700", 400]]);
    expect(s.result()).toMatchObject({ outcome: "logged", late: false });
  });

  it("đang chờ AI hoặc đang log tay thì đợi; cổng của người đó nhả sau khi xong", async () => {
    s.seed(TUE, THREE);
    s.chatting.add(MAI);
    await s.tick();
    expect(s.runs.of(MAI, TUE)?.status).toBe("waiting");
    s.chatting.clear();
    s.gate.tryEnter(MAI);
    await s.run.round();
    expect(s.runs.of(MAI, TUE)?.status).toBe("waiting");
    s.gate.leave(MAI);
    await s.run.round();
    expect([s.result()?.outcome, s.gate.isRunning(MAI)]).toEqual(["logged", false]);
  });

  it("tắt hẹn trong lúc đợi: không log nữa, ngày đó không còn hàng", async () => {
    s.seed(TUE, THREE, { savedAt: "2026-12-30T02:58:00.000Z" });
    await s.tick();
    s.set.set(MAI, { enabled: false });
    expect(s.runs.of(MAI, TUE)).toBeNull();
    await s.tick("2026-12-30T03:30:00Z");
    expect([s.writes(), s.result()]).toEqual([[], null]);
  });

  it("giữ lại dòng trong lúc đợi có hiệu lực ngay", async () => {
    const ids = s.seed(TUE, [{ durationMinutes: 400 }, { durationMinutes: 60 }], { savedAt: "2026-12-30T02:58:00.000Z" });
    await s.tick();
    expect(s.hold.hold(MAI, { date: TUE, entryIds: [ids[1]!], held: true })).toEqual({ ok: true, changed: true });
    await s.tick("2026-12-30T03:03:00Z");
    expect(s.writes()).toHaveLength(1);
    expect(s.result()).toMatchObject({ outcome: "partial", loggedLines: 1, leftLines: 1 });
  });

  it("tắt hẹn, đổi ngưỡng hay bị khoá đúng lúc app đang đọc Jira: đọc lại trước khi ghi", async () => {
    s.seed(TUE, THREE);
    s.hook.at = "whoAmI";
    s.hook.fn = () => void s.set.set(MAI, { enabled: false });
    await s.tick();
    expect([s.writes(), s.runs.of(MAI, TUE), s.entries().length]).toEqual([[], null, 3]);

    s = await setup();
    s.seed(TUE, THREE);
    s.hook.at = "whoAmI";
    s.hook.fn = () => void s.set.set(MAI, { days: DEFAULT_AUTO_LOG_DAYS, thresholdMinutes: 600 });
    await s.tick();
    expect(s.writes()).toEqual([]);
    expect(s.result()).toMatchObject({ outcome: "below_threshold", missingMinutes: 180 });

    s = await setup();
    s.seed(TUE, THREE);
    s.hook.at = "whoAmI";
    s.hook.fn = () => void s.locked.add(MAI);
    await s.tick();
    expect(s.writes()).toEqual([]);
  });
});

describe("206 AC-7: không dùng được kết nối Jira", () => {
  it("đã xoá token, token hỏng, token của tài khoản khác: không ghi gì, báo mất kết nối, kết nối lại cũng không chạy lại ngày đó", async () => {
    const cases: ((x: Setup) => void)[] = [
      (x) => void x.disconnect(),
      (x) => x.jira.setWorklogs(PATS[MAI]!, { status: 401 }),
      (x) => x.jira.setMyself(PATS[MAI]!, { status: 401 }),
      (x) => x.jira.setMyself(PATS[MAI]!, { user: ME[AN]! }),
    ];
    for (const breakIt of cases) {
      s = await setup();
      s.seed(TUE, THREE);
      breakIt(s);
      await s.tick();
      expect([s.result()?.outcome, s.result()?.leftLines, s.writes().length, s.entries().length]).toEqual(["connection", 3, 0, 3]);
      s.jira.setMyself(PATS[MAI]!, { user: ME[MAI]! });
      s.worklogs([]);
      expect(await new SaveJiraToken({ ...s.deps0, gateway: s.jira }).save(MAI, PATS[MAI]!)).toMatchObject({ ok: true });
      await s.tick("2026-12-30T04:00:00Z");
      expect(s.writes()).toEqual([]);
    }
  });
});

describe("206 AC-6, AC-7, AC-8: cấu hình đổi đúng lúc app đang đọc Jira", () => {
  it("xoá token: không ghi bằng token cũ, báo mất kết nối; thay token: thử lại bằng token mới", async () => {
    s.seed(TUE, THREE);
    s.hook.at = "whoAmI";
    s.hook.fn = () => void s.disconnect();
    await s.tick();
    expect([s.writes(), s.result()?.outcome]).toEqual([[], "connection"]);

    s = await setup();
    s.seed(TUE, THREE);
    const save = new SaveJiraToken({ ...s.deps0, gateway: s.jira });
    s.clock.set(DUE);
    await new RunAutoLog({ ...s.deps, gateway: { whoAmI: async (...a) => { const who = await s.jira.whoAmI(...a); await save.save(MAI, PATS[MAI]!); return who; } } }).round();
    expect([s.writes(), s.runs.of(MAI, TUE)?.status]).toEqual([[], "waiting"]);
    await s.tick("2026-12-30T03:10:00Z");
    expect(s.result()?.outcome).toBe("logged");
  });

  it("đổi giờ rồi Jira lỗi: hàng cũ bỏ đi, giờ hẹn mới vẫn được nhận; tắt lịch thì không thử lại nữa", async () => {
    const failing = (change: () => void) => new RunAutoLog({ ...s.deps, gateway: { whoAmI: async () => (change(), { kind: "http", status: 503 }) } }).round();
    s.seed(TUE, THREE);
    s.clock.set(DUE);
    await failing(() => void s.set.set(MAI, { days: [{ weekday: 2, time: "10:05", when: "next_workday" }], thresholdMinutes: 360 }));
    expect(s.runs.of(MAI, TUE)).toBeNull();
    await s.tick(vn("2026-12-30", "10:05"));
    expect(s.result()?.outcome).toBe("logged");

    s = await setup();
    s.seed(TUE, THREE);
    s.clock.set(DUE);
    await failing(() => void s.set.set(MAI, { enabled: false }));
    expect([s.runs.of(MAI, TUE), (await s.see()).state]).toEqual([null, "off"]);
  });
});

describe("206 AC-8: Jira lỗi", () => {
  it("lỗi lúc đang kiểm: thử lại mỗi 10 phút trong 1 giờ rồi báo; giữa hai lần không hỏi Jira", async () => {
    s.seed(TUE, THREE);
    s.jira.setWorklogs(PATS[MAI]!, { unreachable: "timeout" });
    await s.tick();
    expect(await s.see(TUE, "none")).toMatchObject({ state: "retrying", retryAt: "2026-12-30T03:10:00.000Z" });
    const reads = s.jira.stats().worklogReads;
    await s.tick("2026-12-30T03:09:59Z");
    expect(s.jira.stats().worklogReads).toBe(reads);
    for (const m of ["10", "20", "30", "40", "50"]) await s.tick(`2026-12-30T03:${m}:00Z`);
    expect([s.result(), s.jira.stats().worklogReads]).toEqual([null, reads + 5]);
    await s.tick("2026-12-30T04:00:00Z");
    expect(s.result()).toMatchObject({ outcome: "jira_error", loggedLines: 0, leftLines: 3 });
    expect(s.writes()).toEqual([]);
  });

  it("đọc ticket lỗi hay kiểm danh tính lỗi cũng là Jira lỗi: chưa ghi gì, đợi thử lại; Jira sống lại thì log", async () => {
    s.seed(TUE, THREE);
    s.jira.setIssueRead(PATS[MAI]!, { key: "SM-2", status: 503 });
    await s.tick();
    expect(s.runs.of(MAI, TUE)).toMatchObject({ status: "waiting", nextTryAt: "2026-12-30T03:10:00.000Z" });

    s = await setup();
    s.seed(TUE, THREE);
    s.clock.set(DUE);
    await new RunAutoLog({ ...s.deps, gateway: { whoAmI: async () => ({ kind: "unreachable", reason: "network" }) } }).round();
    expect(s.runs.of(MAI, TUE)).toMatchObject({ status: "waiting", nextTryAt: "2026-12-30T03:10:00.000Z" });
    await s.tick("2026-12-30T03:10:00Z");
    expect(s.result()).toMatchObject({ outcome: "logged", late: false });
  });

  it("sửa nháp trong lúc chờ thử lại: đợi yên rồi tính lại hạn 1 giờ từ lần xét sau", async () => {
    s.seed(TUE, THREE);
    s.jira.setWorklogs(PATS[MAI]!, { unreachable: "timeout" });
    await s.tick();
    s.seed(TUE, [{ durationMinutes: 400 }], { savedAt: "2026-12-30T03:08:00.000Z" });
    await s.tick("2026-12-30T03:10:00Z");
    expect(s.runs.of(MAI, TUE)).toMatchObject({ status: "waiting", firstTriedAt: null, nextTryAt: null });
    s.worklogs([]);
    await s.tick("2026-12-30T03:13:00Z");
    expect(s.result()).toMatchObject({ outcome: "logged", loggedMinutes: 400, late: false });
  });

  it("Jira từ chối riêng một dòng: dòng khác vẫn log, dòng đó ở lại kèm câu của Jira cho tới khi sửa", async () => {
    const ids = s.seed(TUE, [{ durationMinutes: 200 }, { durationMinutes: 200, logTicket: "SM-2" }]);
    s.script({ status: 400, errorMessages: ["Ticket đã đóng"] }, { ok: true });
    await s.tick();
    expect(s.result()).toMatchObject({ outcome: "partial", loggedLines: 1, leftLines: 1, uncertainLines: 0, stopped: null });
    expect(s.entries()).toMatchObject([{ id: ids[0], uncertain: false }]);
    expect(JSON.stringify((await s.see()).lines)).toContain("Ticket đã đóng");
    s.drafts.writeDays(MAI, [{ date: TUE, version: 90, entries: s.entries().map((e) => ({ ...e, description: "đã sửa" })) }], "2026-12-30T03:20:00.000Z");
    expect(JSON.stringify((await s.see()).lines)).not.toContain("Ticket đã đóng");
  });

  it("mất kết nối sau khi đã ghi một dòng: dừng, không thử lại, nói đã log mấy dòng và vì sao dừng", async () => {
    s.seed(TUE, THREE);
    s.script({ ok: true }, { status: 401 });
    await s.tick();
    expect(s.result()).toMatchObject({ outcome: "partial", loggedLines: 1, leftLines: 2, stopped: "unauthorized" });
    s.script();
    await s.tick("2026-12-30T03:10:00Z");
    expect(s.writes()).toHaveLength(2);
  });
});

describe("206 AC-9, AC-10: chưa rõ, không ghi hai lần", () => {
  it("mất kết nối ngay sau khi gửi: dòng ở lại với dấu chưa rõ, không bao giờ tự log lại; xác nhận chưa có thì dùng tiếp", async () => {
    const ids = s.seed(TUE, THREE);
    s.script({ unreachable: "timeout" });
    await s.tick();
    expect(s.result()).toMatchObject({ outcome: "uncertain", loggedLines: 0, uncertainLines: 1, leftLines: 2, stopped: "uncertain" });
    expect(s.entries().map((e) => e.uncertain)).toEqual([true, false, false]);
    await s.tick("2026-12-30T05:00:00Z");
    expect(s.writes()).toHaveLength(1);
    expect(s.confirm.confirm(MAI, { date: TUE, entryIds: [ids[0]!, ids[1]!] })).toEqual({ ok: true, changed: true });
    expect(s.entries().map((e) => e.uncertain)).toEqual([false, false, false]);
    expect(s.confirm.confirm(MAI, { date: TUE, entryIds: [ids[0]!] })).toEqual({ ok: true, changed: false });
    expect(s.confirm.confirm(MAI, { date: TUE, entryIds: [999] })).toEqual({ ok: false, error: "draft_changed" });
    expect(s.confirm.confirm(AN, { date: TUE, entryIds: [ids[0]!] })).toEqual({ ok: false, error: "draft_changed" });
    expect(s.confirm.confirm(MAI, { date: "2027-01-05", entryIds: [ids[0]!] })).toEqual({ ok: false, error: "invalid_date" });
    s.gate.tryEnter(MAI);
    expect(s.confirm.confirm(MAI, { date: TUE, entryIds: [ids[0]!] })).toEqual({ ok: false, error: "batch_in_progress" });
  });

  it("đã log tay hết trước giờ hẹn: không ghi thêm", async () => {
    s.worklogs([{ started: "2026-12-29T09:00:00.000+0700", minutes: 420 }]);
    await s.tick();
    expect([s.writes(), s.result()]).toEqual([[], null]);
  });

  it("mỗi ngày chỉ một lần có kết quả: thêm dòng, đổi giờ sang phía trước cũng không chạy lại, và lịch không hứa ngày đó nữa", async () => {
    s.seed(TUE, THREE);
    await s.tick();
    s.seed(TUE, [{ durationMinutes: 400 }], { savedAt: "2026-12-30T03:01:00.000Z" });
    s.set.set(MAI, { days: [{ weekday: 2, time: "15:00", when: "next_workday" }], thresholdMinutes: 30 });
    expect(s.view.read(MAI).next?.dates).toEqual(["2027-01-05"]);
    await s.tick(vn("2026-12-30", "15:00"));
    expect(s.writes()).toHaveLength(3);
    expect((await s.see()).state).toBe("done");
  });

  it("ghi Jira xong mà DB hỏng: dòng ở lại, chưa rõ; bỏ dấu rồi log lại thì kiểm trùng vẫn giữ nó", async () => {
    const broken = await setup({ writer: { logged: { startBatch: () => 1, setSending: () => {}, finishBatch: () => {}, recordLogged: () => { throw new Error("disk full"); } } } });
    // `startBatch` giả trả id không có trong bảng lô: khoá ngoại của hàng lần chạy cần một lô thật.
    broken.logged.startBatch(MAI, "2026-12-30T03:00:00.000Z", "scheduled");
    const ids = broken.seed(TUE, [{ durationMinutes: 400 }]);
    await broken.tick();
    expect(broken.writes()).toHaveLength(1);
    expect(broken.result()).toMatchObject({ outcome: "uncertain", uncertainLines: 1, leftLines: 0, stopped: "storage" });
    expect(broken.entries()).toMatchObject([{ id: ids[0], uncertain: true }]);
    broken.confirm.confirm(MAI, { date: TUE, entryIds: ids });
    expect((await broken.see()).lines[0]!.reasons).toContain("possible_duplicate");
  });

  it("app tắt giữa lúc gửi: lần sau dòng đang gửi thành chưa rõ, không gửi lại; phần đã log tính đủ", async () => {
    const ids = s.seed(TUE, THREE);
    s.clock.set(DUE);
    // Trạng thái DB như khi tiến trình chết ngay sau khi gửi dòng thứ hai.
    s.unitOfWork.run(() => s.deps.claims.claim(MAI));
    const run = s.runs.of(MAI, TUE)!;
    s.runs.start(run.id, "2026-12-30T03:00:00.000Z");
    const batchId = s.logged.startBatch(MAI, "2026-12-30T03:00:00.000Z", "scheduled");
    s.runs.attachBatch(run.id, batchId, 3);
    const [first] = s.entries();
    s.drafts.deleteEntry(MAI, first!.id, 2, "2026-12-30T03:00:00.000Z");
    s.logged.recordLogged({
      ownerUserId: MAI, batchId, draftEntryId: first!.id, date: TUE, issueKey: "SM-1", jiraWorklogId: "1", started: "2026-12-29T09:00:00.000+0700", timeSpentSeconds: 180 * 60, comment: "x", workRef: null, ticketSource: "rules",
      ruleSetId: 3, ruleVersion: 2, aiOrigin: null, verify: [], loggedAt: "2026-12-30T03:00:00.000Z",
    });
    s.drafts.setUncertain(MAI, [ids[1]!], true);
    s.logged.setSending(batchId, ids[1]!);
    await s.tick("2026-12-30T03:20:00Z");
    expect(s.writes()).toEqual([]);
    expect(s.result()).toMatchObject({ outcome: "uncertain", loggedLines: 1, loggedMinutes: 180, uncertainLines: 1, leftLines: 1, stopped: "interrupted", ranAt: "2026-12-30T03:00:00.000Z" });
    expect(s.entries().map((e) => e.uncertain)).toEqual([true, false]);
  });

  it("app tắt trước lần gửi đầu tiên: chưa gì lên Jira nên chạy lại như thường", async () => {
    s.seed(TUE, THREE);
    s.clock.set(DUE);
    s.unitOfWork.run(() => s.deps.claims.claim(MAI));
    const run = s.runs.of(MAI, TUE)!;
    s.runs.start(run.id, "2026-12-30T03:00:00.000Z");
    s.runs.attachBatch(run.id, s.logged.startBatch(MAI, "2026-12-30T03:00:00.000Z", "scheduled"), 3);
    await s.tick("2026-12-30T03:01:00Z");
    expect([s.result()?.outcome, s.writes().length]).toEqual(["logged", 3]);
  });

  it("lỗi bất ngờ trong lúc xét không làm chết vòng: người khác vẫn được log, ngày đó thử lại sau", async () => {
    s.turnOn(DEFAULT_AUTO_LOG_DAYS, 360, AN);
    s.seed(TUE, THREE);
    s.seed(TUE, THREE, { user: AN });
    const run = new RunAutoLog({ ...s.deps, logged: { ...s.deps.logged, commentsOf: () => new Map(), progressOf: (id) => s.logged.progressOf(id) }, rules: { current: (u) => { if (u === MAI) throw new Error("bí mật trong lỗi"); return RULES; } } });
    s.clock.set(DUE);
    await run.round();
    expect(s.runs.of(MAI, TUE)).toMatchObject({ status: "waiting", nextTryAt: "2026-12-30T03:10:00.000Z" });
    expect(s.result(TUE, AN)?.outcome).toBe("logged");
    expect([s.gate.isRunning(MAI), s.lines.join("\n").includes("bí mật")]).toEqual([false, false]);
  });

  it("dòng nháp hỏng của một người: người khác vẫn được log ngay vòng đầu, ngày hỏng hết hạn thử lại thì có kết quả", async () => {
    s.turnOn(DEFAULT_AUTO_LOG_DAYS, 360, AN);
    s.seed(TUE, THREE);
    s.seed(TUE, THREE, { user: AN });
    s.db.raw.prepare("UPDATE worklog_draft_entry SET ai_origin = '{hỏng' WHERE owner_user_id = ?").run(MAI);
    await s.tick();
    expect(s.result(TUE, AN)?.outcome).toBe("logged");
    expect(s.runs.of(MAI, TUE)).toMatchObject({ status: "waiting", nextTryAt: "2026-12-30T03:10:00.000Z" });
    expect(s.lines).toContain("[worklog] AUTO_LOG_FAIL internal user=7");
    await s.tick("2026-12-30T04:00:00Z");
    expect(s.result()).toMatchObject({ outcome: "jira_error", leftLines: 3 });
  });

  it("nhận ngày tới giờ hỏng ở một người thì người khác không bị ảnh hưởng", async () => {
    s.turnOn(DEFAULT_AUTO_LOG_DAYS, 360, AN);
    s.seed(TUE, THREE, { user: AN });
    s.clock.set(DUE);
    await new RunAutoLog({ ...s.deps, claims: { claim: (u) => { if (u === MAI) throw new Error("x"); return s.deps.claims.claim(u); } } }).round();
    expect([s.result(TUE, AN)?.outcome, s.runs.of(MAI, TUE)]).toEqual(["logged", null]);
  });

  it("gọi vòng thứ hai khi vòng trước chưa xong: đợi chung, không ghi trùng", async () => {
    s.seed(TUE, THREE);
    s.clock.set(DUE);
    await Promise.all([s.run.round(), s.run.round()]);
    expect(s.writes()).toHaveLength(3);
  });
});

describe("206 AC-11: kết quả chưa đóng", () => {
  it("còn tới khi đóng, theo từng người; đóng rồi trang ngày vẫn giữ; người khác đóng hộ không được; quá 31 ngày thôi hiện", async () => {
    s.seed(TUE, THREE);
    await s.tick();
    const [r] = s.results.unseen(MAI);
    expect(r).toMatchObject({ date: TUE, outcome: "logged" });
    expect(s.results.unseen(AN)).toEqual([]);
    s.results.dismiss(AN, [r!.id]);
    expect(s.results.unseen(MAI)).toHaveLength(1);
    s.clock.set("2027-01-30T03:00:01Z");
    expect(s.results.unseen(MAI)).toEqual([]);
    s.clock.set("2027-01-01T03:00:00Z");
    s.results.dismiss(MAI, [r!.id, 999]);
    expect([s.results.unseen(MAI), s.result()?.outcome]).toEqual([[], "logged"]);
    expect(s.results.ofDay(MAI, "bậy")).toEqual({ ok: false, error: "invalid_date" });
  });
});

describe("206 AC-12: nhiều ngày cùng giờ hẹn", () => {
  const weekend = [5, 6, 7].map((weekday) => ({ weekday, time: "10:00", when: "next_workday" })) as AutoLogDayInput[];
  const MONDAY_10 = vn(MON, "10:00");
  async function friday() {
    s = await setup();
    s.clock.set(vn(FRI, "14:00"));
    s.turnOn(weekend);
    // Mốc đã xét của lần bật ở `setup` nằm sau thứ Sáu; đặt lại như người bật từ thứ Sáu.
    s.schedules.setCheckedUntil(MAI, vn(FRI, "14:00"));
    const savedAt = vn(FRI, "14:00");
    s.seed(FRI, [{ durationMinutes: 400 }], { savedAt });
    s.seed(SAT, [{ durationMinutes: 60 }], { savedAt });
    s.seed(SUN, [{ durationMinutes: 420, logTicket: "SM-2" }], { savedAt });
  }

  it("mỗi ngày xét ngưỡng riêng, từ ngày cũ tới ngày mới", async () => {
    await friday();
    await s.tick(MONDAY_10);
    expect([FRI, SAT, SUN].map((d) => [s.result(d)?.outcome, s.result(d)?.missingMinutes])).toEqual([["logged", null], ["below_threshold", 300], ["logged", null]]);
    expect(s.writes().map((w) => w[1])).toEqual(["2026-12-25T09:00:00.000+0700", "2026-12-27T09:00:00.000+0700"]);
    expect(s.results.unseen(MAI).map((r) => r.date)).toEqual([FRI, SAT, SUN]);
  });

  it("mất kết nối ở ngày đầu: các ngày sau không gửi, cùng lý do, không hỏi Jira thêm", async () => {
    await friday();
    s.jira.setWorklogs(PATS[MAI]!, { status: 401 });
    const reads = s.jira.stats().worklogReads;
    await s.tick(MONDAY_10);
    expect([FRI, SAT, SUN].map((d) => s.result(d)?.outcome)).toEqual(["connection", "connection", "connection"]);
    expect(s.jira.stats().worklogReads).toBe(reads + 1);
  });

  it("Jira không tới được: cả ba cùng đợi thử lại, mỗi vòng hỏi một lần, rồi cùng báo", async () => {
    await friday();
    s.jira.setWorklogs(PATS[MAI]!, { unreachable: "network" });
    const reads = s.jira.stats().worklogReads;
    await s.tick(MONDAY_10);
    expect(s.jira.stats().worklogReads).toBe(reads + 1);
    expect([FRI, SAT, SUN].map((d) => s.runs.of(MAI, d)?.nextTryAt)).toEqual(Array(3).fill(vn(MON, "10:10")));
    await s.tick(vn(MON, "11:00"));
    expect([FRI, SAT, SUN].map((d) => s.result(d)?.outcome)).toEqual(["jira_error", "jira_error", "jira_error"]);
  });

  it("một người mất kết nối không ảnh hưởng người khác", async () => {
    s.turnOn(DEFAULT_AUTO_LOG_DAYS, 360, AN);
    s.seed(TUE, THREE);
    s.seed(TUE, THREE, { user: AN });
    s.disconnect();
    await s.tick();
    expect([s.result(TUE, MAI)?.outcome, s.result(TUE, AN)?.outcome]).toEqual(["connection", "logged"]);
  });
});

describe("206 AC-13, AC-14: số đo, đúng người, không lộ dữ liệu", () => {
  it("lô ghi trigger scheduled; dòng log chỉ mã và số, có số dòng tool tự để ngày", async () => {
    s.seed(TUE, THREE);
    await s.tick();
    expect(s.logged.batchesOf(MAI)).toMatchObject([{ trigger: "scheduled", counts: { logged: 3 } }]);
    expect(s.runLines()).toEqual(["[worklog] AUTO_LOG_RUN user=7 outcome=logged logged=3 left=0 uncertain=0 guessed=1 stopped=- late=0"]);
    expect(s.lines.filter((l) => l.includes("LOG_BATCH"))[0]).toMatch(/ by=scheduled$/);
    expect(s.lines.join("\n")).not.toMatch(/SM-|việc|2026-12-29|e2e-pat/);
  });

  it("bị khoá hay thu quyền: không log gì, không hỏi Jira, không để lại kết quả", async () => {
    s.seed(TUE, THREE);
    s.locked.add(MAI);
    const before = s.jira.stats();
    await s.tick();
    expect([s.writes(), s.result(), s.entries().length]).toEqual([[], null, 3]);
    expect(s.jira.stats()).toEqual(before);
  });
});

describe("206, 205 AC-10: nhận ngày tới giờ khi đổi lịch hay ngày nghỉ", () => {
  /** Bật 14:00 T2 28/12: nháp T6 25/12 hẹn 10:00 T2 đã qua nên không chạy. */
  async function enabledMonday() {
    s = await setup();
    s.clock.set(vn(MON, "14:00"));
    s.schedules.setCheckedUntil(MAI, vn(MON, "14:00"));
    s.seed(FRI, [{ durationMinutes: 400 }], { savedAt: vn(FRI, "17:00") });
    await s.run.round();
    expect(s.runs.of(MAI, FRI)).toBeNull();
  }

  it("đánh dấu nghỉ T2 sau 10:00 T3: giờ mới đã qua, không log", async () => {
    await enabledMonday();
    s.clock.set(vn(TUE, "10:30"));
    s.dayOff.mark(MAI, MON);
    await s.run.round();
    await s.tick(vn(TUE, "12:00"));
    expect([s.runs.of(MAI, FRI), s.writes()]).toEqual([null, []]);
  });

  it("đánh dấu nghỉ T2 trước 10:00 T3: giờ mới còn ở phía trước, log lúc 10:00 T3", async () => {
    await enabledMonday();
    s.clock.set(vn(TUE, "09:00"));
    s.dayOff.mark(MAI, MON);
    await s.tick(vn(TUE, "09:59"));
    expect(s.writes()).toEqual([]);
    await s.tick(vn(TUE, "10:00"));
    expect(s.result(FRI)).toMatchObject({ outcome: "logged" });
  });

  it("đổi lịch sau giờ hẹn mà app chưa kịp xét: ngày đã tới giờ theo lịch cũ vẫn được nhận trước khi đổi", async () => {
    s.seed(TUE, THREE);
    s.clock.set("2026-12-30T03:00:20Z");
    s.set.set(MAI, { days: DEFAULT_AUTO_LOG_DAYS, thresholdMinutes: 420 });
    expect(s.runs.of(MAI, TUE)?.status).toBe("waiting");
    await s.run.round();
    expect(s.result()?.outcome).toBe("logged");
  });

  it("đổi giờ của ngày đang đợi: bỏ hàng cũ, giờ mới còn ở phía trước thì chạy theo giờ mới", async () => {
    s.seed(TUE, THREE, { savedAt: "2026-12-30T02:58:00.000Z" });
    await s.tick();
    s.set.set(MAI, { days: [{ weekday: 2, time: "15:00", when: "next_workday" }], thresholdMinutes: 360 });
    expect(s.runs.of(MAI, TUE)).toBeNull();
    await s.tick("2026-12-30T03:10:00Z");
    expect(s.writes()).toEqual([]);
    await s.tick(vn("2026-12-30", "15:00"));
    expect(s.result()).toMatchObject({ outcome: "logged", dueAt: "2026-12-30T08:00:00.000Z" });
  });

  it("tới giờ mà bộ hẹn giờ chưa kịp nhận: bảng nháp nói đang đợi, không nói đã qua", async () => {
    s.seed(TUE, THREE);
    s.clock.set("2026-12-30T03:00:10Z");
    expect((await s.see(TUE, "none")).state).toBe("waiting_idle");
  });
});
