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
    for (let i = 0; i < 6; i++) repo.appendMessage(t.id, { role: i % 2 === 0 ? "user" : "assistant", text: `t${i}`, payload: i % 2 === 0 ? null : { kind: "clarify", focusDate: null, table: null } }, T0);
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
