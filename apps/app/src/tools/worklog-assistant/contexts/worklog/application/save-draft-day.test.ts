import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import type { VnDate } from "../domain/vn-date.ts";
import type { AiOrigin, DraftRuleSet } from "../domain/worklog-draft.ts";
import { SqliteDraftRepository } from "../infrastructure/sqlite-draft-repository.ts";
import { LogBatchGate } from "./log-batch-gate.ts";
import { GetDraftDay, SaveDraftDay } from "./save-draft-day.ts";

const MAI = 7;
const AN = 8;
const TODAY = "2026-12-11" as VnDate;
const RULES: DraftRuleSet = { ruleSetId: 1, version: 1, instruction: "", rows: [{ project: "Sao Mai", kind: "A", defaultLogTicket: "SM-1", workTypeTickets: [], signals: { jiraPrefixes: [], repos: [], keywords: [] } }] };
const ORIGIN: AiOrigin = { userText: "x", aiEntry: { date: TODAY, logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "a" }, ruleSetId: 1, ruleVersion: 1, model: "m", at: "2026-12-11T02:00:00.000Z" };
const input = (over: Record<string, unknown> = {}) => ({ id: null, logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "a", ...over });

describe("095 GetDraftDay / SaveDraftDay (D-2, D-11, AC-13)", () => {
  let db: Database;
  let clock: ControllableClock;
  let drafts: SqliteDraftRepository;
  let get: GetDraftDay;
  let save: SaveDraftDay;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    clock = new ControllableClock();
    clock.set("2026-12-11T03:00:00Z");
    drafts = new SqliteDraftRepository(db);
    const unitOfWork = new SqliteUnitOfWork(db);
    get = new GetDraftDay({ drafts, unitOfWork, clock });
    save = new SaveDraftDay({ drafts, rules: { current: () => RULES }, unitOfWork, clock });
  });

  it("GET: ngày chưa có nháp → version 0, rỗng; sai dạng hoặc tương lai → invalid_date; chỉ nháp của chính mình", () => {
    expect(get.read(MAI, "2026-12-11")).toEqual({ ok: true, date: "2026-12-11", today: "2026-12-11", version: 0, entries: [] });
    expect(get.read(MAI, "2026-12-12")).toEqual({ ok: false, error: "invalid_date" });
    expect(get.read(MAI, "2026-02-30")).toEqual({ ok: false, error: "invalid_date" });
    save.save(AN, "2026-12-11", { baseVersion: 0, entries: [input()] });
    expect(get.read(MAI, "2026-12-11")).toMatchObject({ version: 0, entries: [] });
  });

  it("PUT: thêm, chuẩn hoá, nguồn ticket, phiên bản + 1; gửi lại y hệt → changed false, giữ phiên bản; fromAi không lộ aiOrigin", () => {
    const r = save.save(MAI, "2026-12-11", { baseVersion: 0, entries: [input({ logTicket: " sm-1 ", description: "  Sửa form  " }), input({ logTicket: "AB-2" })] });
    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(r).toMatchObject({ changed: true, date: "2026-12-11", today: "2026-12-11", version: 1 });
    expect(r.entries.map((e) => [e.logTicket, e.description, e.ticketSource, e.fromAi])).toEqual([["SM-1", "Sửa form", "rules", false], ["AB-2", "a", "user", false]]);
    expect(JSON.stringify(r)).not.toContain("aiOrigin");
    const again = save.save(MAI, "2026-12-11", { baseVersion: 1, entries: r.entries.map((e) => ({ id: e.id, logTicket: e.logTicket, workRef: e.workRef, durationMinutes: e.durationMinutes, description: e.description })) });
    expect(again).toMatchObject({ ok: true, changed: false, version: 1 });
  });

  it("PUT: baseVersion cũ → version_conflict { current }; dòng sai → invalid_draft với path + code; không ghi", () => {
    save.save(MAI, "2026-12-11", { baseVersion: 0, entries: [input()] });
    expect(save.save(MAI, "2026-12-11", { baseVersion: 0, entries: [] })).toEqual({ ok: false, error: "version_conflict", current: { version: 1 } });
    const bad = save.save(MAI, "2026-12-11", { baseVersion: 1, entries: [input({ logTicket: "abc", durationMinutes: 0 }), input({ id: 999 })] });
    expect(bad).toMatchObject({ ok: false, error: "invalid_draft" });
    if (bad.ok || bad.error !== "invalid_draft") throw new Error("expected invalid_draft");
    expect(bad.issues).toEqual(expect.arrayContaining([{ path: "entries.0.logTicket", code: "invalid_ticket" }, { path: "entries.0.durationMinutes", code: "invalid_duration" }, { path: "entries.1.id", code: "unknown_entry" }]));
    expect(get.read(MAI, "2026-12-11")).toMatchObject({ version: 1 });
    expect(save.save(MAI, "2026-12-12", { baseVersion: 0, entries: [] })).toEqual({ ok: false, error: "invalid_date" });
  });

  it("206: chỉ dòng chưa rõ mang issueUrl của ticket, ở cả PUT và GET; chưa đặt địa chỉ Jira thì không", () => {
    const issueUrlOf = (key: string) => `https://jira.e2e.test/browse/${key}`;
    const deps = { drafts, rules: { current: () => RULES }, unitOfWork: new SqliteUnitOfWork(db), clock, issueUrlOf };
    const saved = new SaveDraftDay(deps).save(MAI, "2026-12-11", { baseVersion: 0, entries: [input({ uncertain: true, uncertainTicket: "SM-1", logTicket: "SM-2" }), input({ uncertain: true }), input()] });
    if (!saved.ok) throw new Error(JSON.stringify(saved));
    const urls = ["https://jira.e2e.test/browse/SM-1", undefined, undefined];
    expect(saved.entries.map((e) => e.issueUrl)).toEqual(urls);
    const read = new GetDraftDay(deps).read(MAI, "2026-12-11");
    expect(read.ok && read.entries.map((e) => e.issueUrl)).toEqual(urls);
    const unset = get.read(MAI, "2026-12-11");
    expect(unset.ok && unset.entries.some((e) => "issueUrl" in e)).toBe(false);
  });

  it("PUT: sửa tay dòng do AI soạn giữ aiOrigin (fromAi true), xoá dòng = bỏ khỏi danh sách", () => {
    const [id1] = drafts.writeDays(MAI, [{ date: TODAY, version: 1, entries: [{ id: null, date: TODAY, position: 0, logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "a", ticketSource: "rules", aiOrigin: ORIGIN, dateGuessed: true, held: false, uncertain: false }, { id: null, date: TODAY, position: 1, logTicket: "SM-1", workRef: null, durationMinutes: 30, description: "b", ticketSource: "rules", aiOrigin: null, dateGuessed: false, held: false, uncertain: false }] }], "2026-12-11T02:00:00.000Z")[0] ?? [];
    const r = save.save(MAI, "2026-12-11", { baseVersion: 1, entries: [input({ id: id1, durationMinutes: 90 })] });
    expect(r).toMatchObject({ ok: true, changed: true, version: 2, entries: [{ id: id1, durationMinutes: 90, fromAi: true, dateGuessed: true }] });
    expect(drafts.entriesOfDates(MAI, [TODAY])[0]?.aiOrigin).toEqual(ORIGIN);
  });
});

describe("096 SaveDraftDay khi lô log đang chạy (D-8, AC-12)", () => {
  it("lô của người này đang chạy → batch_in_progress, không ghi; người khác vẫn lưu; nhả cổng → lưu được", () => {
    const db = openAppStorage({ path: ":memory:" });
    const clock = new ControllableClock();
    clock.set("2026-12-11T03:00:00Z");
    const drafts = new SqliteDraftRepository(db);
    const gate = new LogBatchGate();
    const save = new SaveDraftDay({ drafts, rules: { current: () => RULES }, unitOfWork: new SqliteUnitOfWork(db), clock, batchGate: gate });
    gate.tryEnter(MAI);
    expect(save.save(MAI, "2026-12-11", { baseVersion: 0, entries: [input()] })).toEqual({ ok: false, error: "batch_in_progress" });
    expect(drafts.versionsOf(MAI, [TODAY]).get(TODAY)).toBe(0);
    expect(save.save(AN, "2026-12-11", { baseVersion: 0, entries: [input()] })).toMatchObject({ ok: true, version: 1 });
    gate.leave(MAI);
    expect(save.save(MAI, "2026-12-11", { baseVersion: 0, entries: [input()] })).toMatchObject({ ok: true, version: 1 });
  });
});
