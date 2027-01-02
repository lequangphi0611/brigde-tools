import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { StorageError } from "../../../../../shared/infrastructure/sqlite/storage-error.ts";
import { clearAllTables } from "../../../../../shared/testing/clear-storage.ts";
import type { VnDate } from "../domain/vn-date.ts";
import type { AiOrigin, DraftEntryWrite } from "../domain/worklog-draft.ts";
import { SqliteDraftRepository } from "./sqlite-draft-repository.ts";

const T0 = "2026-12-11T03:00:00.000Z";
const T1 = "2026-12-11T04:00:00.000Z";
const D = (s: string) => s as VnDate;
const TODAY = D("2026-12-11");
const YESTERDAY = D("2026-12-10");
const ORIGIN: AiOrigin = {
  userText: "sáng sửa form",
  aiEntry: { date: TODAY, logTicket: "SM-1", workRef: "sao-mai/web#12", durationMinutes: 90, description: "Sửa form" },
  ruleSetId: 1,
  ruleVersion: 1,
  model: "claude-mai-test",
  at: T0,
};
const w = (id: number | null, date: VnDate, position: number, over: Partial<DraftEntryWrite> = {}): DraftEntryWrite => ({
  id,
  date,
  position,
  logTicket: "SM-1",
  workRef: null,
  durationMinutes: 60,
  description: `d${position}`,
  ticketSource: "rules",
  aiOrigin: null,
  dateGuessed: false,
  held: false, uncertain: false,
  ...over,
});

describe("095 SqliteDraftRepository (D-9, AC-14)", () => {
  let db: Database;
  let repo: SqliteDraftRepository;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteDraftRepository(db);
  });

  it("ngày chưa có nháp: phiên bản 0, không dòng", () => {
    expect(repo.versionsOf(7, [TODAY])).toEqual(new Map([[TODAY, 0]]));
    expect(repo.entriesBetween(7, YESTERDAY, TODAY)).toEqual([]);
  });

  it("writeDays thêm dòng (id tăng từ 1), đặt phiên bản; đọc lại đủ trường kể cả aiOrigin; chỉ của chủ", () => {
    const ids = repo.writeDays(7, [{ date: TODAY, version: 1, entries: [w(null, TODAY, 0, { aiOrigin: ORIGIN, workRef: "sao-mai/web#12" }), w(null, TODAY, 1, { logTicket: null, ticketSource: null, durationMinutes: null })] }], T0);
    expect(ids).toEqual([[1, 2]]);
    expect(repo.versionsOf(7, [TODAY, YESTERDAY])).toEqual(new Map([[TODAY, 1], [YESTERDAY, 0]]));
    expect(repo.versionsOf(8, [TODAY])).toEqual(new Map([[TODAY, 0]]));
    expect(repo.entriesOfDates(7, [TODAY])).toEqual([
      { id: 1, date: TODAY, position: 0, logTicket: "SM-1", workRef: "sao-mai/web#12", durationMinutes: 60, description: "d0", ticketSource: "rules", aiOrigin: ORIGIN, dateGuessed: false, held: false, uncertain: false },
      { id: 2, date: TODAY, position: 1, logTicket: null, workRef: null, durationMinutes: null, description: "d1", ticketSource: null, aiOrigin: null, dateGuessed: false, held: false, uncertain: false },
    ]);
    expect(repo.entriesBetween(8, YESTERDAY, TODAY)).toEqual([]);
  });

  it("202: ghi và đọc lại dấu ngày đoán; dòng chèn không khai cột (từ trước 0057) → ngày rõ", () => {
    const [[id = 0] = []] = repo.writeDays(7, [{ date: TODAY, version: 1, entries: [w(null, TODAY, 0, { dateGuessed: true })] }], T0);
    expect(repo.entriesOfDates(7, [TODAY]).map((e) => e.dateGuessed)).toEqual([true]);
    repo.writeDays(7, [{ date: TODAY, version: 2, entries: [w(id, TODAY, 0)] }], T0);
    db.raw.prepare("INSERT INTO worklog_draft_entry (owner_user_id, date, position, description, created_at, updated_at) VALUES (7, ?, 1, 'cũ', ?, ?)").run(TODAY, T0, T0);
    expect(repo.entriesOfDates(7, [TODAY]).map((e) => e.dateGuessed)).toEqual([false, false]);
  });

  it("205: ghi và đọc lại dấu giữ lại; setHeld chỉ đổi dòng của người đó và không đụng phiên bản", () => {
    const [[a = 0, b = 0] = []] = repo.writeDays(7, [{ date: TODAY, version: 1, entries: [w(null, TODAY, 0, { held: true }), w(null, TODAY, 1)] }], T0);
    const [[c = 0] = []] = repo.writeDays(8, [{ date: TODAY, version: 1, entries: [w(null, TODAY, 0)] }], T0);
    const held = (userId: number) => repo.entriesOfDates(userId, [TODAY]).map((e) => e.held);
    expect(held(7)).toEqual([true, false]);
    repo.setHeld(7, [b, c], true);
    expect([held(7), held(8)]).toEqual([[true, true], [false]]);
    repo.setHeld(7, [a], false);
    expect(held(7)).toEqual([false, true]);
    expect(repo.versionsOf(7, [TODAY]).get(TODAY)).toBe(1);
  });

  it("206 AC-9: dấu chưa rõ lưu theo dòng, của đúng chủ; lúc lưu ngày gần nhất không đổi vì đặt dấu", () => {
    const [[a = 0, b = 0] = []] = repo.writeDays(7, [{ date: TODAY, version: 1, entries: [w(null, TODAY, 0), w(null, TODAY, 1, { uncertain: true })] }], T0);
    const marks = () => repo.entriesOfDates(7, [TODAY]).map((e) => e.uncertain);
    expect(marks()).toEqual([false, true]);
    repo.setUncertain(8, [a], true);
    expect(marks()).toEqual([false, true]);
    repo.setUncertain(7, [a], true);
    repo.setUncertain(7, [b], false);
    expect(marks()).toEqual([true, false]);
    expect([repo.savedAtOf(7, TODAY), repo.savedAtOf(8, TODAY)]).toEqual([T0, null]);
    repo.setVersion(7, TODAY, 2, "2026-12-30T09:00:00.000Z");
    repo.setVersion(8, TODAY, 2, "2026-12-30T09:00:00.000Z");
    expect([repo.versionsOf(7, [TODAY]).get(TODAY), repo.versionsOf(8, [TODAY]).get(TODAY), repo.savedAtOf(7, TODAY)]).toEqual([2, 0, "2026-12-30T09:00:00.000Z"]);
    expect([repo.countOf(7, TODAY), repo.countOf(8, TODAY)]).toEqual([2, 0]);
  });

  it("sửa, xoá, đổi ngày trong một lần ghi; dòng của người khác không bị đụng", () => {
    repo.writeDays(7, [{ date: TODAY, version: 1, entries: [w(null, TODAY, 0), w(null, TODAY, 1), w(null, TODAY, 2)] }], T0);
    repo.writeDays(8, [{ date: TODAY, version: 1, entries: [w(null, TODAY, 0)] }], T0);
    // Dòng 1 chuyển sang hôm qua, dòng 2 sửa, dòng 3 xoá.
    repo.writeDays(
      7,
      [
        { date: YESTERDAY, version: 1, entries: [w(1, YESTERDAY, 0)] },
        { date: TODAY, version: 2, entries: [w(2, TODAY, 0, { durationMinutes: 30 })] },
      ],
      T1,
    );
    expect(repo.entriesBetween(7, YESTERDAY, TODAY).map((e) => [e.id, e.date, e.position, e.durationMinutes])).toEqual([
      [1, YESTERDAY, 0, 60],
      [2, TODAY, 0, 30],
    ]);
    expect(repo.versionsOf(7, [YESTERDAY, TODAY])).toEqual(new Map([[YESTERDAY, 1], [TODAY, 2]]));
    expect(repo.entriesOfDates(8, [TODAY]).map((e) => e.id)).toEqual([4]);
    // Xoá hết một ngày.
    repo.writeDays(7, [{ date: TODAY, version: 3, entries: [] }], T1);
    expect(repo.entriesOfDates(7, [TODAY])).toEqual([]);
  });

  it("sửa dòng của người khác → ném (rollback ở bên gọi)", () => {
    repo.writeDays(8, [{ date: TODAY, version: 1, entries: [w(null, TODAY, 0)] }], T0);
    expect(() => db.transaction(() => repo.writeDays(7, [{ date: TODAY, version: 1, entries: [w(1, TODAY, 0, { description: "của mai" })] }], T1))).toThrow();
    expect(repo.entriesOfDates(8, [TODAY])[0]!.description).toBe("d0");
  });

  it("aiOrigin JSON hỏng → StorageError corrupt", () => {
    repo.writeDays(7, [{ date: TODAY, version: 1, entries: [w(null, TODAY, 0, { aiOrigin: ORIGIN })] }], T0);
    for (const bad of ["{", '{"userText":"x"}', JSON.stringify({ ...ORIGIN, extra: 1 })]) {
      db.raw.prepare("UPDATE worklog_draft_entry SET ai_origin = ?").run(bad);
      let err: unknown;
      try {
        repo.entriesOfDates(7, [TODAY]);
      } catch (e) {
        err = e;
      }
      expect(err).toBeInstanceOf(StorageError);
      expect((err as StorageError).reason).toBe("corrupt");
    }
  });

  it("099 AC-7: firstProposal lưu và đọc lại; JSON 095 không có khoá vẫn hợp lệ (không thêm khoá); firstProposal hỏng → corrupt", () => {
    const withFirst: AiOrigin = {
      ...ORIGIN,
      userText: "họp thì log vào ticket họp",
      firstProposal: { userText: "họp sprint 1 tiếng", aiEntry: { date: TODAY, logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "Họp sprint" }, ruleSetId: 1, ruleVersion: 1 },
    };
    repo.writeDays(7, [{ date: TODAY, version: 1, entries: [w(null, TODAY, 0, { aiOrigin: withFirst }), w(null, TODAY, 1, { aiOrigin: ORIGIN })] }], T0);
    const [a, b] = repo.entriesOfDates(7, [TODAY]);
    expect(a!.aiOrigin).toEqual(withFirst);
    expect(b!.aiOrigin).toEqual(ORIGIN);
    expect(b!.aiOrigin).not.toHaveProperty("firstProposal");
    const stored = db.raw.prepare("SELECT ai_origin FROM worklog_draft_entry WHERE id = 2").get() as { ai_origin: string };
    expect(JSON.parse(stored.ai_origin)).not.toHaveProperty("firstProposal");
    for (const badFirst of [{ userText: "x" }, { ...withFirst.firstProposal, extra: 1 }, null]) {
      db.raw.prepare("UPDATE worklog_draft_entry SET ai_origin = ? WHERE id = 1").run(JSON.stringify({ ...ORIGIN, firstProposal: badFirst }));
      let err: unknown;
      try {
        repo.entriesOfDates(7, [TODAY]);
      } catch (e) {
        err = e;
      }
      expect(err).toBeInstanceOf(StorageError);
      expect((err as StorageError).reason).toBe("corrupt");
    }
  });

  it("clearAllTables làm rỗng bảng và đặt lại id", () => {
    repo.writeDays(7, [{ date: TODAY, version: 1, entries: [w(null, TODAY, 0)] }], T0);
    clearAllTables(db);
    expect(repo.versionsOf(7, [TODAY]).get(TODAY)).toBe(0);
    expect(repo.writeDays(7, [{ date: TODAY, version: 1, entries: [w(null, TODAY, 0)] }], T0)).toEqual([[1]]);
  });
});

describe("096 SqliteDraftRepository.deleteEntry (D-9, AC-12)", () => {
  let db: Database;
  let repo: SqliteDraftRepository;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteDraftRepository(db);
    repo.writeDays(7, [{ date: TODAY, version: 3, entries: [w(null, TODAY, 0), w(null, TODAY, 1), w(null, TODAY, 2)] }], T0);
  });

  it("xoá dòng và đặt phiên bản ngày (gọi nhiều lần cùng phiên bản → tăng một lần); dòng còn lại giữ thứ tự", () => {
    expect(repo.deleteEntry(7, 1, 4, T1)).toBe(true);
    expect(repo.deleteEntry(7, 3, 4, T1)).toBe(true);
    expect(repo.versionsOf(7, [TODAY])).toEqual(new Map([[TODAY, 4]]));
    expect(repo.entriesOfDates(7, [TODAY]).map((e) => [e.id, e.position])).toEqual([[2, 1]]);
  });

  it("dòng không còn hay không thuộc người này → false, không đổi gì", () => {
    expect(repo.deleteEntry(8, 1, 9, T1)).toBe(false);
    expect(repo.deleteEntry(7, 99, 9, T1)).toBe(false);
    expect(repo.versionsOf(7, [TODAY])).toEqual(new Map([[TODAY, 3]]));
    expect(repo.versionsOf(8, [TODAY])).toEqual(new Map([[TODAY, 0]]));
    expect(repo.entriesOfDates(7, [TODAY])).toHaveLength(3);
  });
});
