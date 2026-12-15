import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { StorageError } from "../../../../../shared/infrastructure/sqlite/storage-error.ts";
import { clearAllTables } from "../../../../../shared/testing/clear-storage.ts";
import { MAX_EDIT_EXAMPLES, type EditExampleContent } from "../domain/edit-example.ts";
import type { VnDate } from "../domain/vn-date.ts";
import { SqliteEditExampleRepository } from "./sqlite-edit-example-repository.ts";

const TODAY = "2026-12-11" as VnDate;
const at = (i: number) => new Date(Date.UTC(2026, 11, 11, 3, 0, i)).toISOString();
const content = (i: number, over: Partial<EditExampleContent> = {}): EditExampleContent => ({
  ruleSetId: 3,
  ruleVersion: 1,
  userText: `câu ${i}`,
  aiEntry: { logTicket: "SM-1", workRef: null, durationMinutes: 60, description: `d${i}` },
  logged: { date: TODAY, logTicket: "SM-2", workRef: "sao-mai/web#12", durationMinutes: 60, description: `d${i}` },
  createdAt: at(i),
  ...over,
});

describe("099 SqliteEditExampleRepository (D-4, AC-9)", () => {
  let db: Database;
  let repo: SqliteEditExampleRepository;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteEditExampleRepository(db);
  });

  it("add → id tăng; listForRuleSet đọc lại đủ trường, chỉ bộ đó, chỉ của chủ, mới → cũ (cùng createdAt thì id lớn trước)", () => {
    expect(repo.add(7, content(1), 41)).toBe(1);
    expect(repo.add(7, content(2, { ruleSetId: 4 }), null)).toBe(2);
    expect(repo.add(7, content(1, { userText: "cùng giờ" }), null)).toBe(3);
    expect(repo.add(8, content(5), null)).toBe(4);
    const list = repo.listForRuleSet(7, 3);
    expect(list.map((e) => e.id)).toEqual([3, 1]);
    expect(list[1]).toEqual({ id: 1, ownerUserId: 7, ...content(1) });
    expect(repo.listForRuleSet(7, 4).map((e) => e.id)).toEqual([2]);
    expect(repo.listForRuleSet(8, 3).map((e) => e.id)).toEqual([4]);
    expect(repo.listForRuleSet(9, 3)).toEqual([]);
    expect(db.raw.prepare("SELECT logged_entry_id FROM worklog_edit_example ORDER BY id").all()).toEqual([
      { logged_entry_id: 41 },
      { logged_entry_id: null },
      { logged_entry_id: null },
      { logged_entry_id: null },
    ]);
  });

  it("ví dụ thứ 51 xoá đúng ví dụ cũ nhất của người đó (cùng createdAt thì id nhỏ hơn), không đụng người khác; cắt tính mọi bộ", () => {
    repo.add(8, content(0), null);
    repo.add(7, content(5, { ruleSetId: 4 }), null); // id 2
    repo.add(7, content(5), null); // id 3, cùng createdAt với id 2
    for (let i = 6; i < 6 + MAX_EDIT_EXAMPLES - 2; i += 1) repo.add(7, content(i), null);
    expect(repo.countOf(7)).toBe(MAX_EDIT_EXAMPLES);
    repo.add(7, content(100), null);
    expect(repo.countOf(7)).toBe(MAX_EDIT_EXAMPLES);
    expect(repo.listForRuleSet(7, 4)).toEqual([]);
    expect(repo.listForRuleSet(7, 3).some((e) => e.id === 3)).toBe(true);
    repo.add(7, content(101), null);
    expect(repo.listForRuleSet(7, 3).some((e) => e.id === 3)).toBe(false);
    expect(repo.countOf(8)).toBe(1);
    // Ví dụ cũ hơn mọi ví dụ còn lại bị cắt ngay khi thêm; vẫn trả id.
    const id = repo.add(7, content(-1, { createdAt: "2020-01-01T00:00:00.000Z" }), null);
    expect(id).toBeGreaterThan(0);
    expect(repo.listForRuleSet(7, 3).some((e) => e.id === id)).toBe(false);
  });

  it("delete chỉ của chủ; không có → false", () => {
    const a = repo.add(7, content(1), null);
    expect(repo.delete(8, a)).toBe(false);
    expect(repo.countOf(7)).toBe(1);
    expect(repo.delete(7, a)).toBe(true);
    expect(repo.delete(7, a)).toBe(false);
    expect(repo.countOf(7)).toBe(0);
  });

  it("JSON hỏng → StorageError corrupt", () => {
    repo.add(7, content(1), null);
    for (const [col, bad] of [
      ["ai_entry", "{"],
      ["ai_entry", JSON.stringify({ logTicket: "SM-1" })],
      ["logged_entry", JSON.stringify({ ...content(1).logged, extra: 1 })],
    ] as const) {
      db.raw.prepare(`UPDATE worklog_edit_example SET ${col} = ?`).run(bad);
      let err: unknown;
      try {
        repo.listForRuleSet(7, 3);
      } catch (e) {
        err = e;
      }
      expect(err).toBeInstanceOf(StorageError);
      expect((err as StorageError).reason).toBe("corrupt");
      db.raw.prepare("DELETE FROM worklog_edit_example").run();
      repo.add(7, content(1), null);
    }
  });

  it("listReadableForRuleSet bỏ qua ví dụ JSON hỏng, giữ thứ tự mới → cũ của phần còn lại; delete vẫn xoá được bản hỏng", () => {
    const a = repo.add(7, content(1), null);
    const b = repo.add(7, content(2), null);
    const c = repo.add(7, content(3), null);
    db.raw.prepare("UPDATE worklog_edit_example SET logged_entry = '{' WHERE id = ?").run(b);
    expect(repo.listReadableForRuleSet(7, 3).map((e) => e.id)).toEqual([c, a]);
    expect(() => repo.listForRuleSet(7, 3)).toThrow(StorageError);
    expect(repo.delete(7, b)).toBe(true);
    expect(repo.listForRuleSet(7, 3).map((e) => e.id)).toEqual([c, a]);
  });

  it("clearAllTables (/__test__/reset) làm rỗng bảng và đặt lại id", () => {
    repo.add(7, content(1), null);
    clearAllTables(db);
    expect(repo.countOf(7)).toBe(0);
    expect(repo.add(7, content(1), null)).toBe(1);
  });
});
