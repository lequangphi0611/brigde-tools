import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import type { VnDate } from "../domain/vn-date.ts";
import { SqliteDraftRepository } from "../infrastructure/sqlite-draft-repository.ts";
import { MoveDraftEntries } from "./move-draft-entries.ts";

const MAI = 7;
const AN = 8;
const D = (s: string) => s as VnDate;
const TODAY = D("2026-12-29");
const YESTERDAY = D("2026-12-28");

describe("202 MoveDraftEntries (AC-5, AC-6, AC-10, AC-11)", () => {
  let drafts: SqliteDraftRepository;
  let running: boolean;
  let useCase: MoveDraftEntries;
  let ids: readonly number[];
  const state = (userId = MAI) => ({
    versions: [...drafts.versionsOf(userId, [YESTERDAY, TODAY]).values()],
    entries: drafts.entriesBetween(userId, YESTERDAY, TODAY).map((e) => [e.id, e.date, e.dateGuessed]),
  });

  beforeEach(() => {
    const db = openAppStorage({ path: ":memory:" });
    const clock = new ControllableClock();
    clock.set("2026-12-29T03:00:00Z");
    drafts = new SqliteDraftRepository(db);
    running = false;
    useCase = new MoveDraftEntries({ drafts, unitOfWork: new SqliteUnitOfWork(db), clock, batchGate: { isRunning: () => running } });
    const row = (position: number) => ({ id: null, date: TODAY, position, logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "a", ticketSource: "rules" as const, aiOrigin: null, dateGuessed: true });
    ids = drafts.writeDays(MAI, [{ date: TODAY, version: 4, entries: [row(0), row(1)] }], "2026-12-29T02:00:00.000Z")[0] ?? [];
  });

  it("chuyển sang hôm qua: cả hai ngày tăng phiên bản một lần", () => {
    expect(useCase.move(MAI, { fromDate: TODAY, toDate: YESTERDAY, entryIds: [ids[0]!] })).toEqual({ ok: true, changed: true, changedDates: [YESTERDAY, TODAY] });
    expect(state()).toEqual({ versions: [1, 5], entries: [[ids[0], YESTERDAY, false], [ids[1], TODAY, true]] });
  });

  it("xác nhận: chỉ ngày đó tăng phiên bản; xác nhận lần nữa → changed false, phiên bản giữ nguyên", () => {
    const confirm = () => useCase.move(MAI, { fromDate: TODAY, toDate: TODAY, entryIds: ids });
    expect(confirm()).toEqual({ ok: true, changed: true, changedDates: [TODAY] });
    expect(confirm()).toEqual({ ok: true, changed: false, changedDates: [] });
    expect(state()).toEqual({ versions: [0, 5], entries: [[ids[0], TODAY, false], [ids[1], TODAY, false]] });
  });

  it("203 AC-2, AC-8: chuyển cả ngày → ngày nguồn trống; dòng vừa thêm ở tab khác không nằm trong danh sách thì ở lại, dòng sửa ở tab khác đi cùng nội dung mới", () => {
    const [first, second] = drafts.entriesOfDates(MAI, [TODAY]);
    const written = drafts.writeDays(MAI, [{ date: TODAY, version: 5, entries: [{ ...first!, description: "sửa ở tab khác" }, second!, { ...second!, id: null, position: 2 }] }], "2026-12-29T02:30:00.000Z")[0]!;
    const late = written[2]!;
    expect(useCase.move(MAI, { fromDate: TODAY, toDate: YESTERDAY, entryIds: ids })).toEqual({ ok: true, changed: true, changedDates: [YESTERDAY, TODAY] });
    expect(drafts.entriesOfDates(MAI, [YESTERDAY]).map((e) => [e.id, e.description])).toEqual([[ids[0], "sửa ở tab khác"], [ids[1], "a"]]);
    expect(drafts.entriesOfDates(MAI, [TODAY]).map((e) => e.id)).toEqual([late]);
    expect(useCase.move(MAI, { fromDate: TODAY, toDate: YESTERDAY, entryIds: [late] })).toMatchObject({ ok: true });
    expect(drafts.entriesOfDates(MAI, [TODAY])).toEqual([]);
  });

  it("ngày sai hoặc sau hôm nay, đang log, dòng của người khác, dòng đã mất → từ chối, không gì đổi", () => {
    const before = state();
    const move = (over: object, userId = MAI) => useCase.move(userId, { fromDate: TODAY, toDate: YESTERDAY, entryIds: ids, ...over });
    expect(move({ toDate: "2026-12-30" })).toEqual({ ok: false, error: "invalid_date" });
    expect(move({ fromDate: "2026-02-30" })).toEqual({ ok: false, error: "invalid_date" });
    expect(move({}, AN)).toEqual({ ok: false, error: "draft_changed" });
    expect(move({ entryIds: [...ids, 999] })).toEqual({ ok: false, error: "draft_changed" });
    running = true;
    expect(move({})).toEqual({ ok: false, error: "batch_in_progress" });
    expect(state()).toEqual(before);
    expect(state(AN)).toEqual({ versions: [0, 0], entries: [] });
  });
});
