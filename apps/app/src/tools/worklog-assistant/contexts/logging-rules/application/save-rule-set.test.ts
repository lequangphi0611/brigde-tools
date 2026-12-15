import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import type { ProjectMappingInput } from "../domain/project-mapping.ts";
import { SqliteRuleSetRepository } from "../infrastructure/sqlite-rule-set-repository.ts";
import { GetRuleSet } from "./get-rule-set.ts";
import { ActivateRuleSet, CreateRuleSet, DeleteRuleSet } from "./manage-rule-sets.ts";
import { SaveRuleSet } from "./save-rule-set.ts";

const T0 = "2026-12-11T03:00:00.000Z";
const T1 = "2026-12-11T04:30:00.000Z";
const MAI = 2;
const AN = 3;

const RULES_INPUT: ProjectMappingInput[] = [
  {
    project: "  Sao Mai  ",
    kind: "B",
    defaultLogTicket: "smlog-1",
    workTypeTickets: [{ workType: "họp", ticket: "smlog-2" }],
    signals: { jiraPrefixes: ["sm"], repos: ["sao-mai/web"], keywords: ["sao mai", "", "sao mai"] },
    referencePatterns: ["https://ghes.e2e.test/sao-mai/{ten}/issues/{so}", "sao-mai/{tên}#{số}"],
  },
  { project: "Core API", kind: "A", defaultLogTicket: "", workTypeTickets: [], signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] }, referencePatterns: ["CORE-{số}"] },
];
const RULES_V1 = [
  {
    project: "Sao Mai",
    kind: "B",
    defaultLogTicket: "SMLOG-1",
    workTypeTickets: [{ workType: "họp", ticket: "SMLOG-2" }],
    signals: { jiraPrefixes: ["SM"], repos: ["sao-mai/web"], keywords: ["sao mai"] },
    referencePatterns: ["https://ghes.e2e.test/sao-mai/{tên}/issues/{số}", "sao-mai/{tên}#{số}"],
  },
  { project: "Core API", kind: "A", defaultLogTicket: null, workTypeTickets: [], signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] }, referencePatterns: ["CORE-{số}"] },
];
const withOps = (rows: ProjectMappingInput[]): ProjectMappingInput[] => [...rows, { ...rows[1]!, project: "Ops", referencePatterns: ["OPS-{số}"] }];

describe("093 SaveRuleSet, GetRuleSet (D-4, AC-11)", () => {
  let db: Database;
  let clock: ControllableClock;
  let save: SaveRuleSet;
  let get: GetRuleSet;
  const count = (table: string) => (db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    clock = new ControllableClock();
    clock.set(T0);
    const repository = new SqliteRuleSetRepository(db);
    save = new SaveRuleSet({ repository, unitOfWork: new SqliteUnitOfWork(db), clock });
    get = new GetRuleSet({ repository, unitOfWork: new SqliteUnitOfWork(db) });
  });

  it("chưa có bộ: GetRuleSet → null; lưu với baseVersion null → tạo bộ + phiên bản 1 đã chuẩn hoá, savedAt từ Clock", () => {
    expect(get.forUser(MAI)).toBeNull();
    const r = save.save(MAI, { baseVersion: null, rows: RULES_INPUT });
    expect(r).toEqual({ ok: true, changed: true, ruleSet: { ruleSetId: expect.any(Number), version: 1, savedAt: T0, rows: RULES_V1, instruction: "" } });
    expect(get.forUser(MAI)).toEqual(r.ok ? r.ruleSet : null);
    expect([count("logging_rule_set"), count("logging_rule_set_version")]).toEqual([1, 1]);
  });

  it("bộ rỗng lưu được (phiên bản 1, 0 dòng)", () => {
    expect(save.save(MAI, { baseVersion: null, rows: [] })).toMatchObject({ ok: true, changed: true, ruleSet: { version: 1, rows: [] } });
  });

  it("có bộ + baseVersion đúng → phiên bản kế tiếp (cùng bộ); nội dung chuẩn hoá giống hệt (khác dạng gõ) → changed false, không ghi, giữ savedAt", () => {
    const v1 = save.save(MAI, { baseVersion: null, rows: RULES_INPUT });
    clock.set(T1);
    const v2 = save.save(MAI, { baseVersion: 1, rows: withOps(RULES_INPUT) });
    expect(v2).toMatchObject({ ok: true, changed: true, ruleSet: { version: 2, savedAt: T1 } });
    expect(v1.ok && v2.ok && v1.ruleSet.ruleSetId === v2.ruleSet.ruleSetId).toBe(true);
    clock.set("2026-12-11T05:00:00.000Z");
    const v1rows = v2.ok ? v2.ruleSet.rows : [];
    const again = save.save(MAI, { baseVersion: 2, rows: withOps(RULES_INPUT) });
    expect(again).toEqual({ ok: true, changed: false, ruleSet: { ruleSetId: expect.any(Number), version: 2, savedAt: T1, rows: v1rows, instruction: "" } });
    const normalized = save.save(MAI, { baseVersion: 2, rows: v1rows as unknown as ProjectMappingInput[] });
    expect(normalized).toMatchObject({ ok: true, changed: false, ruleSet: { version: 2 } });
    expect(count("logging_rule_set_version")).toBe(2);
  });

  it("baseVersion lệch (lớn hơn, nhỏ hơn, null khi đã có, số khi chưa có) → version_conflict kèm current, không ghi", () => {
    expect(save.save(MAI, { baseVersion: 1, rows: RULES_INPUT })).toEqual({ ok: false, error: "version_conflict", current: null });
    expect(count("logging_rule_set")).toBe(0);
    save.save(MAI, { baseVersion: null, rows: RULES_INPUT });
    save.save(MAI, { baseVersion: 1, rows: withOps(RULES_INPUT) });
    const current = { version: 2, savedAt: T0 };
    for (const baseVersion of [3, 1, null]) expect(save.save(MAI, { baseVersion, rows: RULES_INPUT })).toEqual({ ok: false, error: "version_conflict", current });
    expect([count("logging_rule_set"), count("logging_rule_set_version")]).toEqual([1, 2]);
  });

  it("lỗi kiểm → invalid_rule_set + issues, không ghi gì (kể cả khi baseVersion cũng lệch)", () => {
    const bad = [{ ...RULES_INPUT[0]!, defaultLogTicket: "" }];
    expect(save.save(MAI, { baseVersion: null, rows: bad })).toEqual({ ok: false, error: "invalid_rule_set", issues: [{ path: "rows.0.defaultLogTicket", code: "log_ticket_required" }] });
    expect(save.save(MAI, { baseVersion: 9, rows: bad })).toMatchObject({ ok: false, error: "invalid_rule_set" });
    expect([count("logging_rule_set"), count("logging_rule_set_version")]).toEqual([0, 0]);
  });

  it("hai người độc lập; một người không bao giờ có hai bộ", () => {
    const mai = save.save(MAI, { baseVersion: null, rows: RULES_INPUT });
    const an = save.save(AN, { baseVersion: null, rows: [] });
    expect(an).toMatchObject({ ok: true, changed: true, ruleSet: { version: 1, rows: [] } });
    expect(mai.ok && an.ok && mai.ruleSet.ruleSetId !== an.ruleSet.ruleSetId).toBe(true);
    expect(get.forUser(MAI)?.rows).toEqual(RULES_V1);
    expect(get.forUser(AN)?.rows).toEqual([]);
    save.save(MAI, { baseVersion: 1, rows: [] });
    expect(db.raw.prepare("SELECT owner_user_id, COUNT(*) AS n FROM logging_rule_set GROUP BY owner_user_id ORDER BY owner_user_id").all()).toEqual([
      { owner_user_id: MAI, n: 1 },
      { owner_user_id: AN, n: 1 },
    ]);
  });

  it("lỗi giữa transaction (ghi phiên bản thất bại) → không còn bộ mồ côi", () => {
    db.raw.exec("CREATE TRIGGER fail_version BEFORE INSERT ON logging_rule_set_version BEGIN SELECT RAISE(ABORT, 'x'); END");
    expect(() => save.save(MAI, { baseVersion: null, rows: RULES_INPUT })).toThrow();
    expect(count("logging_rule_set")).toBe(0);
  });

  it("không log, không event: use case chỉ nhận repository, unitOfWork, clock", () => {
    expect(Object.keys((save as unknown as { deps: object }).deps).sort()).toEqual(["clock", "repository", "unitOfWork"]);
  });
});

describe("094 SaveRuleSet: bộ đích, instruction (D-4, AC-9)", () => {
  const INSTR_INPUT = "  Comment: [{ticket}] mô tả ngắn\n\nHọp: log vào ticket họp, làm tròn 15 phút  \n";
  const INSTR_V = "Comment: [{ticket}] mô tả ngắn\n\nHọp: log vào ticket họp, làm tròn 15 phút";
  let db: Database;
  let clock: ControllableClock;
  let save: SaveRuleSet;
  let get: GetRuleSet;
  let create: CreateRuleSet;
  let activate: ActivateRuleSet;
  let remove: DeleteRuleSet;
  const count = (table: string) => (db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    clock = new ControllableClock();
    clock.set(T0);
    const repository = new SqliteRuleSetRepository(db);
    const unitOfWork = new SqliteUnitOfWork(db);
    save = new SaveRuleSet({ repository, unitOfWork, clock });
    get = new GetRuleSet({ repository, unitOfWork });
    create = new CreateRuleSet({ repository, unitOfWork, clock });
    activate = new ActivateRuleSet({ repository, unitOfWork });
    remove = new DeleteRuleSet({ repository, unitOfWork, clock });
  });

  it("chưa có bộ + baseVersion null (không ruleSetId) → tạo ngầm \"Bộ rule 1\" đang dùng + phiên bản 1", () => {
    const r = save.save(MAI, { baseVersion: null, rows: RULES_INPUT });
    const id = r.ok ? r.ruleSet.ruleSetId : -1;
    expect(db.raw.prepare("SELECT id, owner_user_id, name, active, deleted_at FROM logging_rule_set").all()).toEqual([{ id, owner_user_id: MAI, name: "Bộ rule 1", active: 1, deleted_at: null }]);
  });

  it("chỉ đổi instruction → phiên bản mới; instruction chuẩn hoá; gửi lại khác dạng gõ → changed false; instruction vắng → giữ instruction hiện hành", () => {
    save.save(MAI, { baseVersion: null, rows: RULES_INPUT });
    clock.set(T1);
    const v2 = save.save(MAI, { baseVersion: 1, rows: RULES_INPUT, instruction: INSTR_INPUT });
    expect(v2).toMatchObject({ ok: true, changed: true, ruleSet: { version: 2, savedAt: T1, rows: RULES_V1, instruction: INSTR_V } });
    expect(save.save(MAI, { baseVersion: 2, rows: RULES_INPUT, instruction: `${INSTR_V}\r\n` })).toMatchObject({ ok: true, changed: false, ruleSet: { version: 2 } });
    expect(save.save(MAI, { baseVersion: 2, rows: RULES_INPUT })).toMatchObject({ ok: true, changed: false, ruleSet: { version: 2, instruction: INSTR_V } });
    const v3 = save.save(MAI, { baseVersion: 2, rows: withOps(RULES_INPUT) });
    expect(v3).toMatchObject({ ok: true, changed: true, ruleSet: { version: 3, instruction: INSTR_V } });
    expect(save.save(MAI, { baseVersion: 3, rows: withOps(RULES_INPUT), instruction: "" })).toMatchObject({ ok: true, changed: true, ruleSet: { version: 4, instruction: "" } });
    expect(get.forUser(MAI)).toMatchObject({ version: 4, instruction: "" });
  });

  it("lỗi rows và lỗi instruction trả chung một danh sách (instruction trước), không ghi; instruction invalid_text / too_long", () => {
    const bad = [{ ...RULES_INPUT[0]!, defaultLogTicket: "" }];
    expect(save.save(MAI, { baseVersion: null, rows: bad, instruction: "x".repeat(4001) })).toEqual({
      ok: false,
      error: "invalid_rule_set",
      issues: [{ path: "instruction", code: "too_long" }, { path: "rows.0.defaultLogTicket", code: "log_ticket_required" }],
    });
    expect(save.save(MAI, { baseVersion: null, rows: [], instruction: "a\u0000b" })).toEqual({ ok: false, error: "invalid_rule_set", issues: [{ path: "instruction", code: "invalid_text" }] });
    expect(save.save(MAI, { baseVersion: null, rows: [], instruction: "x".repeat(4000) })).toMatchObject({ ok: true, changed: true });
    expect(count("logging_rule_set_version")).toBe(1);
  });

  it("không ruleSetId → bộ đang dùng (đổi bộ đang dùng thì đích đổi); có ruleSetId → bộ đó, phiên bản đếm riêng theo bộ", () => {
    const v1 = save.save(MAI, { baseVersion: null, rows: RULES_INPUT });
    const id1 = v1.ok ? v1.ruleSet.ruleSetId : -1;
    const made = create.create(MAI, { name: "Dự án ngoài giờ" });
    const id2 = made.ok ? made.ruleSet.id : -1;
    expect(save.save(MAI, { ruleSetId: id2, baseVersion: null, rows: [] })).toMatchObject({ ok: true, changed: true, ruleSet: { ruleSetId: id2, version: 1 } });
    expect(save.save(MAI, { ruleSetId: id2, baseVersion: null, rows: [] })).toEqual({ ok: false, error: "version_conflict", current: { version: 1, savedAt: T0 } });
    expect(save.save(MAI, { baseVersion: 1, rows: withOps(RULES_INPUT) })).toMatchObject({ ok: true, ruleSet: { ruleSetId: id1, version: 2 } });
    activate.activate(MAI, id2);
    expect(save.save(MAI, { baseVersion: 1, rows: RULES_INPUT })).toMatchObject({ ok: true, ruleSet: { ruleSetId: id2, version: 2 } });
    expect(get.forUser(MAI)).toMatchObject({ ruleSetId: id2, version: 2 });
    expect(db.raw.prepare("SELECT rule_set_id, MAX(version) AS v FROM logging_rule_set_version GROUP BY rule_set_id ORDER BY rule_set_id").all()).toEqual([
      { rule_set_id: id1, v: 2 },
      { rule_set_id: id2, v: 2 },
    ]);
  });

  it("ruleSetId của người khác / đã xoá / không có → rule_set_not_found, sau kiểm nội dung, trước so phiên bản", () => {
    const an = save.save(AN, { baseVersion: null, rows: [] });
    const anId = an.ok ? an.ruleSet.ruleSetId : -1;
    save.save(MAI, { baseVersion: null, rows: [] });
    const made = create.create(MAI, { name: "Xoá" });
    const gone = made.ok ? made.ruleSet.id : -1;
    remove.delete(MAI, gone);
    for (const ruleSetId of [anId, gone, 999]) {
      expect(save.save(MAI, { ruleSetId, baseVersion: 7, rows: [] })).toEqual({ ok: false, error: "rule_set_not_found" });
      expect(save.save(MAI, { ruleSetId, baseVersion: 7, rows: [], instruction: "x".repeat(4001) })).toMatchObject({ ok: false, error: "invalid_rule_set" });
    }
    expect(count("logging_rule_set_version")).toBe(2);
  });

  it("xoá bộ duy nhất rồi lưu không ruleSetId → bộ mới \"Bộ rule 1\" đang dùng, id mới", () => {
    const v1 = save.save(MAI, { baseVersion: null, rows: [] });
    const id1 = v1.ok ? v1.ruleSet.ruleSetId : -1;
    remove.delete(MAI, id1);
    expect(get.forUser(MAI)).toBeNull();
    expect(save.save(MAI, { baseVersion: 1, rows: [] })).toEqual({ ok: false, error: "version_conflict", current: null });
    const again = save.save(MAI, { baseVersion: null, rows: [] });
    expect(again).toMatchObject({ ok: true, changed: true, ruleSet: { version: 1 } });
    expect(again.ok && again.ruleSet.ruleSetId).toBeGreaterThan(id1);
    expect(db.raw.prepare("SELECT name, active FROM logging_rule_set WHERE deleted_at IS NULL").all()).toEqual([{ name: "Bộ rule 1", active: 1 }]);
  });
});
