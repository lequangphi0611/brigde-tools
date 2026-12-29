import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import type { VnDate } from "../domain/vn-date.ts";
import type { DraftRuleSet } from "../domain/worklog-draft.ts";
import { SqliteDraftRepository } from "../infrastructure/sqlite-draft-repository.ts";
import { SqliteChatRepository } from "../infrastructure/sqlite-chat-repository.ts";
import { SqliteEditExampleRepository } from "../infrastructure/sqlite-edit-example-repository.ts";
import { GetChat, StartNewChat } from "./chat-thread.ts";

const MAI = 7;
const RULES: DraftRuleSet = { ruleSetId: 4, version: 3, instruction: "", rows: [] };

const TODAY = "2026-12-11" as VnDate;

describe("095 GetChat / StartNewChat (D-6, D-11)", () => {
  let db: Database;
  let clock: ControllableClock;
  let chats: SqliteChatRepository;
  let drafts: SqliteDraftRepository;
  let status: "ready" | "base_url_not_set";
  let rules: DraftRuleSet | null;
  let getChat: GetChat;
  let startNew: StartNewChat;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    clock = new ControllableClock();
    clock.set("2026-12-11T03:00:00Z");
    chats = new SqliteChatRepository(db);
    drafts = new SqliteDraftRepository(db);
    status = "ready";
    rules = RULES;
    const unitOfWork = new SqliteUnitOfWork(db);
    getChat = new GetChat({ chats, drafts, unitOfWork, clock, ai: { status: () => status }, rules: { current: () => rules } });
    startNew = new StartNewChat({ chats, unitOfWork, clock });
  });

  it("chưa có luồng: messages rỗng; trạng thái key + bộ rule (chỉ id + phiên bản)", () => {
    expect(getChat.read(MAI)).toEqual({ ai: "ready", ruleSet: { ruleSetId: 4, version: 3 }, messages: [] });
    status = "base_url_not_set";
    rules = null;
    expect(getChat.read(MAI)).toEqual({ ai: "base_url_not_set", ruleSet: null, messages: [] });
  });

  it("đọc tin của luồng hiện hành với createdTime giờ VN; tin AI có kind/focusDate, table chỉ khi có", () => {
    const t = chats.createThread(MAI, "2026-12-11T02:00:00.000Z");
    chats.appendMessage(t.id, { role: "user", text: "hi", payload: null }, "2026-12-11T02:00:00.000Z");
    chats.appendMessage(t.id, { role: "assistant", text: "?", payload: { kind: "clarify", focusDate: null, table: null, answer: null } }, "2026-12-11T02:00:00.000Z");
    const view = getChat.read(MAI);
    expect(view.messages).toEqual([
      { id: expect.any(Number), role: "user", text: "hi", createdAt: "2026-12-11T02:00:00.000Z", createdTime: "09:00" },
      { id: expect.any(Number), role: "assistant", text: "?", createdAt: "2026-12-11T02:00:00.000Z", createdTime: "09:00", kind: "clarify", focusDate: null },
    ]);
  });

  it("202 AC-5, AC-6, AC-10: openEntryIds chỉ còn dòng vẫn ở ngày đó và vẫn là đoán, của chính người đọc", () => {
    const row = (position: number, dateGuessed: boolean) => ({ id: null, date: TODAY, position, logTicket: null, workRef: null, durationMinutes: 60, description: "a", ticketSource: null, aiOrigin: null, dateGuessed });
    const OTHER = "2026-12-10" as VnDate;
    const at = "2026-12-11T02:00:00.000Z";
    const [[open = 0, confirmed = 0] = [], [moved = 0] = []] = drafts.writeDays(MAI, [{ date: TODAY, version: 1, entries: [row(0, true), row(1, false)] }, { date: OTHER, version: 1, entries: [{ ...row(0, true), date: OTHER }] }], at);
    const [[foreign = 0] = []] = drafts.writeDays(99, [{ date: TODAY, version: 1, entries: [row(0, true)] }], at);
    const t = chats.createThread(MAI, at);
    const dateGuesses = [{ date: TODAY, suggestedDate: OTHER, entryIds: [open, confirmed, moved, foreign, 999] }];
    chats.appendMessage(t.id, { role: "assistant", text: "Đã ghi.", payload: { kind: "operations", focusDate: TODAY, table: null, answer: null, dateGuesses } }, at);
    expect(getChat.read(MAI).messages[0]?.dateGuesses).toEqual([{ date: TODAY, suggestedDate: OTHER, count: 5, openEntryIds: [open] }]);
  });

  it("Chat mới đóng luồng (không mở lại); không có luồng mở cũng thành công; tin quá 7 ngày bị xoá khi đọc", () => {
    const t = chats.createThread(MAI, "2026-12-11T02:00:00.000Z");
    chats.appendMessage(t.id, { role: "user", text: "hi", payload: null }, "2026-12-11T02:00:00.000Z");
    expect(startNew.start(MAI)).toEqual({ messages: [] });
    expect(getChat.read(MAI).messages).toEqual([]);
    expect(startNew.start(MAI)).toEqual({ messages: [] });
    const t2 = chats.createThread(MAI, "2026-12-11T03:00:00.000Z");
    chats.appendMessage(t2.id, { role: "user", text: "mới", payload: null }, "2026-12-11T03:00:00.000Z");
    clock.set("2026-12-18T03:00:01Z");
    expect(getChat.read(MAI).messages).toEqual([]);
    expect((db.raw.prepare("SELECT COUNT(*) AS n FROM worklog_chat_message").get() as { n: number }).n).toBe(0);
    expect((db.raw.prepare("SELECT COUNT(*) AS n FROM worklog_chat_thread").get() as { n: number }).n).toBe(1); // luồng mở giữ lại, rỗng
  });

  it("099 AC-9: xoá tin quá 7 ngày không xoá ví dụ sửa", () => {
    const examples = new SqliteEditExampleRepository(db);
    const t = chats.createThread(MAI, "2026-12-11T02:00:00.000Z");
    chats.appendMessage(t.id, { role: "user", text: "sáng fix bug", payload: null }, "2026-12-11T02:00:00.000Z");
    examples.add(
      MAI,
      {
        ruleSetId: 4,
        ruleVersion: 3,
        userText: "sáng fix bug",
        aiEntry: { logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "a" },
        logged: { date: "2026-12-11" as VnDate, logTicket: "SM-1", workRef: "x#1", durationMinutes: 60, description: "a" },
        createdAt: "2026-12-11T02:30:00.000Z",
      },
      null,
    );
    clock.set("2026-12-30T03:00:00Z");
    expect(getChat.read(MAI).messages).toEqual([]);
    expect((db.raw.prepare("SELECT COUNT(*) AS n FROM worklog_chat_message").get() as { n: number }).n).toBe(0);
    expect(examples.listForRuleSet(MAI, 4).map((e) => e.userText)).toEqual(["sáng fix bug"]);
  });
});
