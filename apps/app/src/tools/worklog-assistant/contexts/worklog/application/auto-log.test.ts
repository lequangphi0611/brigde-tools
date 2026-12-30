import { beforeEach, describe, expect, it } from "vitest";
import { AesGcmSecretCipher } from "../../../../../shared/infrastructure/secrets/aes-gcm-secret-cipher.ts";
import { InMemoryMasterKeyStore } from "../../../../../shared/infrastructure/secrets/in-memory-master-key-store.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { FakeJiraGateway } from "../../../test-harness/fake-jira-gateway.ts";
import { DEFAULT_AUTO_LOG_DAYS } from "../domain/auto-log-schedule.ts";
import type { VnDate } from "../domain/vn-date.ts";
import type { DraftEntryWrite, DraftRuleSet } from "../domain/worklog-draft.ts";
import { SqliteAutoLogRunRepository } from "../infrastructure/sqlite-auto-log-run-repository.ts";
import { SqliteAutoLogScheduleRepository } from "../infrastructure/sqlite-auto-log-schedule-repository.ts";
import { SqliteDayOffRepository } from "../infrastructure/sqlite-day-off-repository.ts";
import { SqliteDraftRepository } from "../infrastructure/sqlite-draft-repository.ts";
import { jiraConnectionFixture } from "../infrastructure/testing/jira-connection-fixture.ts";
import { AutoLogClaims } from "./auto-log-claims.ts";
import { DismissAutoLogHint, ReadAutoLogSchedule, SetAutoLogSchedule } from "./auto-log-schedule.ts";
import { DeleteJiraToken, SaveJiraToken } from "./jira-connection.ts";
import { JiraCredentials } from "./jira-credentials.ts";
import { JiraReadCache } from "./jira-read-cache.ts";
import { PreviewAutoLog, type AutoLogPreviewCheck, type AutoLogPreviewDto } from "./preview-auto-log.ts";
import { ReadMyWorklogs } from "./read-my-worklogs.ts";
import { ReadTicketTitles } from "./read-ticket-titles.ts";

const MAI = 7;
const PAT = "e2e-pat-mai-0123456789abcdefWXYZ";
const ME = { key: "mai.k", name: "mai.jira-zq", displayName: "Mai" };
const D = (s: string) => s as VnDate;
const TODAY = D("2026-12-29");
const FRIDAY = D("2026-12-25");
const RULES: DraftRuleSet = {
  ruleSetId: 3, version: 2, instruction: "",
  rows: [{ project: "Sao Mai", kind: "B", defaultLogTicket: "SM-1", workTypeTickets: [{ workType: "họp", ticket: "SM-2" }], signals: { jiraPrefixes: [], repos: [], keywords: [] } }],
};

/** 14:00 thứ Ba 29/12/2026 giờ VN, mai đã kết nối Jira (trừ khi test nói khác) và có bộ rule. */
function setup() {
  const masterKeys = new InMemoryMasterKeyStore();
  const f = jiraConnectionFixture({ masterKeys, cipher: new AesGcmSecretCipher(masterKeys) });
  f.setJiraUrl("https://jira.e2e.test");
  f.clock.set("2026-12-29T07:00:00Z");
  const jira = new FakeJiraGateway();
  jira.setMyself(PAT, { user: ME });
  const worklogs = (list: readonly { started: string; minutes: number; key?: string }[]) =>
    jira.setWorklogs(PAT, {
      issues: ["SM-1", "SM-2"].map((key) => ({ key, summary: key, worklogs: list.filter((x) => (x.key ?? "SM-2") === key).map((x) => ({ author: { key: ME.key, name: ME.name }, started: x.started, timeSpentSeconds: x.minutes * 60 })) })),
    });
  worklogs([]);
  const log = (l: string) => f.lines.push(l);
  const credentials = new JiraCredentials(f.deps);
  const cache = new JiraReadCache(f.clock);
  const drafts = new SqliteDraftRepository(f.db);
  const unitOfWork = new SqliteUnitOfWork(f.db);
  const dayOffs = new SqliteDayOffRepository(f.db);
  const schedules = new SqliteAutoLogScheduleRepository(f.db);
  const holder = { rules: RULES as DraftRuleSet | null };
  const deps = { schedules, dayOffs, credentials, unitOfWork, clock: f.clock };
  const runs = new SqliteAutoLogRunRepository(f.db);
  const claims = new AutoLogClaims({ schedules, dayOffs, runs, clock: f.clock });
  const view = new ReadAutoLogSchedule({ ...deps, runs });
  const set = new SetAutoLogSchedule({ ...deps, claims, view, log });
  let comment: string | null = null;
  const preview = new PreviewAutoLog({
    ...deps, runs, drafts, rules: { current: () => holder.rules }, logged: { commentsOf: (_userId, ids) => new Map(comment === null ? [] : ids.map((id) => [id, comment as string])), undoCountsOf: () => ({ undoneLines: 0, undoneMinutes: 0, uncertainLines: 0, openLines: 0 }) }, cache,
    myWorklogs: new ReadMyWorklogs({ credentials, gateway: jira, clock: f.clock, log, elapsedMs: () => 0, cache }),
    ticketTitles: new ReadTicketTitles({ credentials, gateway: jira, log, elapsedMs: () => 0, cache }),
  });
  let version = 0;
  const seed = (date: VnDate, rows: Partial<DraftEntryWrite>[]) =>
    drafts.writeDays(MAI, [{ date, version: (version += 1), entries: rows.map((r, i) => ({ id: null, date, position: i, logTicket: "SM-1", workRef: null, durationMinutes: 120, description: `việc ${i}`, ticketSource: "rules", aiOrigin: null, dateGuessed: false, held: false, uncertain: false, ...r })) }], "2026-12-29T03:00:00.000Z")[0]!;
  const see = async (date: string = TODAY, check: AutoLogPreviewCheck = "missing", signal?: AbortSignal): Promise<AutoLogPreviewDto> => {
    const r = await preview.preview(MAI, date, check, signal === undefined ? {} : { signal });
    if (!r.ok) throw new Error(r.error);
    return r.preview;
  };
  return {
    ...f, runs, claims, unitOfWork, comments: { set: (c: string) => void (comment = c) }, jira, cache, drafts, dayOffs, view, set, preview, seed, see, worklogs, holder,
    connect: async () => {
      const r = await new SaveJiraToken({ ...f.deps, gateway: jira }).save(MAI, PAT);
      if (!r.ok) throw new Error(JSON.stringify(r));
      f.lines.length = 0;
    },
    disconnect: () => new DeleteJiraToken(f.deps).delete(MAI),
    dismiss: new DismissAutoLogHint(deps),
    turnOn: (days: Parameters<SetAutoLogSchedule["set"]>[1] extends infer C ? (C extends { days: infer X } ? X : never) : never = DEFAULT_AUTO_LOG_DAYS, thresholdMinutes = 360) => set.set(MAI, { enabled: true, days, thresholdMinutes }),
    reads: () => [jira.stats().worklogReads, jira.stats().issueReads],
  };
}

type Setup = ReturnType<typeof setup>;
let s: Setup;
beforeEach(async () => {
  s = setup();
  await s.connect();
});

describe("205 lịch tự log (AC-1, AC-2, AC-5, AC-13, AC-14)", () => {
  it("AC-1 chưa đặt: tắt, có giờ điền sẵn, không có lần kế tiếp, gợi ý được", () => {
    expect(s.view.read(MAI)).toEqual({
      today: TODAY, now: "2026-12-29T07:00:00.000Z", enabled: false, everEnabled: false, days: DEFAULT_AUTO_LOG_DAYS, thresholdMinutes: 360, connection: "connected", next: null, hintAvailable: true,
    });
  });

  it("AC-2 đặt nhiều thứ một lần, một thứ riêng; tắt rồi bật lại giờ còn nguyên; log chỉ có mã và số", () => {
    const days = [...DEFAULT_AUTO_LOG_DAYS.filter((d) => d.weekday !== 4), { weekday: 4 as const, time: "18:00", when: "same_day" as const }];
    const on = s.turnOn(days, 420);
    expect(on).toMatchObject({ ok: true, view: { enabled: true, everEnabled: true, thresholdMinutes: 420, next: { at: "2026-12-30T03:00:00.000Z", dates: [TODAY] }, hintAvailable: false } });
    const saved = s.view.read(MAI).days;
    expect(saved.map((d) => [d.weekday, d.time, d.when])[3]).toEqual([4, "18:00", "same_day"]);
    expect(s.set.set(MAI, { enabled: false })).toMatchObject({ ok: true, view: { enabled: false, days: saved, thresholdMinutes: 420, next: null, everEnabled: true } });
    expect(s.turnOn(saved, 420)).toMatchObject({ ok: true, view: { enabled: true, days: saved } });
    expect(s.lines).toEqual(["[worklog] AUTO_LOG user=7 enabled=on weekdays=5", "[worklog] AUTO_LOG user=7 enabled=off", "[worklog] AUTO_LOG user=7 enabled=on weekdays=5"]);
  });

  it("sửa giờ không kèm enabled: giữ nguyên đang bật hay tắt (tab cũ không bật lại được lịch vừa tắt)", () => {
    s.turnOn();
    const edit = () => s.set.set(MAI, { days: [{ weekday: 1, time: "09:00", when: "same_day" }], thresholdMinutes: 60 });
    expect(edit()).toMatchObject({ ok: true, view: { enabled: true, thresholdMinutes: 60 } });
    s.set.set(MAI, { enabled: false });
    expect(edit()).toMatchObject({ ok: true, view: { enabled: false } });
  });

  it("sai thì hẹn cũ giữ nguyên", () => {
    s.turnOn();
    const before = s.view.read(MAI);
    expect(s.turnOn([{ weekday: 2, time: "9:00", when: "same_day" }])).toEqual({ ok: false, error: "invalid_time", weekday: 2 });
    expect(s.turnOn([])).toEqual({ ok: false, error: "no_days" });
    expect(s.turnOn(DEFAULT_AUTO_LOG_DAYS, 20)).toEqual({ ok: false, error: "invalid_threshold", min: 30, max: 720 });
    expect(s.view.read(MAI)).toEqual(before);
  });

  it("AC-5 chưa kết nối thì không bật được; đang bật mà mất kết nối: giờ còn nguyên, vẫn sửa và tắt được", async () => {
    s.disconnect();
    expect(s.turnOn()).toEqual({ ok: false, error: "not_connected" });
    expect(s.view.read(MAI)).toMatchObject({ enabled: false, connection: "not_connected", hintAvailable: false });
    await s.connect();
    s.turnOn();
    s.disconnect();
    expect(s.view.read(MAI)).toMatchObject({ enabled: true, connection: "not_connected", days: DEFAULT_AUTO_LOG_DAYS });
    expect(s.turnOn(DEFAULT_AUTO_LOG_DAYS, 300)).toMatchObject({ ok: true, view: { thresholdMinutes: 300 } });
    expect(s.set.set(MAI, { enabled: false })).toMatchObject({ ok: true, view: { enabled: false } });
    expect(s.turnOn()).toEqual({ ok: false, error: "not_connected" });
  });

  it("AC-13 của riêng từng người; AC-14 bỏ gợi ý nhớ ở app", () => {
    s.turnOn();
    expect(s.view.read(8)).toMatchObject({ enabled: false, everEnabled: false });
    const t = setup();
    return t.connect().then(() => {
      t.dismiss.dismiss(MAI);
      t.dismiss.dismiss(MAI);
      expect(t.view.read(MAI)).toMatchObject({ enabled: false, hintAvailable: false, days: DEFAULT_AUTO_LOG_DAYS });
    });
  });

  it("đánh dấu nghỉ dời lần kế tiếp", () => {
    s.turnOn();
    s.dayOffs.mark(MAI, D("2026-12-30"), "2026-12-29T07:00:00.000Z");
    expect(s.view.read(MAI).next).toEqual({ at: "2026-12-31T03:00:00.000Z", dates: [TODAY, "2026-12-30"] });
  });
});

describe("205 nhìn trước ở bảng nháp (AC-4, AC-7, AC-8, AC-9, AC-10, AC-11)", () => {
  it("AC-7 ba dòng sạch, một dòng thiếu giờ: giờ hẹn, số dòng, lý do từng dòng, tổng so với ngưỡng", async () => {
    s.turnOn();
    s.worklogs([{ started: "2026-12-29T09:00:00.000+0700", minutes: 60 }]);
    const ids = s.seed(TODAY, [{}, { dateGuessed: true }, {}, { durationMinutes: null }]);
    expect(await s.see()).toEqual({
      date: TODAY, today: TODAY, now: "2026-12-29T07:00:00.000Z", version: 1, state: "ready", at: "2026-12-30T03:00:00.000Z", jira: "checked",
      thresholdMinutes: 360, loggedMinutes: 60, cleanMinutes: 360, missingMinutes: 0, cleanLines: 3, totalLines: 4,
      lines: ids.map((entryId, i) => ({ entryId, reasons: i === 3 ? ["duration_missing"] : [] })),
    });
  });

  it("không check: không gọi Jira; check=missing đọc một lần; nháp đổi thì chỉ hỏi ticket mới", async () => {
    s.turnOn();
    s.seed(TODAY, [{ durationMinutes: 400 }]);
    expect(await s.see(TODAY, "none")).toMatchObject({ state: "unchecked", jira: "unchecked", loggedMinutes: null, missingMinutes: null, cleanLines: 0 });
    expect(s.reads()).toEqual([0, 0]);
    expect(await s.see()).toMatchObject({ state: "ready" });
    expect(s.reads()).toEqual([1, 1]);
    s.seed(TODAY, [{ durationMinutes: 300 }]);
    expect(await s.see()).toMatchObject({ state: "below_threshold", missingMinutes: 60, version: 2 });
    expect(s.reads()).toEqual([1, 1]);
    s.seed(TODAY, [{ durationMinutes: 300 }, { logTicket: "SM-2", durationMinutes: 60 }]);
    expect(await s.see()).toMatchObject({ state: "ready", cleanLines: 2 });
    expect(s.reads()).toEqual([1, 2]);
    expect(await s.see(TODAY, "none")).toMatchObject({ state: "ready" });
  });

  it("app vừa ghi worklog thì đọc lại worklog của ngày, không đọc lại ticket", async () => {
    s.turnOn();
    s.seed(TODAY, [{ durationMinutes: 400 }]);
    await s.see();
    s.cache.forgetDays(MAI);
    expect(await s.see(TODAY, "none")).toMatchObject({ state: "unchecked" });
    await s.see();
    expect(s.reads()).toEqual([2, 1]);
  });

  it("AC-8 Jira lỗi: vẫn nói giờ hẹn và lý do tự biết; không hỏi lại mỗi lần lưu; Kiểm lại thì hỏi ngay", async () => {
    s.turnOn();
    const [, noTime] = s.seed(TODAY, [{}, { durationMinutes: null }]);
    s.jira.setWorklogs(PAT, { unreachable: "timeout" });
    const failed = await s.see();
    expect(failed).toMatchObject({ state: "unchecked", jira: "unchecked", at: "2026-12-30T03:00:00.000Z", loggedMinutes: null });
    expect(failed.lines[1]).toEqual({ entryId: noTime, reasons: ["duration_missing"] });
    expect(s.reads()).toEqual([1, 0]);
    s.worklogs([]);
    expect(await s.see()).toMatchObject({ state: "unchecked" });
    expect(s.reads()).toEqual([1, 0]);
    expect(await s.see(TODAY, "fresh")).toMatchObject({ jira: "checked", state: "below_threshold", missingMinutes: 240 });
    s.jira.setIssueRead(PAT, { key: "SM-1", status: 503 });
    expect(await s.see(TODAY, "fresh")).toMatchObject({ state: "unchecked", loggedMinutes: 0 });
  });

  it("request bị huỷ không tính là Jira lỗi", async () => {
    s.turnOn();
    s.seed(TODAY, [{ durationMinutes: 400 }]);
    const aborted = new AbortController();
    s.jira.setWorklogs(PAT, { unreachable: "network" });
    aborted.abort();
    await s.see(TODAY, "missing", aborted.signal);
    s.worklogs([]);
    expect(await s.see()).toMatchObject({ state: "ready" });
  });

  it("nháp không dòng nào có ticket: vẫn đọc worklog của ngày, Kiểm lại không trả số cũ", async () => {
    s.turnOn();
    s.seed(TODAY, [{ logTicket: null, ticketSource: null }]);
    expect(await s.see()).toMatchObject({ state: "no_clean_line", jira: "checked", loggedMinutes: 0 });
    s.worklogs([{ started: "2026-12-29T09:00:00.000+0700", minutes: 120 }]);
    expect(await s.see(TODAY, "fresh")).toMatchObject({ jira: "checked", loggedMinutes: 120, missingMinutes: 240 });
    expect(s.reads()).toEqual([2, 0]);
  });

  it("đọc ticket của dòng có thể log trước; một ticket lỗi thì dừng và không hỏi lại ở lần lưu kế", async () => {
    s.turnOn();
    s.jira.setIssueRead(PAT, { key: "SM-2", status: 503 });
    s.seed(TODAY, [{ logTicket: "SM-2", durationMinutes: null }, { logTicket: "SM-1", durationMinutes: 400 }]);
    expect(await s.see()).toMatchObject({ jira: "unchecked", state: "ready", cleanLines: 1 });
    expect(s.reads()).toEqual([1, 2]);
    await s.see();
    expect(s.reads()).toEqual([1, 2]);
  });

  it("AC-3 giờ hẹn ở bảng nháp tính cả ngày nghỉ; dòng trùng mô tả với worklog tool đã gửi thì ở lại", async () => {
    s.turnOn();
    s.dayOffs.mark(MAI, D("2026-12-30"), "2026-12-29T07:00:00.000Z");
    s.worklogs([{ started: "2026-12-29T09:00:00.000+0700", minutes: 300, key: "SM-1" }]);
    s.seed(TODAY, [{}]);
    s.comments.set("Việc 0");
    expect(await s.see()).toMatchObject({ at: "2026-12-31T03:00:00.000Z", lines: [{ reasons: ["possible_duplicate"] }] });
  });

  it("AC-9 giữ một dòng thì không tính vào ngưỡng; giữ cả ngày", async () => {
    s.turnOn();
    const ids = s.seed(TODAY, [{ durationMinutes: 300 }, { logTicket: "SM-2", durationMinutes: 60 }]);
    s.drafts.setHeld(MAI, [ids[1]!], true);
    expect(await s.see()).toMatchObject({ state: "below_threshold", missingMinutes: 60, cleanLines: 1, lines: [{ reasons: [] }, { reasons: ["held"] }] });
    s.drafts.setHeld(MAI, ids, true);
    expect(await s.see()).toMatchObject({ state: "all_held", cleanLines: 0 });
  });

  it("AC-10 đã qua giờ: nháp cũ, kể cả vừa bật hay vừa đổi giờ, không hỏi Jira", async () => {
    s.turnOn();
    s.seed(FRIDAY, [{}]);
    expect(await s.see(FRIDAY)).toMatchObject({ state: "passed", at: "2026-12-28T03:00:00.000Z", lines: [], totalLines: 1 });
    s.seed(TODAY, [{}]);
    s.turnOn([{ weekday: 2, time: "13:59", when: "same_day" }]);
    expect(await s.see()).toMatchObject({ state: "passed", at: "2026-12-29T06:59:00.000Z" });
    s.turnOn([{ weekday: 2, time: "14:01", when: "same_day" }]);
    expect((await s.see(TODAY, "none")).state).toBe("unchecked");
    expect(s.reads()).toEqual([0, 0]);
  });

  it("các trạng thái không cần xét dòng: tắt, thứ không hẹn, mất kết nối, nháp trống, chưa có bộ rule", async () => {
    s.seed(TODAY, [{}]);
    expect(await s.see()).toMatchObject({ state: "off", at: null, thresholdMinutes: null, lines: [] });
    s.turnOn();
    expect(await s.see("2026-12-26")).toMatchObject({ state: "weekday_off", at: null });
    expect(await s.see("2026-12-28")).toMatchObject({ state: "passed" });
    s.holder.rules = null;
    expect(await s.see(TODAY, "none")).toMatchObject({ state: "no_rules", lines: [{ reasons: ["outside_rules"] }] });
    s.holder.rules = { ...RULES, rows: [] };
    expect(await s.see(TODAY, "none")).toMatchObject({ state: "no_rules" });
    s.drafts.writeDays(MAI, [{ date: TODAY, version: 9, entries: [] }], "2026-12-29T03:00:00.000Z");
    expect(await s.see()).toMatchObject({ state: "empty", at: "2026-12-30T03:00:00.000Z", totalLines: 0 });
    s.disconnect();
    expect(await s.see()).toMatchObject({ state: "connection_lost" });
    expect(s.reads()).toEqual([0, 0]);
    s.set.set(MAI, { enabled: false });
    expect(await s.see()).toMatchObject({ state: "off" });
  });

  it("token bị Jira từ chối giữa chừng → connection_lost", async () => {
    s.turnOn();
    s.seed(TODAY, [{}]);
    s.jira.setWorklogs(PAT, { status: 401 });
    expect(await s.see()).toMatchObject({ state: "connection_lost" });
  });

  it("ngày sai hoặc sau hôm nay → invalid_date", async () => {
    for (const date of ["2026-12-30", "29/12/2026"]) expect(await s.preview.preview(MAI, date, "missing")).toEqual({ ok: false, error: "invalid_date" });
  });
});
