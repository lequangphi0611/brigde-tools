import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import { FIXED_AI_REPLIES } from "../domain/draft-ai-output.ts";
import type { VnDate } from "../domain/vn-date.ts";
import type { DraftEntryWrite, DraftRuleSet } from "../domain/worklog-draft.ts";
import { SqliteChatRepository } from "../infrastructure/sqlite-chat-repository.ts";
import { SqliteDraftRepository } from "../infrastructure/sqlite-draft-repository.ts";
import type { DraftAiCall, DraftAiRequest, DraftAssistantAi } from "./draft-assistant-ai.port.ts";
import type { ReadMyWorklogDayResult } from "./read-my-worklogs.ts";
import { SendChatMessage } from "./send-chat-message.ts";

const MAI = 7;
const AN = 8;
const D = (s: string) => s as VnDate;
const TODAY = D("2026-12-11");
const RULES: DraftRuleSet = {
  ruleSetId: 3,
  version: 2,
  instruction: "Description tiếng Việt, ngắn.",
  rows: [{ project: "Sao Mai", kind: "A", defaultLogTicket: "SM-1", workTypeTickets: [], signals: { jiraPrefixes: ["SM"], repos: ["sao-mai/web"], keywords: [] }, referencePatterns: [] }],
};

type Step = DraftAiCall | (() => Promise<DraftAiCall>);

class FakeAi implements DraftAssistantAi {
  statusOf: "ready" | "key_not_set" | "base_url_not_set" = "ready";
  steps: Step[] = [];
  requests: DraftAiRequest[] = [];
  status(): "ready" | "key_not_set" | "base_url_not_set" {
    return this.statusOf;
  }
  async draft(_userId: number, request: DraftAiRequest): Promise<DraftAiCall> {
    this.requests.push(request);
    const step = this.steps.shift();
    if (step === undefined) return { ok: false, reason: "failed" };
    return typeof step === "function" ? step() : step;
  }
}

const ops = (operations: unknown[], message = "Đã ghi nháp.") => ({ ok: true as const, model: "claude-mai-test", output: { kind: "operations", message, operations } });
const entry = (date: string, over: Record<string, unknown> = {}) => ({ date, logTicket: "SM-1", workRef: null, durationMinutes: 90, description: "Sửa form đăng ký", ...over });

describe("095 SendChatMessage (D-8, AC-11, AC-12)", () => {
  let db: Database;
  let clock: ControllableClock;
  let drafts: SqliteDraftRepository;
  let chats: SqliteChatRepository;
  let ai: FakeAi;
  let jiraCalls: number;
  let jira: (date: string) => ReadMyWorklogDayResult;
  let rules: DraftRuleSet | null;
  let logs: string[];
  let useCase: SendChatMessage;

  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    clock = new ControllableClock();
    clock.set("2026-12-11T03:00:00Z"); // 10:00 giờ VN, thứ Sáu 11/12/2026
    drafts = new SqliteDraftRepository(db);
    chats = new SqliteChatRepository(db);
    ai = new FakeAi();
    jiraCalls = 0;
    jira = (date) => ({
      ok: true,
      day: { date: D(date), today: TODAY, readAt: "2026-12-11T03:00:00.000Z", readTime: "10:00", totalSeconds: 3600, worklogs: [{ id: "1", issueKey: "SM-9", issueSummary: "Họp", startedAt: "x", startTime: "09:00", timeSpentSeconds: 3600, issueUrl: null }] },
    } as unknown as ReadMyWorklogDayResult);
    rules = RULES;
    logs = [];
    useCase = new SendChatMessage({
      drafts,
      chats,
      rules: { current: () => rules },
      ai,
      worklogs: {
        day: async (_u, date) => {
          jiraCalls += 1;
          return jira(date ?? TODAY);
        },
      },
      unitOfWork: new SqliteUnitOfWork(db),
      clock,
      log: (l) => logs.push(l),
      elapsedMs: () => 0,
    });
  });

  const seed = (date: VnDate, rows: Partial<DraftEntryWrite>[], version = 1) =>
    drafts.writeDays(MAI, [{ date, version, entries: rows.map((r, i) => ({ id: null, date, position: i, logTicket: "SM-1", workRef: null, durationMinutes: 60, description: `d${i}`, ticketSource: "rules", aiOrigin: null, ...r })) }], "2026-12-10T03:00:00.000Z")[0] ?? [];
  const messageCount = () => (db.raw.prepare("SELECT COUNT(*) AS n FROM worklog_chat_message").get() as { n: number }).n;

  it("operations add: ghi nháp + aiOrigin, bảng trong chat là ảnh chụp, focusDate, changedDates, hai tin, một dòng log", async () => {
    ai.steps.push(ops([{ op: "add", entryId: null, entry: entry("2026-12-11", { workRef: "sao-mai/web#12" }) }]));
    const r = await useCase.send(MAI, { text: "sáng sửa form đăng ký sao-mai/web#12 1h30", boardDate: "2026-12-11" });
    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(r.focusDate).toBe("2026-12-11");
    expect(r.changedDates).toEqual(["2026-12-11"]);
    const [user, assistant] = r.messages;
    expect(user).toMatchObject({ role: "user", text: "sáng sửa form đăng ký sao-mai/web#12 1h30", createdTime: "10:00" });
    expect(user.kind).toBeUndefined();
    const saved = drafts.entriesOfDates(MAI, [TODAY]);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ logTicket: "SM-1", workRef: "sao-mai/web#12", durationMinutes: 90, ticketSource: "rules" });
    expect(saved[0]?.aiOrigin).toMatchObject({ userText: "sáng sửa form đăng ký sao-mai/web#12 1h30", ruleSetId: 3, ruleVersion: 2, model: "claude-mai-test", at: "2026-12-11T03:00:00.000Z" });
    expect(drafts.versionsOf(MAI, [TODAY]).get(TODAY)).toBe(1);
    expect(assistant).toMatchObject({ role: "assistant", text: "Đã ghi nháp.", kind: "operations", focusDate: "2026-12-11" });
    expect(assistant.table).toEqual({
      snapshotAt: "2026-12-11T03:00:00.000Z",
      rows: [{ entryId: saved[0]?.id, date: "2026-12-11", logTicket: "SM-1", workRef: "sao-mai/web#12", durationMinutes: 90, description: "Sửa form đăng ký", change: "added", ticketSource: "rules" }],
      totals: [{ date: "2026-12-11", draftMinutes: 90, loggedSeconds: 3600 }],
    });
    expect(JSON.stringify(r)).not.toContain("aiOrigin");
    expect(logs).toEqual(["[worklog-ai] TURN user=7 kind=operations ops=1 ms=0"]);
    expect(messageCount()).toBe(2);
  });

  it("prompt: bộ rule + instruction, nháp 31 ngày, đã log của boardDate, 6 tin gần nhất, tin mới; schema có cấu trúc", async () => {
    seed(TODAY, [{ description: "trong cửa sổ" }]);
    seed(D("2026-11-10"), [{ description: "ngoài cửa sổ" }]);
    for (let i = 0; i < 4; i++) ai.steps.push({ ok: true, model: "m", output: { kind: "clarify", message: `hỏi ${i}`, operations: [] } });
    for (let i = 0; i < 4; i++) await useCase.send(MAI, { text: `tin ${i}`, boardDate: "2026-12-11" });
    const content = JSON.parse(ai.requests[3]?.content ?? "{}");
    expect(content.now).toEqual({ date: "2026-12-11", time: "10:00", weekday: "Friday" });
    expect(content.ruleSet.instruction).toBe("Description tiếng Việt, ngắn.");
    expect(content.drafts.map((d: { description: string }) => d.description)).toEqual(["trong cửa sổ"]);
    expect(content.logged).toEqual({ date: "2026-12-11", worklogs: [{ issueKey: "SM-9", summary: "Họp", minutes: 60 }] });
    expect(content.recentMessages).toHaveLength(6);
    expect(content.recentMessages[0]).toEqual({ role: "user", text: "tin 0" });
    expect(content.message).toBe("tin 3");
    expect(ai.requests[0]?.outputSchema).toMatchObject({ type: "object" });
  });

  it("chưa có bộ rule: aiOrigin ruleSetId/ruleVersion null; ticket người dùng gõ → user, ticket lạ → outside", async () => {
    rules = null;
    ai.steps.push(ops([{ op: "add", entryId: null, entry: entry("2026-12-11", { logTicket: "ab-7" }) }, { op: "add", entryId: null, entry: entry("2026-12-11", { logTicket: "ZZ-1" }) }]));
    const r = await useCase.send(MAI, { text: "fix AB-7 1h", boardDate: "2026-12-11" });
    expect(r.ok).toBe(true);
    const saved = drafts.entriesOfDates(MAI, [TODAY]);
    expect(saved.map((e) => [e.logTicket, e.ticketSource])).toEqual([["AB-7", "user"], ["ZZ-1", "outside"]]);
    expect(saved[0]?.aiOrigin).toMatchObject({ ruleSetId: null, ruleVersion: null });
  });

  it("update đổi ngày chạm hai ngày, delete mang bản trước khi xoá; loggedSeconds chỉ cho boardDate; focusDate = thao tác cuối", async () => {
    const [a, b] = seed(D("2026-12-10"), [{ description: "a" }, { description: "b" }]);
    ai.steps.push(ops([{ op: "update", entryId: a, entry: entry("2026-12-11", { description: "a sang hôm nay" }) }, { op: "delete", entryId: b, entry: null }]));
    const r = await useCase.send(MAI, { text: "dời", boardDate: "2026-12-11" });
    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(r.changedDates).toEqual(["2026-12-10", "2026-12-11"]);
    expect(r.focusDate).toBe("2026-12-10");
    expect(r.messages[1].table?.rows.map((x) => [x.entryId, x.change, x.date])).toEqual([[a, "updated", "2026-12-11"], [b, "deleted", "2026-12-10"]]);
    expect(r.messages[1].table?.totals).toEqual([{ date: "2026-12-10", draftMinutes: 0, loggedSeconds: null }, { date: "2026-12-11", draftMinutes: 90, loggedSeconds: 3600 }]);
    expect(drafts.versionsOf(MAI, [D("2026-12-10"), TODAY])).toEqual(new Map([["2026-12-10", 2], ["2026-12-11", 1]]));
  });

  it("kind khác operations: chữ cố định, không đụng nháp, focusDate null, changedDates rỗng", async () => {
    ai.steps.push({ ok: true, model: "m", output: { kind: "off_topic", message: "bỏ qua", operations: [{ op: "delete", entryId: 1, entry: null }] } });
    const r = await useCase.send(MAI, { text: "thời tiết?", boardDate: "2026-12-11" });
    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(r.messages[1]).toMatchObject({ text: FIXED_AI_REPLIES.off_topic, kind: "off_topic", focusDate: null });
    expect(r.messages[1].table).toBeUndefined();
    expect(r).toMatchObject({ focusDate: null, changedDates: [] });
    expect(logs).toEqual(["[worklog-ai] TURN user=7 kind=off_topic ops=0 ms=0"]);
  });

  it("chữ rỗng, quá 2000, boardDate sai hoặc tương lai: không gọi AI, không đọc Jira, không log", async () => {
    expect(await useCase.send(MAI, { text: "   ", boardDate: "2026-12-11" })).toEqual({ ok: false, error: "empty_message" });
    expect(await useCase.send(MAI, { text: "x".repeat(2001), boardDate: "2026-12-11" })).toEqual({ ok: false, error: "message_too_long", max: 2000 });
    expect(await useCase.send(MAI, { text: "x", boardDate: "2026-12-12" })).toEqual({ ok: false, error: "invalid_date" });
    expect(await useCase.send(MAI, { text: "x", boardDate: "11/12/2026" })).toEqual({ ok: false, error: "invalid_date" });
    expect(ai.requests).toHaveLength(0);
    expect(jiraCalls).toBe(0);
    expect(logs).toEqual([]);
  });

  it("key chưa dùng được → ai_unavailable, không gọi AI, không đọc Jira; draft trả lý do key → ai_unavailable", async () => {
    ai.statusOf = "key_not_set";
    expect(await useCase.send(MAI, { text: "x", boardDate: "2026-12-11" })).toEqual({ ok: false, error: "ai_unavailable", reason: "key_not_set" });
    expect(ai.requests).toHaveLength(0);
    expect(jiraCalls).toBe(0);
    ai.statusOf = "ready";
    ai.steps.push({ ok: false, reason: "key_needs_reentry" });
    expect(await useCase.send(MAI, { text: "x", boardDate: "2026-12-11" })).toEqual({ ok: false, error: "ai_unavailable", reason: "key_needs_reentry" });
    expect(logs).toEqual(["[worklog-ai] TURN user=7 failed=key_not_set ms=0", "[worklog-ai] TURN user=7 failed=key_needs_reentry ms=0"]);
    expect(messageCount()).toBe(0);
  });

  it("đọc Jira lỗi → logged unavailable, lượt vẫn chạy; bảng loggedSeconds null", async () => {
    jira = () => ({ ok: false, error: "not_connected" }) as unknown as ReadMyWorklogDayResult;
    ai.steps.push(ops([{ op: "add", entryId: null, entry: entry("2026-12-11") }]));
    const r = await useCase.send(MAI, { text: "x", boardDate: "2026-12-11" });
    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(JSON.parse(ai.requests[0]?.content ?? "{}").logged).toEqual({ date: "2026-12-11", unavailable: true });
    expect(r.messages[1].table?.totals[0]?.loggedSeconds).toBeNull();
  });

  it("lỗi AI → ai_failed { reason }; đầu ra sai, entryId lạ, dòng sai, quá 30 thao tác → bad_output; không ghi nháp, không lưu tin", async () => {
    ai.steps.push({ ok: false, reason: "timeout" }, { ok: false, reason: "key_rejected" });
    expect(await useCase.send(MAI, { text: "x", boardDate: "2026-12-11" })).toEqual({ ok: false, error: "ai_failed", reason: "timeout" });
    expect(await useCase.send(MAI, { text: "x", boardDate: "2026-12-11" })).toEqual({ ok: false, error: "ai_failed", reason: "key_rejected" });
    const bad = [
      { ok: true as const, model: "m", output: { kind: "operations", message: "" } },
      ops([{ op: "delete", entryId: 999, entry: null }]),
      ops([{ op: "add", entryId: null, entry: entry("2026-12-11", { durationMinutes: 0 }) }]),
      ops(Array.from({ length: 31 }, () => ({ op: "add", entryId: null, entry: entry("2026-12-11") }))),
    ];
    for (const step of bad) {
      ai.steps.push(step);
      expect(await useCase.send(MAI, { text: "x", boardDate: "2026-12-11" })).toEqual({ ok: false, error: "ai_failed", reason: "bad_output" });
    }
    expect(drafts.entriesOfDates(MAI, [TODAY])).toEqual([]);
    expect(messageCount()).toBe(0);
  });

  it("future_date (đủ danh sách) và too_many_entries { date, max: 30 } → không áp phần nào", async () => {
    ai.steps.push(ops([{ op: "add", entryId: null, entry: entry("2026-12-11") }, { op: "add", entryId: null, entry: entry("2026-12-13") }, { op: "add", entryId: null, entry: entry("2026-12-12") }]));
    expect(await useCase.send(MAI, { text: "x", boardDate: "2026-12-11" })).toEqual({ ok: false, error: "future_date", dates: ["2026-12-12", "2026-12-13"] });
    seed(TODAY, Array.from({ length: 30 }, () => ({})));
    ai.steps.push(ops([{ op: "add", entryId: null, entry: entry("2026-12-11") }]));
    expect(await useCase.send(MAI, { text: "x", boardDate: "2026-12-11" })).toEqual({ ok: false, error: "too_many_entries", date: "2026-12-11", max: 30 });
    expect(drafts.entriesOfDates(MAI, [TODAY])).toHaveLength(30);
    expect(messageCount()).toBe(0);
    expect(logs.at(-1)).toBe("[worklog-ai] TURN user=7 failed=too_many_entries ms=0");
  });

  it("nháp ngày bị chạm đổi phiên bản trong lúc AI chạy → draft_changed, không ghi nháp, không lưu tin", async () => {
    const [a] = seed(D("2026-12-10"), [{ description: "a" }]);
    ai.steps.push(async () => {
      drafts.writeDays(MAI, [{ date: D("2026-12-10"), version: 2, entries: [] }], "2026-12-11T03:00:00.000Z");
      return ops([{ op: "update", entryId: a, entry: entry("2026-12-11") }]);
    });
    expect(await useCase.send(MAI, { text: "x", boardDate: "2026-12-11" })).toEqual({ ok: false, error: "draft_changed" });
    expect(drafts.entriesOfDates(MAI, [TODAY])).toEqual([]);
    expect(messageCount()).toBe(0);
  });

  it("nháp quá trần prompt: bỏ ngày cũ nhất, AI không sửa được dòng đã bỏ; chỉ ngày của bảng mà vẫn quá → ai_failed failed, không gọi AI", async () => {
    const long = "x".repeat(990);
    const [oldId] = seed(D("2026-12-01"), Array.from({ length: 30 }, () => ({ description: long })));
    for (const d of ["2026-12-05", "2026-12-08", "2026-12-11"]) seed(D(d), Array.from({ length: 30 }, () => ({ description: long })));
    ai.steps.push(ops([{ op: "delete", entryId: oldId, entry: null }]));
    expect(await useCase.send(MAI, { text: "bỏ dòng 1/12", boardDate: "2026-12-11" })).toEqual({ ok: false, error: "ai_failed", reason: "bad_output" });
    const sent = JSON.parse(ai.requests.at(-1)!.content) as { drafts: { date: string }[] };
    expect([...new Set(sent.drafts.map((d) => d.date))]).toEqual(["2026-12-05", "2026-12-08", "2026-12-11"]);

    seed(D("2026-12-10"), Array.from({ length: 30 }, () => ({ description: "y".repeat(4000) })));
    const calls = ai.requests.length;
    expect(await useCase.send(MAI, { text: "x", boardDate: "2026-12-10" })).toEqual({ ok: false, error: "ai_failed", reason: "failed" });
    expect(ai.requests).toHaveLength(calls);
    expect(logs.at(-1)).toBe("[worklog-ai] TURN user=7 failed=drafts_too_large ms=0");
    expect(messageCount()).toBe(0);
  });

  it("thêm vào ngày ngoài cửa sổ 31 ngày: đọc mới ngày đó, thêm cuối ngày", async () => {
    seed(D("2026-11-01"), [{ description: "cũ" }], 4);
    ai.steps.push(ops([{ op: "add", entryId: null, entry: entry("2026-11-01") }]));
    const r = await useCase.send(MAI, { text: "1/11 sửa form 1h30", boardDate: "2026-12-11" });
    expect(r.ok).toBe(true);
    expect(drafts.entriesOfDates(MAI, [D("2026-11-01")]).map((e) => e.description)).toEqual(["cũ", "Sửa form đăng ký"]);
    expect(drafts.versionsOf(MAI, [D("2026-11-01")]).get(D("2026-11-01"))).toBe(5);
  });

  it("một lượt một lúc mỗi người: lượt thứ hai → turn_in_progress (không gọi AI); người khác không bị chặn; khoá nhả sau lượt", async () => {
    let release: (c: DraftAiCall) => void = () => {};
    ai.steps.push(() => new Promise<DraftAiCall>((res) => (release = res)));
    const first = useCase.send(MAI, { text: "x", boardDate: "2026-12-11" });
    await new Promise((r) => setTimeout(r, 0));
    expect(await useCase.send(MAI, { text: "y", boardDate: "2026-12-11" })).toEqual({ ok: false, error: "turn_in_progress" });
    ai.steps.push({ ok: true, model: "m", output: { kind: "clarify", message: "Bạn làm bao lâu?", operations: [] } });
    expect((await useCase.send(AN, { text: "z", boardDate: "2026-12-11" })).ok).toBe(true);
    release({ ok: true, model: "m", output: { kind: "clarify", message: "?", operations: [] } });
    expect((await first).ok).toBe(true);
    expect(ai.requests).toHaveLength(2);
    ai.steps.push({ ok: true, model: "m", output: { kind: "clarify", message: "?", operations: [] } });
    expect((await useCase.send(MAI, { text: "lại", boardDate: "2026-12-11" })).ok).toBe(true);
  });

  it("xoá tin quá 7 ngày ở đầu lượt; nháp không bị đụng", async () => {
    seed(TODAY, [{ description: "giữ" }]);
    ai.steps.push({ ok: true, model: "m", output: { kind: "clarify", message: "?", operations: [] } });
    await useCase.send(MAI, { text: "cũ", boardDate: "2026-12-11" });
    clock.set("2026-12-18T03:00:01Z");
    ai.steps.push({ ok: true, model: "m", output: { kind: "clarify", message: "?", operations: [] } });
    await useCase.send(MAI, { text: "mới", boardDate: "2026-12-11" });
    expect(JSON.parse(ai.requests[1]?.content ?? "{}").recentMessages).toEqual([]);
    expect(messageCount()).toBe(2);
    expect(drafts.entriesOfDates(MAI, [TODAY]).map((e) => e.description)).toEqual(["giữ"]);
  });
});
