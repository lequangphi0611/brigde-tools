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
import { SqliteEditExampleRepository } from "../infrastructure/sqlite-edit-example-repository.ts";
import type { EditExampleContent } from "../domain/edit-example.ts";
import type { AiCredentialReason, DraftAiCall, DraftAiRequest, DraftAssistantAi } from "./draft-assistant-ai.port.ts";
import { AnswerQuestion } from "./answer-question.ts";
import type { ReadMyWorklogDayResult, ReadMyWorklogsResult } from "./read-my-worklogs.ts";
import { LogBatchGate } from "./log-batch-gate.ts";
import { SendChatMessage } from "./send-chat-message.ts";
import { questionAnswerViewOf } from "./draft-views.ts";

const MAI = 7;
const AN = 8;
const D = (s: string) => s as VnDate;
const TODAY = D("2026-12-11");
const RULES: DraftRuleSet = {
  ruleSetId: 3,
  version: 2,
  instruction: "Description tiếng Việt, ngắn.",
  rows: [{ project: "Sao Mai", kind: "A", defaultLogTicket: "SM-1", workTypeTickets: [], signals: { jiraPrefixes: ["SM"], repos: ["sao-mai/web"], keywords: [] } }],
};

type Step = DraftAiCall | (() => Promise<DraftAiCall>);

class FakeAi implements DraftAssistantAi {
  statusOf: "ready" | AiCredentialReason = "ready";
  steps: Step[] = [];
  requests: DraftAiRequest[] = [];
  status(): "ready" | AiCredentialReason {
    return this.statusOf;
  }
  async draft(_userId: number, request: DraftAiRequest): Promise<DraftAiCall> {
    this.requests.push(request);
    const step = this.steps.shift();
    if (step === undefined) return { ok: false, reason: "failed" };
    return typeof step === "function" ? step() : step;
  }
}

const ops = (operations: unknown[], message = "Đã ghi nháp.") => ({ ok: true as const, keySource: "user" as const, model: "claude-mai-test", output: { kind: "operations", message, operations } });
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
  let reported: unknown[];
  let rangeCalls: Array<{ userId: number; from: string; to: string }>;
  let examples: SqliteEditExampleRepository;
  let versionOf: (u: number, id: number, v: number) => DraftRuleSet | null;
  let versionReads: string[];
  let range: (signal?: AbortSignal) => Promise<ReadMyWorklogsResult>;
  let useCase: SendChatMessage;
  let gate: LogBatchGate;

  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    clock = new ControllableClock();
    clock.set("2026-12-11T03:00:00Z"); // 10:00 giờ VN, thứ Sáu 11/12/2026
    drafts = new SqliteDraftRepository(db);
    chats = new SqliteChatRepository(db);
    examples = new SqliteEditExampleRepository(db);
    versionOf = (_u, id, v) => (id === RULES.ruleSetId ? { ...RULES, version: v } : null);
    versionReads = [];
    ai = new FakeAi();
    jiraCalls = 0;
    jira = (date) => ({
      ok: true,
      day: { date: D(date), today: TODAY, readAt: "2026-12-11T03:00:00.000Z", readTime: "10:00", totalSeconds: 3600, worklogs: [{ id: "1", issueKey: "SM-9", issueSummary: "Họp", startedAt: "x", startTime: "09:00", timeSpentSeconds: 3600, issueUrl: null, description: "Ghi chú đã log trên Jira" }] },
    } as unknown as ReadMyWorklogDayResult);
    rules = RULES;
    logs = [];
    reported = [];
    rangeCalls = [];
    range = async () => ({
      ok: true,
      today: TODAY,
      readAt: "2026-12-11T03:00:00.000Z",
      readTime: "10:00",
      days: [
        { date: D("2026-12-07"), totalSeconds: 25_200, worklogs: [{ id: "1", issueKey: "SM-1", issueSummary: "Log", startedAt: "2026-12-07T02:00:00.000Z", startTime: "09:00", timeSpentSeconds: 25_200, issueUrl: "https://j.test/browse/SM-1", description: null }] },
        { date: D("2026-12-08"), totalSeconds: 10_800, worklogs: [{ id: "2", issueKey: "XY-9", issueSummary: null, startedAt: "2026-12-08T06:30:00.000Z", startTime: "13:30", timeSpentSeconds: 10_800, issueUrl: "https://j.test/browse/XY-9", description: null }] },
        { date: D("2026-12-09"), totalSeconds: 0, worklogs: [] },
        { date: D("2026-12-10"), totalSeconds: 0, worklogs: [] },
        { date: TODAY, totalSeconds: 0, worklogs: [] },
      ],
    });
    const rulesReader = { current: () => rules };
    gate = new LogBatchGate();
    useCase = new SendChatMessage({
      errors: { report: (e) => void reported.push(e) },
      batchGate: gate,
      answerQuestion: new AnswerQuestion({
        rules: rulesReader,
        worklogs: {
          range: async (userId, from, to, opts) => {
            rangeCalls.push({ userId, from, to });
            return range(opts?.signal);
          },
        },
        dayOffs: { listBetween: () => [D("2026-12-09")] },
        clock,
      }),
      drafts,
      chats,
      rules: rulesReader,
      examples,
      ruleVersions: {
        of: (u, id, v) => {
          versionReads.push(`${u}:${id}:${v}`);
          return versionOf(u, id, v);
        },
      },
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
    drafts.writeDays(MAI, [{ date, version, entries: rows.map((r, i) => ({ id: null, date, position: i, logTicket: "SM-1", workRef: null, durationMinutes: 60, description: `d${i}`, ticketSource: "rules", aiOrigin: null, dateGuessed: false, held: false, uncertain: false, ...r })) }], "2026-12-10T03:00:00.000Z")[0] ?? [];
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
    expect(logs).toEqual(["[worklog-ai] TURN user=7 kind=operations ops=1 ex=0 ms=0 key=user"]);
    expect(messageCount()).toBe(2);
  });

  it("prompt: bộ rule + instruction, nháp 31 ngày, đã log của boardDate, 6 tin gần nhất, tin mới; schema có cấu trúc", async () => {
    seed(TODAY, [{ description: "trong cửa sổ" }]);
    seed(D("2026-11-10"), [{ description: "ngoài cửa sổ" }]);
    for (let i = 0; i < 4; i++) ai.steps.push({ ok: true, keySource: "user", model: "m", output: { kind: "clarify", message: `hỏi ${i}`, operations: [] } });
    for (let i = 0; i < 4; i++) await useCase.send(MAI, { text: `tin ${i}`, boardDate: "2026-12-11" });
    const content = JSON.parse(ai.requests[3]?.content ?? "{}");
    expect(content.now).toEqual({ date: "2026-12-11", time: "10:00", weekday: "Friday" });
    expect(content.ruleSet.instruction).toBe("Description tiếng Việt, ngắn.");
    expect(content.drafts.map((d: { description: string }) => d.description)).toEqual(["trong cửa sổ"]);
    expect(content.logged).toEqual({ date: "2026-12-11", worklogs: [{ issueKey: "SM-9", summary: "Họp", minutes: 60 }] });
    expect(ai.requests[3]?.content).not.toContain("Ghi chú đã log"); // (113 D-3) description đã log không vào prompt
    expect(content.recentMessages).toHaveLength(6);
    expect(content.recentMessages[0]).toEqual({ role: "user", date: "2026-12-11", text: "tin 0" });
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
    ai.steps.push({ ok: true, keySource: "user", model: "m", output: { kind: "off_topic", message: "bỏ qua", operations: [{ op: "delete", entryId: 1, entry: null }] } });
    const r = await useCase.send(MAI, { text: "thời tiết?", boardDate: "2026-12-11" });
    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(r.messages[1]).toMatchObject({ text: FIXED_AI_REPLIES.off_topic, kind: "off_topic", focusDate: null });
    expect(r.messages[1].table).toBeUndefined();
    expect(r).toMatchObject({ focusDate: null, changedDates: [] });
    expect(logs).toEqual(["[worklog-ai] TURN user=7 kind=off_topic ops=0 ex=0 ms=0 key=user"]);
  });

  const question = (type: string, over: Record<string, unknown> = {}, message = "Bạn đã log 99h") => ({
    ok: true as const,
    keySource: "user" as const,
    model: "m",
    output: { kind: "question", message, operations: [], question: { type, from: "2026-12-07", to: "2026-12-13", ticket: null, project: null, ...over } },
  });

  it("101 AC-10: câu worklogs hợp lệ → một range với userId của phiên + khoảng đã phân giải; hai tin, payload question; không đụng nháp; dòng log q/status", async () => {
    seed(TODAY, [{ description: "giữ" }]);
    ai.steps.push(question("worklogs"));
    const r = await useCase.send(MAI, { text: "tuần này tôi log bao nhiêu?", boardDate: "2026-12-11" });
    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(rangeCalls).toEqual([{ userId: MAI, from: "2026-12-07", to: "2026-12-11" }]);
    expect(r).toMatchObject({ focusDate: null, changedDates: [] });
    const [, assistant] = r.messages;
    expect(assistant.text).toBe("Từ 07/12 (T2) tới 11/12 (T6, hôm nay): bạn đã log 10h trên Jira, 2 worklog.");
    expect(assistant).toMatchObject({ kind: "question", focusDate: null, answer: { type: "worklogs", status: "answered", link: null, range: { from: "2026-12-07", to: TODAY }, logged: { count: 2, totalSeconds: 36_000, shown: 2 } } });
    expect(assistant.table).toBeUndefined();
    expect(JSON.stringify(r)).not.toContain("99h");
    expect(drafts.versionsOf(MAI, [TODAY]).get(TODAY)).toBe(1);
    expect(drafts.entriesOfDates(MAI, [TODAY]).map((e) => e.description)).toEqual(["giữ"]);
    const stored = chats.messagesOf(chats.openThread(MAI)?.id ?? 0);
    expect(stored.map((m) => m.payload && { ...m.payload, answer: m.payload.answer && questionAnswerViewOf(m.payload.answer) })).toEqual([
      null,
      { kind: "question", focusDate: null, table: null, answer: assistant.answer },
    ]);
    // (113 D-3/D-4) Lưu dạng domain (description null), tin gửi trình duyệt bỏ khoá khi null.
    expect(stored[1]?.payload?.answer?.logged?.rows.map((x) => x.description)).toEqual([null, null]);
    expect(assistant.answer?.logged?.rows.map((x) => "description" in x)).toEqual([false, false]);
    expect(logs).toEqual(["[worklog-ai] TURN user=7 kind=question q=worklogs status=answered ex=0 ms=0 key=user"]);
    expect(logs.join()).not.toMatch(/2026|SM-|Sao Mai|99h|tuần/);
  });

  it("101 AC-10: short_days đọc ngày nghỉ của chính người đó; rule/other_person/unsupported và lỗi tham số không gọi range", async () => {
    ai.steps.push(question("short_days"));
    const sd = await useCase.send(MAI, { text: "tuần này thiếu ngày nào?", boardDate: "2026-12-11" });
    if (!sd.ok) throw new Error(JSON.stringify(sd));
    expect(sd.messages[1].text).toBe(["Từ 07/12 (T2) tới 11/12 (T6, hôm nay): có 2 ngày thiếu giờ.", "- 08/12 (T3): đã log 3h, thiếu 4h", "- 10/12 (T5): đã log 0h, thiếu 7h", "Tính ngày T2–T6 dưới 7h, trừ ngày nghỉ bạn đã đánh dấu và hôm nay."].join("\n"));
    expect(rangeCalls).toHaveLength(1);
    const noRange = [
      question("rule", { project: "Sao Mai" }),
      question("other_person"),
      question("unsupported"),
      { ok: true as const, keySource: "user" as const, model: "m", output: { kind: "question", message: "y", operations: [] } },
      question("worklogs", { from: "2026-10-01" }),
      question("worklogs", { from: "2026-12-14", to: "2026-12-18" }),
      question("worklogs", { ticket: "SM 7" }),
      question("worklogs", { project: "Biển Xanh" }),
    ];
    ai.steps.push(...noRange);
    const statuses: string[] = [];
    for (let i = 0; i < noRange.length; i++) {
      const r = await useCase.send(MAI, { text: `câu ${i}`, boardDate: "2026-12-11" });
      if (!r.ok) throw new Error(JSON.stringify(r));
      statuses.push(`${r.messages[1].answer?.type}:${r.messages[1].answer?.status}`);
    }
    expect(statuses).toEqual(["rule:answered", "other_person:answered", "unsupported:answered", "unsupported:answered", "worklogs:range_too_long", "worklogs:range_future", "worklogs:ticket_invalid", "worklogs:project_not_found"]);
    expect(rangeCalls).toHaveLength(1);
    expect(messageCount()).toBe(18);
  });

  it("101 AC-10: Jira lỗi (từng reason) → lượt thành công với jira_unavailable + reason + link", async () => {
    const want = [
      ["not_connected", "jira_connection"],
      ["needs_reentry", "jira_connection"],
      ["jira_url_not_set", null],
      ["jira_read_failed", null],
    ] as const;
    for (const [reason, link] of want) {
      range = async () => (reason === "jira_read_failed" ? { ok: false, error: reason, read: { kind: "http", status: 500 } } : { ok: false, error: reason });
      ai.steps.push(question("worklogs"));
      const r = await useCase.send(MAI, { text: "x", boardDate: "2026-12-11" });
      if (!r.ok) throw new Error(JSON.stringify(r));
      expect(r.messages[1].answer).toEqual({ type: "worklogs", status: "jira_unavailable", reason, link, range: { from: "2026-12-07", to: TODAY }, logged: null });
    }
    expect(logs.at(-1)).toBe("[worklog-ai] TURN user=7 kind=question q=worklogs status=jira_unavailable ex=0 ms=0 key=user");
  });

  it("101 AC-10: signal huỷ khi đang đọc Jira cho câu trả lời → ai_failed aborted, không lưu gì", async () => {
    const controller = new AbortController();
    range = async () => {
      controller.abort();
      return { ok: false, error: "jira_read_failed", read: { kind: "unreachable", reason: "network" } };
    };
    ai.steps.push(question("worklogs"));
    expect(await useCase.send(MAI, { text: "x", boardDate: "2026-12-11" }, { signal: controller.signal })).toEqual({ ok: false, error: "ai_failed", reason: "aborted" });
    expect(messageCount()).toBe(0);
    expect(logs).toEqual(["[worklog-ai] TURN user=7 failed=aborted ms=0 key=user"]);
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

  it("115 AC-10: shared_key_off (status hoặc draft) → ai_unavailable (không ai_failed), không gọi AI, không đọc Jira; TURN không có key=", async () => {
    ai.statusOf = "shared_key_off";
    expect(await useCase.send(MAI, { text: "x", boardDate: "2026-12-11" })).toEqual({ ok: false, error: "ai_unavailable", reason: "shared_key_off" });
    expect(ai.requests).toHaveLength(0);
    expect(jiraCalls).toBe(0);
    ai.statusOf = "ready";
    ai.steps.push({ ok: false, reason: "shared_key_off" });
    expect(await useCase.send(MAI, { text: "x", boardDate: "2026-12-11" })).toEqual({ ok: false, error: "ai_unavailable", reason: "shared_key_off" });
    expect(logs).toEqual(["[worklog-ai] TURN user=7 failed=shared_key_off ms=0", "[worklog-ai] TURN user=7 failed=shared_key_off ms=0"]);
    expect(messageCount()).toBe(0);
  });

  it("114 AC-12: dòng TURN nối key=<nguồn key> khi lần gọi đã tới provider; thiếu key thì không có key=", async () => {
    ai.steps.push({ ok: true, keySource: "app", model: "app-m", output: { kind: "clarify", message: "?", operations: [] } });
    expect(await useCase.send(MAI, { text: "x", boardDate: "2026-12-11" })).toMatchObject({ ok: true });
    ai.steps.push({ ok: false, reason: "key_rejected", keySource: "user" });
    expect(await useCase.send(MAI, { text: "x", boardDate: "2026-12-11" })).toEqual({ ok: false, error: "ai_failed", reason: "key_rejected" });
    ai.steps.push({ ok: false, reason: "failed", keySource: "app" });
    expect(await useCase.send(MAI, { text: "x", boardDate: "2026-12-11" })).toEqual({ ok: false, error: "ai_failed", reason: "failed" });
    ai.statusOf = "key_not_set";
    expect(await useCase.send(MAI, { text: "x", boardDate: "2026-12-11" })).toEqual({ ok: false, error: "ai_unavailable", reason: "key_not_set" });
    expect(logs).toEqual([
      "[worklog-ai] TURN user=7 kind=clarify ops=0 ex=0 ms=0 key=app",
      "[worklog-ai] TURN user=7 failed=key_rejected ms=0 key=user",
      "[worklog-ai] TURN user=7 failed=failed ms=0 key=app",
      "[worklog-ai] TURN user=7 failed=key_not_set ms=0",
    ]);
    expect(logs.join("\n")).not.toMatch(/app-m|sk-|litellm/);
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
      { ok: true as const, keySource: "user" as const, model: "m", output: { kind: "operations", message: "" } },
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
    expect(logs.at(-1)).toBe("[worklog-ai] TURN user=7 failed=too_many_entries ms=0 key=user");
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

  it("096 D-8: lô log của người này bắt đầu trong lúc AI chạy → batch_in_progress ở bước áp, không ghi nháp, không lưu tin; nhả cổng → lượt sau áp được", async () => {
    ai.steps.push(async () => {
      gate.tryEnter(MAI);
      return ops([{ op: "add", entryId: null, entry: entry("2026-12-11") }]);
    });
    expect(await useCase.send(MAI, { text: "x", boardDate: "2026-12-11" })).toEqual({ ok: false, error: "batch_in_progress" });
    expect(drafts.entriesOfDates(MAI, [TODAY])).toEqual([]);
    expect(messageCount()).toBe(0);
    expect(logs.at(-1)).toBe("[worklog-ai] TURN user=7 failed=batch_in_progress ms=0 key=user");
    ai.steps.push(ops([{ op: "add", entryId: null, entry: entry("2026-12-11") }]));
    gate.leave(MAI);
    expect(await useCase.send(MAI, { text: "x", boardDate: "2026-12-11" })).toMatchObject({ ok: true });
  });

  it("206: lượt đọc nháp giữa lô, lô xong trước khi AI trả lời → draft_changed, không phải bad_output", async () => {
    const [a, b] = seed(TODAY, [{ description: "a" }, { description: "b" }]) as [number, number];
    const rest = (rows: number[]) => seed(TODAY, rows.map((id) => ({ id })), 2);
    gate.tryEnter(MAI);
    gate.hideVersion(MAI, TODAY, 1);
    rest([a, b]);
    const [a2, b2] = drafts.entriesOfDates(MAI, [TODAY]).map((e) => e.id) as [number, number];
    ai.steps.push(async () => {
      rest([b2]);
      gate.leave(MAI);
      return ops([{ op: "update", entryId: a2, entry: entry("2026-12-11") }]);
    });
    expect(await useCase.send(MAI, { text: "x", boardDate: "2026-12-11" })).toEqual({ ok: false, error: "draft_changed" });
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
    expect(reported).toEqual([{ kind: "system", tool: "worklog-assistant", code: "ai_failed", detail: "drafts_too_large", userId: MAI }]); // 221: giới hạn của app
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
    ai.steps.push({ ok: true, keySource: "user", model: "m", output: { kind: "clarify", message: "Bạn làm bao lâu?", operations: [] } });
    expect((await useCase.send(AN, { text: "z", boardDate: "2026-12-11" })).ok).toBe(true);
    release({ ok: true, keySource: "user", model: "m", output: { kind: "clarify", message: "?", operations: [] } });
    expect((await first).ok).toBe(true);
    expect(ai.requests).toHaveLength(2);
    ai.steps.push({ ok: true, keySource: "user", model: "m", output: { kind: "clarify", message: "?", operations: [] } });
    expect((await useCase.send(MAI, { text: "lại", boardDate: "2026-12-11" })).ok).toBe(true);
  });

  it("xoá tin quá 7 ngày ở đầu lượt; nháp không bị đụng", async () => {
    seed(TODAY, [{ description: "giữ" }]);
    ai.steps.push({ ok: true, keySource: "user", model: "m", output: { kind: "clarify", message: "?", operations: [] } });
    await useCase.send(MAI, { text: "cũ", boardDate: "2026-12-11" });
    clock.set("2026-12-18T03:00:01Z");
    ai.steps.push({ ok: true, keySource: "user", model: "m", output: { kind: "clarify", message: "?", operations: [] } });
    await useCase.send(MAI, { text: "mới", boardDate: "2026-12-11" });
    expect(JSON.parse(ai.requests[1]?.content ?? "{}").recentMessages).toEqual([]);
    expect(messageCount()).toBe(2);
    expect(drafts.entriesOfDates(MAI, [TODAY]).map((e) => e.description)).toEqual(["giữ"]);
  });

  describe("099 few-shot (D-6, AC-10)", () => {
    const content = (i: number, over: Partial<EditExampleContent> = {}): EditExampleContent => ({
      ruleSetId: 3,
      ruleVersion: 2,
      userText: `câu ${i}`,
      aiEntry: { logTicket: "SM-1", workRef: null, durationMinutes: 60, description: `ai ${i}` },
      logged: { date: TODAY, logTicket: "SM-1", workRef: null, durationMinutes: 60, description: `log ${i}` },
      createdAt: new Date(Date.UTC(2026, 11, 10, 0, 0, i)).toISOString(),
      ...over,
    });
    const sentExamples = () => (JSON.parse(ai.requests.at(-1)!.content) as { examples: Array<{ message: string }> }).examples;

    it("chỉ ví dụ của chính userId, cùng bộ đang dùng, ánh xạ tương thích; gửi cũ → mới; mỗi phiên bản đọc một lần; dòng TURN có ex=<n>", async () => {
      examples.add(MAI, content(1, { ruleVersion: 1 }), null);
      examples.add(MAI, content(2, { ruleVersion: 1 }), null);
      examples.add(MAI, content(3), null); // phiên bản đang dùng: không đọc lại
      examples.add(MAI, content(4, { ruleVersion: 5 }), null); // không tương thích
      examples.add(MAI, content(5, { ruleSetId: 9 }), null); // bộ khác
      examples.add(AN, content(6), null); // người khác
      versionOf = (_u, id, v) => (v === 5 ? { ...RULES, version: 5, rows: [{ ...RULES.rows[0]!, defaultLogTicket: "SM-9" }] } : id === 3 ? { ...RULES, version: v } : null);
      ai.steps.push({ ok: true, keySource: "user", model: "m", output: { kind: "clarify", message: "?", operations: [] } });
      const r = await useCase.send(MAI, { text: "chiều họp", boardDate: "2026-12-11" });
      expect(r.ok).toBe(true);
      expect(sentExamples().map((e) => e.message)).toEqual(["câu 1", "câu 2", "câu 3"]);
      expect(sentExamples()[0]).toEqual({
        message: "câu 1",
        aiDraft: { logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "ai 1" },
        logged: { logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "log 1" },
      });
      expect(versionReads.sort()).toEqual(["7:3:1", "7:3:5"]);
      expect(logs).toEqual(["[worklog-ai] TURN user=7 kind=clarify ops=0 ex=3 ms=0 key=user"]);
    });

    it("bộ đang dùng null → examples [] không đọc kho; phiên bản không đọc được → không dùng", async () => {
      examples.add(MAI, content(1, { ruleVersion: 1 }), null);
      rules = null;
      ai.steps.push({ ok: true, keySource: "user", model: "m", output: { kind: "clarify", message: "?", operations: [] } });
      await useCase.send(MAI, { text: "chiều họp", boardDate: "2026-12-11" });
      expect(sentExamples()).toEqual([]);
      expect(versionReads).toEqual([]);
      rules = RULES;
      versionOf = () => null;
      ai.steps.push({ ok: true, keySource: "user", model: "m", output: { kind: "clarify", message: "?", operations: [] } });
      await useCase.send(MAI, { text: "chiều họp", boardDate: "2026-12-11" });
      expect(sentExamples()).toEqual([]);
      expect(logs.at(-1)).toBe("[worklog-ai] TURN user=7 kind=clarify ops=0 ex=0 ms=0 key=user");
    });

    it("ví dụ là phụ: kho ví dụ hỏng (StorageError corrupt) → examples [], lượt vẫn chạy và lưu hai tin", async () => {
      const id = examples.add(MAI, content(1), null);
      db.raw.prepare("UPDATE worklog_edit_example SET ai_entry = 'không phải json' WHERE id = ?").run(id);
      ai.steps.push({ ok: true, keySource: "user", model: "m", output: { kind: "clarify", message: "?", operations: [] } });
      const r = await useCase.send(MAI, { text: "chiều họp", boardDate: "2026-12-11" });
      expect(r.ok).toBe(true);
      expect(sentExamples()).toEqual([]);
      expect(messageCount()).toBe(2);
      expect(logs).toEqual(["[worklog-ai] TURN user=7 kind=clarify ops=0 ex=0 ms=0 key=user"]);
    });

    it("ví dụ là phụ: đọc phiên bản bộ rule ném lỗi → ví dụ của phiên bản đó không dùng, ví dụ phiên bản đang dùng vẫn gửi; lượt vẫn chạy", async () => {
      examples.add(MAI, content(1, { ruleVersion: 1 }), null);
      examples.add(MAI, content(2), null);
      versionOf = () => {
        throw new Error("corrupt");
      };
      ai.steps.push({ ok: true, keySource: "user", model: "m", output: { kind: "clarify", message: "?", operations: [] } });
      const r = await useCase.send(MAI, { text: "chiều họp", boardDate: "2026-12-11" });
      expect(r.ok).toBe(true);
      expect(sentExamples().map((e) => e.message)).toEqual(["câu 2"]);
      expect(versionReads).toEqual(["7:3:1"]);
      expect(logs).toEqual(["[worklog-ai] TURN user=7 kind=clarify ops=0 ex=1 ms=0 key=user"]);
    });

    it("tối đa 10 ví dụ mới nhất", async () => {
      for (let i = 1; i <= 13; i += 1) examples.add(MAI, content(i), null);
      ai.steps.push({ ok: true, keySource: "user", model: "m", output: { kind: "clarify", message: "?", operations: [] } });
      await useCase.send(MAI, { text: "chiều họp", boardDate: "2026-12-11" });
      expect(sentExamples().map((e) => e.message)).toEqual(Array.from({ length: 10 }, (_, i) => `câu ${i + 4}`));
    });
  });

  describe("202 ngày đoán", () => {
    const BOARD = "2026-12-08";
    const send = async (operations: unknown[], text: string, boardDate = "2026-12-11") => {
      ai.steps.push(ops(operations));
      const r = await useCase.send(MAI, { text, boardDate });
      if (!r.ok) throw new Error(JSON.stringify(r));
      return r;
    };
    const add = (date: string, dateQuote: string | null) => ({ op: "add", entryId: null, entry: entry(date, { dateQuote }) });
    const rows = () => drafts.entriesBetween(MAI, D("2026-12-01"), TODAY).map((e) => [e.id, e.date, e.dateGuessed]);

    it("AC-1: không nói ngày → ngày của bảng, đánh dấu; tin chat không có lời báo", async () => {
      const r = await send([add("2026-12-11", null)], "sửa form 1h30");
      expect(rows()).toEqual([[r.messages[1].table!.rows[0]!.entryId, "2026-12-11", true]]);
      expect(Object.keys(r.messages[1]).sort()).toEqual(["createdAt", "createdTime", "focusDate", "id", "kind", "role", "table", "text"]);
    });

    it("AC-2: bảng mở ngày khác → dòng vào ngày đó dù AI trả hôm nay; focusDate theo ngày đã chốt", async () => {
      const r = await send([add("2026-12-11", null)], "review 1h", BOARD);
      expect(rows()).toMatchObject([[expect.any(Number), BOARD, true]]);
      expect(r).toMatchObject({ focusDate: BOARD, changedDates: [BOARD] });
    });

    it("AC-3: nói ngày trong tin đang gửi, hoặc trong tin cùng ngày mà bot vừa hỏi lại → rõ", async () => {
      await send([add("2026-12-10", "Hôm qua")], "hôm qua sửa form 1h30");
      ai.steps.push({ ok: true, keySource: "user", model: "m", output: { kind: "clarify", message: "Mấy giờ?", operations: [] } });
      await useCase.send(MAI, { text: "thứ Tư có họp", boardDate: "2026-12-11" });
      await send([add("2026-12-09", "thứ Tư")], "2 tiếng");
      expect(rows().map(([, date, guessed]) => [date, guessed])).toEqual([["2026-12-09", false], ["2026-12-10", false]]);
    });

    it("AC-4: trích chữ không có, hoặc chỉ có trong tin hôm trước → ngày AI chọn nhưng là đoán", async () => {
      ai.steps.push({ ok: true, keySource: "user", model: "m", output: { kind: "clarify", message: "?", operations: [] } });
      clock.set("2026-12-10T03:00:00Z");
      await useCase.send(MAI, { text: "hôm qua họp", boardDate: "2026-12-10" });
      clock.set("2026-12-11T03:00:00Z");
      await send([add("2026-12-09", "hôm qua"), add("2026-12-10", "thứ Năm")], "sửa form 1h");
      expect(rows().map(([, date, guessed]) => [date, guessed])).toEqual([["2026-12-09", true], ["2026-12-10", true]]);
    });

    it("AC-7: trả lời bằng chat → AI thấy đúng các dòng vừa tự để ngày (kể cả sau một lượt sửa thứ khác); dòng sang ngày đúng, hết dấu", async () => {
      const first = await send([add("2026-12-11", null), add("2026-12-11", null), add("2026-12-11", "hôm nay")], "sửa form 1h30, review 1h; hôm nay họp 1h");
      const [a = 0, b = 0, c = 0] = first.messages[1].table!.rows.map((x) => x.entryId);
      await send([{ op: "update", entryId: a, entry: entry("2026-12-11", { dateQuote: null, durationMinutes: 30 }) }], "form 30 phút thôi");
      const move = (entryId: number) => ({ op: "update", entryId, entry: entry("2026-12-10", { dateQuote: "hôm qua" }) });
      await send([move(a), move(b)], "à hôm qua nhé");
      const prompt = JSON.parse(ai.requests.at(-1)!.content);
      expect(prompt.drafts.map((d: Record<string, unknown>) => [d["entryId"], d["dateGuessed"]])).toEqual([[a, true], [b, true], [c, undefined]]);
      expect(prompt.recentMessages.map((m: Record<string, unknown>) => m["assumedDayEntryIds"])).toEqual([undefined, [a, b], undefined, undefined]);
      expect(rows()).toEqual([[a, "2026-12-10", false], [b, "2026-12-10", false], [c, "2026-12-11", false]]);
    });

    it("AC-14: chỉ nói buổi (sáng, chiều) → vẫn là đoán", async () => {
      await send([add("2026-12-11", "sáng"), add("2026-12-11", "chiều")], "sáng sửa form 1h30, chiều review 30p");
      expect(rows().map(([, date, guessed]) => [date, guessed])).toEqual([["2026-12-11", true], ["2026-12-11", true]]);
    });

    it("AC-9: gửi lúc 01:30: hôm nay, hôm qua là ngày theo lịch và là ngày rõ; không nói ngày thì vẫn vào ngày của bảng", async () => {
      clock.set("2026-12-10T18:30:00Z"); // 01:30 ngày 11/12 giờ VN
      await send([add("2026-12-11", "hôm nay"), add("2026-12-10", "hôm qua"), add("2026-12-11", null)], "hôm nay sửa form 1h30, hôm qua họp 1h; review 1h");
      expect(rows().map(([, date, guessed]) => [date, guessed])).toEqual([["2026-12-10", false], ["2026-12-11", false], ["2026-12-11", true]]);
    });

    it("AI trả lời sau nửa đêm → hôm nay, hôm qua vẫn tính theo ngày gửi tin, kể cả tin mà bot vừa hỏi lại", async () => {
      const late = (output: DraftAiCall) => async () => {
        clock.set("2026-12-11T17:00:10Z"); // 00:00:10 ngày 12/12
        return output;
      };
      clock.set("2026-12-11T16:59:50Z");
      ai.steps.push(late(ops([add("2026-12-10", "hôm qua")])));
      const r = await useCase.send(MAI, { text: "hôm qua làm B 1h", boardDate: "2026-12-11" });
      if (!r.ok) throw new Error(JSON.stringify(r));
      expect(r.messages[0].createdTime).toBe("23:59");
      expect(rows()).toMatchObject([[expect.any(Number), "2026-12-10", false]]);

      clock.set("2026-12-11T16:59:50Z");
      ai.steps.push(late({ ok: true, keySource: "user", model: "m", output: { kind: "clarify", message: "Mấy giờ?", operations: [] } }));
      await useCase.send(MAI, { text: "hôm qua làm A", boardDate: "2026-12-11" });
      await send([add("2026-12-11", "hôm qua")], "1h"); // gửi ngày 12: "hôm qua" của tin ngày 11 không phải ngày 11
      expect(JSON.parse(ai.requests.at(-1)!.content).recentMessages.at(-2)).toMatchObject({ text: "hôm qua làm A", date: "2026-12-11" });
      expect(rows()).toMatchObject([[expect.any(Number), "2026-12-10", false], [expect.any(Number), "2026-12-11", true]]);
    });

    it("AC-8: nhờ sửa giờ → giữ ngày và dấu", async () => {
      const [id = 0] = seed(TODAY, [{ dateGuessed: true }]);
      await send([{ op: "update", entryId: id, entry: entry("2026-12-11", { dateQuote: null, durationMinutes: 30 }) }], "30 phút thôi");
      expect(rows()).toEqual([[id, "2026-12-11", true]]);
    });

    it("AI chuyển dòng đang đoán mà không trích được chữ → theo ngày AI, vẫn đoán", async () => {
      const [id = 0] = seed(TODAY, [{ dateGuessed: true }]);
      await send([{ op: "update", entryId: id, entry: entry("2026-12-10", { dateQuote: null }) }], "lùi lại một hôm");
      expect(rows()).toEqual([[id, "2026-12-10", true]]);
    });

    it("AI bỏ sót khoá dateQuote → vẫn chạy, coi là đoán", async () => {
      await send([{ op: "add", entryId: null, entry: entry("2026-12-10") }], "hôm qua sửa form");
      expect(rows()).toMatchObject([[expect.any(Number), "2026-12-10", true]]);
    });
  });
});
