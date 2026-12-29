import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { StorageError } from "../../../../../shared/infrastructure/sqlite/storage-error.ts";
import { clearAllTables } from "../../../../../shared/testing/clear-storage.ts";
import type { AssistantPayload } from "../domain/chat-thread.ts";
import type { VnDate } from "../domain/vn-date.ts";
import { SqliteChatRepository } from "./sqlite-chat-repository.ts";

const T0 = "2026-12-11T03:00:00.000Z";
const T1 = "2026-12-12T03:00:00.000Z";
const TODAY = "2026-12-11" as VnDate;
const PAYLOAD: AssistantPayload = {
  kind: "operations",
  focusDate: TODAY,
  table: {
    snapshotAt: T0,
    rows: [{ entryId: 1, date: TODAY, logTicket: "SM-1", workRef: null, durationMinutes: 90, description: "Sửa form", change: "added", ticketSource: "rules" }],
    totals: [{ date: TODAY, draftMinutes: 90, loggedSeconds: 7200 }],
  },
  answer: null,
};
const QUESTION: AssistantPayload = {
  kind: "question",
  focusDate: null,
  table: null,
  answer: {
    type: "worklogs",
    status: "answered",
    link: null,
    range: { from: "2026-12-07" as VnDate, to: TODAY },
    logged: {
      snapshotAt: T0,
      rows: [{ date: TODAY, startTime: "09:00", issueKey: "SM-7", issueSummary: null, seconds: 7200, issueUrl: "https://jira.test/browse/SM-7", description: null }],
      totalSeconds: 7200,
      count: 1,
      shown: 1,
    },
  },
};

describe("095 SqliteChatRepository (D-9, AC-14)", () => {
  let db: Database;
  let repo: SqliteChatRepository;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteChatRepository(db);
  });

  it("một luồng mở mỗi người (index chặn luồng mở thứ hai); đóng rồi tạo luồng mới", () => {
    expect(repo.openThread(7)).toBeNull();
    const t = repo.createThread(7, T0);
    expect(repo.openThread(7)).toEqual({ id: t.id, ownerUserId: 7, createdAt: T0, closedAt: null });
    expect(() => repo.createThread(7, T0)).toThrow();
    expect(repo.createThread(8, T0).id).toBe(t.id + 1);
    repo.closeOpenThread(7, T1);
    repo.closeOpenThread(7, T1); // idempotent
    expect(repo.openThread(7)).toBeNull();
    expect(repo.createThread(7, T1).id).toBe(t.id + 2);
  });

  it("thêm/đọc tin theo thứ tự; payload tin AI đọc lại nguyên vẹn; recentMessagesOf lấy N tin cuối, cũ → mới", () => {
    const t = repo.createThread(7, T0);
    const u = repo.appendMessage(t.id, { role: "user", text: "sáng sửa form", payload: null }, T0);
    const a = repo.appendMessage(t.id, { role: "assistant", text: "Đã thêm", payload: PAYLOAD }, T0);
    for (let i = 0; i < 6; i++) repo.appendMessage(t.id, { role: i % 2 === 0 ? "user" : "assistant", text: `t${i}`, payload: i % 2 === 0 ? null : { kind: "clarify", focusDate: null, table: null, answer: null } }, T0);
    const all = repo.messagesOf(t.id);
    expect(all).toHaveLength(8);
    expect(all[0]).toEqual({ id: u.id, threadId: t.id, role: "user", text: "sáng sửa form", createdAt: T0, payload: null });
    expect(all[1]).toEqual({ ...a, payload: PAYLOAD });
    expect(repo.recentMessagesOf(t.id, 6).map((m) => m.text)).toEqual(["t0", "t1", "t2", "t3", "t4", "t5"]);
  });

  it("deleteExpired: xoá tin cũ hơn mốc (cả luồng hiện hành), xoá luồng đóng rỗng, giữ luồng mở rỗng", () => {
    const closed = repo.createThread(7, T0);
    repo.appendMessage(closed.id, { role: "user", text: "cũ", payload: null }, T0);
    repo.closeOpenThread(7, T0);
    const open = repo.createThread(7, T0);
    repo.appendMessage(open.id, { role: "user", text: "cũ", payload: null }, T0);
    repo.appendMessage(open.id, { role: "user", text: "mới", payload: null }, T1);
    repo.deleteExpired(T1);
    expect(repo.messagesOf(open.id).map((m) => m.text)).toEqual(["mới"]);
    expect(db.raw.prepare("SELECT id FROM worklog_chat_thread ORDER BY id").all()).toEqual([{ id: open.id }]);
    repo.deleteExpired("2026-12-13T00:00:00.000Z");
    expect(repo.openThread(7)?.id).toBe(open.id);
  });

  it("xoá luồng xoá tin (cascade)", () => {
    const t = repo.createThread(7, T0);
    repo.appendMessage(t.id, { role: "user", text: "x", payload: null }, T0);
    db.raw.prepare("DELETE FROM worklog_chat_thread WHERE id = ?").run(t.id);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM worklog_chat_message").get()).toEqual({ n: 0 });
  });

  it("payload JSON hỏng → StorageError corrupt", () => {
    const t = repo.createThread(7, T0);
    repo.appendMessage(t.id, { role: "assistant", text: "x", payload: PAYLOAD }, T0);
    for (const bad of ["[", '{"kind":"operations"}', JSON.stringify({ ...PAYLOAD, kind: "merge" })]) {
      db.raw.prepare("UPDATE worklog_chat_message SET payload = ?").run(bad);
      let err: unknown;
      try {
        repo.messagesOf(t.id);
      } catch (e) {
        err = e;
      }
      expect((err as StorageError).reason).toBe("corrupt");
    }
  });

  it("101 AC-11: payload có answer lưu và đọc lại nguyên vẹn (kể cả reason); payload cũ không có answer → answer null", () => {
    const t = repo.createThread(7, T0);
    repo.appendMessage(t.id, { role: "assistant", text: "Từ 07/12…", payload: QUESTION }, T0);
    const jira: AssistantPayload = { ...QUESTION, answer: { type: "short_days", status: "jira_unavailable", reason: "not_connected", link: "jira_connection", range: { from: TODAY, to: TODAY }, logged: null } };
    repo.appendMessage(t.id, { role: "assistant", text: "Bạn chưa kết nối Jira…", payload: jira }, T0);
    const old = repo.appendMessage(t.id, { role: "assistant", text: "cũ", payload: PAYLOAD }, T0);
    const { answer: _drop, ...legacy } = PAYLOAD;
    db.raw.prepare("UPDATE worklog_chat_message SET payload = ? WHERE id = ?").run(JSON.stringify(legacy), old.id);
    expect(repo.messagesOf(t.id).map((m) => m.payload)).toEqual([QUESTION, jira, PAYLOAD]);
  });

  it("101 AC-11: answer sai hình dạng → StorageError corrupt", () => {
    const t = repo.createThread(7, T0);
    repo.appendMessage(t.id, { role: "assistant", text: "x", payload: QUESTION }, T0);
    const a = QUESTION.answer!;
    for (const answer of [{ ...a, status: "boss" }, { ...a, link: "home" }, { ...a, reason: "x" }, { ...a, logged: { ...a.logged, rows: [{ date: TODAY }] } }, { ...a, extra: 1 }, "x"]) {
      db.raw.prepare("UPDATE worklog_chat_message SET payload = ?").run(JSON.stringify({ ...QUESTION, answer }));
      expect(() => repo.messagesOf(t.id), JSON.stringify(answer)).toThrow(StorageError);
    }
  });

  it("113 AC-10: dòng bảng có description lưu và đọc lại; description null không ghi khoá; payload cũ không khoá → null; không phải chuỗi → corrupt", () => {
    const t = repo.createThread(7, T0);
    const a = QUESTION.answer!;
    const row0 = a.logged!.rows[0]!;
    const withDescription: AssistantPayload = {
      ...QUESTION,
      answer: { ...a, logged: { ...a.logged!, rows: [{ ...row0, description: "Sửa form\nsao-mai/web#12" }, { ...row0, startTime: "13:00", description: null }], count: 2, shown: 2 } },
    };
    const m = repo.appendMessage(t.id, { role: "assistant", text: "x", payload: withDescription }, T0);
    const stored = JSON.parse((db.raw.prepare("SELECT payload FROM worklog_chat_message WHERE id = ?").get(m.id) as { payload: string }).payload);
    expect(stored.answer.logged.rows.map((r: object) => "description" in r)).toEqual([true, false]);
    expect(repo.messagesOf(t.id).map((x) => x.payload)).toEqual([withDescription]);

    // Payload ghi trước 113 (rows không có khoá description) đọc thành description null.
    const { description: _d, ...legacyRow } = row0;
    db.raw.prepare("UPDATE worklog_chat_message SET payload = ?").run(JSON.stringify({ ...QUESTION, answer: { ...a, logged: { ...a.logged, rows: [legacyRow] } } }));
    expect(repo.messagesOf(t.id)[0]?.payload).toEqual(QUESTION);

    for (const description of [42, null, { t: "x" }]) {
      db.raw.prepare("UPDATE worklog_chat_message SET payload = ?").run(JSON.stringify({ ...QUESTION, answer: { ...a, logged: { ...a.logged, rows: [{ ...legacyRow, description }] } } }));
      expect(() => repo.messagesOf(t.id), JSON.stringify(description)).toThrow(StorageError);
    }
  });

  it("202 AC-13: dateGuesses lưu và đọc lại; tin cũ không có khoá → vắng; sai cấu trúc → corrupt", () => {
    const t = repo.createThread(7, T0);
    const base: AssistantPayload = { kind: "operations", focusDate: null, table: null, answer: null };
    const guesses = [{ date: "2026-12-11" as VnDate, suggestedDate: "2026-12-10" as VnDate, entryIds: [3, 4] }];
    repo.appendMessage(t.id, { role: "assistant", text: "x", payload: { ...base, dateGuesses: guesses } }, T0);
    repo.appendMessage(t.id, { role: "assistant", text: "y", payload: base }, T0);
    expect(repo.messagesOf(t.id).map((m) => m.payload)).toEqual([{ ...base, dateGuesses: guesses }, base]);
    expect(repo.messagesOf(t.id)[1]?.payload).not.toHaveProperty("dateGuesses");
    db.raw.prepare("UPDATE worklog_chat_message SET payload = ?").run(JSON.stringify({ ...base, dateGuesses: [{ date: "2026-12-11" }] }));
    expect(() => repo.messagesOf(t.id)).toThrow(StorageError);
  });

  it("clearAllTables làm rỗng hai bảng và đặt lại id", () => {
    const t = repo.createThread(7, T0);
    repo.appendMessage(t.id, { role: "user", text: "x", payload: null }, T0);
    clearAllTables(db);
    expect(repo.openThread(7)).toBeNull();
    const t2 = repo.createThread(7, T0);
    expect(t2.id).toBe(1);
    expect(repo.appendMessage(t2.id, { role: "user", text: "y", payload: null }, T0).id).toBe(1);
  });
});
