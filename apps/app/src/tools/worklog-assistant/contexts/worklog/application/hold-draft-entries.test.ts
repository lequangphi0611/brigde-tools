import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import type { VnDate } from "../domain/vn-date.ts";
import { SqliteDraftRepository } from "../infrastructure/sqlite-draft-repository.ts";
import { HoldDraftEntries } from "./hold-draft-entries.ts";

const MAI = 7;
const TODAY = "2026-12-29" as VnDate;
const YESTERDAY = "2026-12-28" as VnDate;

describe("205 HoldDraftEntries (AC-9)", () => {
  let drafts: SqliteDraftRepository;
  let useCase: HoldDraftEntries;
  let running: boolean;
  let ids: number[];
  const held = () => drafts.entriesOfDates(MAI, [TODAY]).map((e) => e.held);

  beforeEach(() => {
    const db = openAppStorage({ path: ":memory:" });
    const clock = new ControllableClock();
    clock.set("2026-12-29T07:00:00Z");
    drafts = new SqliteDraftRepository(db);
    running = false;
    useCase = new HoldDraftEntries({ drafts, unitOfWork: new SqliteUnitOfWork(db), clock, batchGate: { isRunning: () => running } });
    const row = (position: number) => ({ id: null, date: TODAY, position, logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "a", ticketSource: "rules" as const, aiOrigin: null, dateGuessed: false, held: false, uncertain: false });
    ids = drafts.writeDays(MAI, [{ date: TODAY, version: 4, entries: [row(0), row(1)] }], "2026-12-29T02:00:00.000Z")[0]!;
  });

  it("giữ một dòng, giữ cả ngày, bỏ giữ; không đổi phiên bản nháp; đặt lại như cũ → changed false", () => {
    expect(useCase.hold(MAI, { date: TODAY, entryIds: [ids[0]!], held: true })).toEqual({ ok: true, changed: true });
    expect(held()).toEqual([true, false]);
    expect(useCase.hold(MAI, { date: TODAY, entryIds: ids, held: true })).toEqual({ ok: true, changed: true });
    expect(useCase.hold(MAI, { date: TODAY, entryIds: ids, held: true })).toEqual({ ok: true, changed: false });
    expect(held()).toEqual([true, true]);
    expect(useCase.hold(MAI, { date: TODAY, entryIds: ids, held: false })).toEqual({ ok: true, changed: true });
    expect(held()).toEqual([false, false]);
    expect(drafts.versionsOf(MAI, [TODAY]).get(TODAY)).toBe(4);
  });

  it("có dòng không ở ngày đó, dòng của người khác, đang log, ngày sai → không dòng nào đổi", () => {
    expect(useCase.hold(MAI, { date: TODAY, entryIds: [ids[0]!, 999], held: true })).toEqual({ ok: false, error: "draft_changed" });
    expect(useCase.hold(MAI, { date: YESTERDAY, entryIds: ids, held: true })).toEqual({ ok: false, error: "draft_changed" });
    expect(useCase.hold(8, { date: TODAY, entryIds: ids, held: true })).toEqual({ ok: false, error: "draft_changed" });
    expect(useCase.hold(MAI, { date: "2026-12-30", entryIds: ids, held: true })).toEqual({ ok: false, error: "invalid_date" });
    running = true;
    expect(useCase.hold(MAI, { date: TODAY, entryIds: ids, held: true })).toEqual({ ok: false, error: "batch_in_progress" });
    expect(held()).toEqual([false, false]);
  });
});
