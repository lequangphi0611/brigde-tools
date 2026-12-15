import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import type { ProjectMappingInput } from "../domain/project-mapping.ts";
import { SqliteRuleSetRepository } from "../infrastructure/sqlite-rule-set-repository.ts";
import { GetRuleSet } from "./get-rule-set.ts";
import { ListRuleSets } from "./list-rule-sets.ts";
import { ActivateRuleSet, CreateRuleSet, DeleteRuleSet, RenameRuleSet } from "./manage-rule-sets.ts";
import { SaveRuleSet } from "./save-rule-set.ts";

const T0 = "2026-12-11T03:00:00.000Z";
const T1 = "2026-12-11T04:30:00.000Z";
const MAI = 2;
const AN = 3;
const ops: ProjectMappingInput = { project: "Ops", kind: "A", defaultLogTicket: null, workTypeTickets: [], signals: { jiraPrefixes: [], repos: [], keywords: [] }, referencePatterns: ["OPS-{số}"] };

describe("094 ListRuleSets, GetRuleSet.byId, CreateRuleSet, RenameRuleSet, ActivateRuleSet, DeleteRuleSet (D-4, AC-9)", () => {
  let db: Database;
  let clock: ControllableClock;
  let save: SaveRuleSet;
  let list: ListRuleSets;
  let get: GetRuleSet;
  let create: CreateRuleSet;
  let rename: RenameRuleSet;
  let activate: ActivateRuleSet;
  let remove: DeleteRuleSet;
  const count = (table: string) => (db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
  const idOf = (r: { ok: boolean; ruleSet?: { id: number } }): number => (r.ok && r.ruleSet ? r.ruleSet.id : -1);
  const activeCount = (owner: number) => list.forUser(owner).filter((s) => s.active).length;

  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    clock = new ControllableClock();
    clock.set(T0);
    const repository = new SqliteRuleSetRepository(db);
    const unitOfWork = new SqliteUnitOfWork(db);
    save = new SaveRuleSet({ repository, unitOfWork, clock });
    list = new ListRuleSets({ repository, unitOfWork });
    get = new GetRuleSet({ repository, unitOfWork });
    create = new CreateRuleSet({ repository, unitOfWork, clock });
    rename = new RenameRuleSet({ repository, unitOfWork });
    activate = new ActivateRuleSet({ repository, unitOfWork });
    remove = new DeleteRuleSet({ repository, unitOfWork, clock });
  });

  it("CreateRuleSet: bộ đầu tiên active, bộ sau không; bộ mới chưa có phiên bản; tên chuẩn hoá; danh sách theo thứ tự tạo", () => {
    const first = create.create(MAI, { name: "  Bộ A " });
    expect(first).toEqual({ ok: true, ruleSet: { id: expect.any(Number), name: "Bộ A", active: true, version: null, savedAt: null } });
    clock.set(T1);
    const second = create.create(MAI, { name: "Bộ B" });
    expect(second).toEqual({ ok: true, ruleSet: { id: expect.any(Number), name: "Bộ B", active: false, version: null, savedAt: null } });
    expect(list.forUser(MAI).map((s) => s.name)).toEqual(["Bộ A", "Bộ B"]);
    expect(count("logging_rule_set_version")).toBe(0);
    expect(get.forUser(MAI)).toBeNull();
    expect(get.byId(MAI, idOf(second))).toEqual({ ok: true, ruleSet: { id: idOf(second), name: "Bộ B", active: false, version: null, savedAt: null, rows: [], instruction: "" } });
  });

  it("CreateRuleSet: tên sai → invalid_name + code; trùng (NFC + chữ thường, chỉ bộ còn sống) → duplicate_name; bộ thứ 11 còn sống → too_many_rule_sets; không ghi", () => {
    save.save(MAI, { baseVersion: null, rows: [] });
    expect(create.create(MAI, { name: "" })).toEqual({ ok: false, error: "invalid_name", code: "required" });
    expect(create.create(MAI, { name: "a".repeat(101) })).toEqual({ ok: false, error: "invalid_name", code: "too_long" });
    expect(create.create(MAI, { name: "Sao\u0007Mai" })).toEqual({ ok: false, error: "invalid_name", code: "invalid_text" });
    expect(create.create(MAI, { name: "bộ rule 1" })).toEqual({ ok: false, error: "duplicate_name" });
    expect(create.create(MAI, { name: "BỘ RULE 1".normalize("NFD") })).toEqual({ ok: false, error: "duplicate_name" });
    expect(create.create(AN, { name: "Bộ rule 1" })).toMatchObject({ ok: true, ruleSet: { active: true } });
    for (let i = 2; i <= 10; i++) expect(create.create(MAI, { name: `Bộ ${i}` })).toMatchObject({ ok: true });
    expect(count("logging_rule_set")).toBe(11);
    expect(create.create(MAI, { name: "Bộ 11" })).toEqual({ ok: false, error: "too_many_rule_sets", max: 10 });
    expect(count("logging_rule_set")).toBe(11);
    const last = list.forUser(MAI).at(-1)!;
    expect(remove.delete(MAI, last.id)).toEqual({ ok: true });
    expect(create.create(MAI, { name: last.name })).toMatchObject({ ok: true, ruleSet: { name: last.name } });
  });

  it("RenameRuleSet: không tạo phiên bản, giữ version/savedAt; tên giống hệt → không ghi; trùng bộ khác → duplicate_name; đổi hoa thường tên của chính nó được", () => {
    const v = save.save(MAI, { baseVersion: null, rows: [ops] });
    const id1 = v.ok ? v.ruleSet.ruleSetId : -1;
    const id2 = idOf(create.create(MAI, { name: "Dự án ngoài giờ" }));
    clock.set(T1);
    expect(rename.rename(MAI, id1, { name: "Dự án ngoài giờ" })).toEqual({ ok: false, error: "duplicate_name" });
    expect(rename.rename(MAI, id1, { name: " Sao Mai + Core " })).toEqual({ ok: true, ruleSet: { id: id1, name: "Sao Mai + Core", active: true, version: 1, savedAt: T0 } });
    db.raw.exec("CREATE TRIGGER no_update BEFORE UPDATE ON logging_rule_set BEGIN SELECT RAISE(ABORT, 'x'); END");
    expect(rename.rename(MAI, id1, { name: "Sao Mai + Core" })).toMatchObject({ ok: true, ruleSet: { name: "Sao Mai + Core" } });
    db.raw.exec("DROP TRIGGER no_update");
    expect(rename.rename(MAI, id2, { name: "dự án NGOÀI giờ" })).toMatchObject({ ok: true, ruleSet: { name: "dự án NGOÀI giờ" } });
    expect(rename.rename(MAI, id2, { name: "" })).toEqual({ ok: false, error: "invalid_name", code: "required" });
    expect(count("logging_rule_set_version")).toBe(1);
  });

  it("ActivateRuleSet: giữ đúng một bộ active, trả danh sách sau khi đổi, không tạo phiên bản; đã là bộ đang dùng → không ghi", () => {
    const id1 = idOf(create.create(MAI, { name: "A" }));
    const id2 = idOf(create.create(MAI, { name: "B" }));
    const r = activate.activate(MAI, id2);
    expect(r).toEqual({ ok: true, ruleSets: [expect.objectContaining({ id: id1, active: false }), expect.objectContaining({ id: id2, active: true })] });
    expect(activeCount(MAI)).toBe(1);
    db.raw.exec("CREATE TRIGGER no_update BEFORE UPDATE ON logging_rule_set BEGIN SELECT RAISE(ABORT, 'x'); END");
    expect(activate.activate(MAI, id2)).toMatchObject({ ok: true });
    db.raw.exec("DROP TRIGGER no_update");
    expect(count("logging_rule_set_version")).toBe(0);
  });

  it("DeleteRuleSet: bộ đang dùng còn bộ khác → rule_set_active; bộ khác xoá được; bộ duy nhất xoá được, người đó về 0 bộ; phiên bản giữ nguyên", () => {
    const v = save.save(MAI, { baseVersion: null, rows: [ops] });
    const id1 = v.ok ? v.ruleSet.ruleSetId : -1;
    const id2 = idOf(create.create(MAI, { name: "B" }));
    save.save(MAI, { ruleSetId: id2, baseVersion: null, rows: [] });
    expect(remove.delete(MAI, id1)).toEqual({ ok: false, error: "rule_set_active" });
    expect(remove.delete(MAI, id2)).toEqual({ ok: true });
    expect(list.forUser(MAI).map((s) => s.id)).toEqual([id1]);
    expect(remove.delete(MAI, id1)).toEqual({ ok: true });
    expect([list.forUser(MAI), get.forUser(MAI)]).toEqual([[], null]);
    expect(count("logging_rule_set_version")).toBe(2);
    expect(db.raw.prepare("SELECT deleted_at FROM logging_rule_set ORDER BY id").all()).toEqual([{ deleted_at: T0 }, { deleted_at: T0 }]);
  });

  it("mọi thao tác trên bộ đã xoá / của người khác / không có → not_found; bộ của người khác không đổi", () => {
    const mai = idOf(create.create(MAI, { name: "Của Mai" }));
    const gone = idOf(create.create(MAI, { name: "Đã xoá" }));
    remove.delete(MAI, gone);
    create.create(AN, { name: "Của An" });
    for (const [owner, id] of [[AN, mai], [MAI, gone], [MAI, 9999]] as const) {
      expect(get.byId(owner, id)).toEqual({ ok: false, error: "not_found" });
      expect(rename.rename(owner, id, { name: "X" })).toEqual({ ok: false, error: "not_found" });
      expect(activate.activate(owner, id)).toEqual({ ok: false, error: "not_found" });
      expect(remove.delete(owner, id)).toEqual({ ok: false, error: "not_found" });
      expect(save.save(owner, { ruleSetId: id, baseVersion: null, rows: [] })).toEqual({ ok: false, error: "rule_set_not_found" });
    }
    expect(list.forUser(MAI)).toEqual([{ id: mai, name: "Của Mai", active: true, version: null, savedAt: null }]);
    expect(list.forUser(AN).map((s) => s.name)).toEqual(["Của An"]);
  });

  it("GetRuleSet.byId: phiên bản hiện hành của bộ (rows + instruction), cả khi không phải bộ đang dùng", () => {
    save.save(MAI, { baseVersion: null, rows: [] });
    const id2 = idOf(create.create(MAI, { name: "B" }));
    clock.set(T1);
    save.save(MAI, { ruleSetId: id2, baseVersion: null, rows: [ops], instruction: " Họp: 15 phút \r\n" });
    expect(get.byId(MAI, id2)).toEqual({ ok: true, ruleSet: { id: id2, name: "B", active: false, version: 1, savedAt: T1, rows: [expect.objectContaining({ project: "Ops" })], instruction: "Họp: 15 phút" } });
  });

  it("không log, không event: use case chỉ nhận repository, unitOfWork (+ clock khi ghi giờ)", () => {
    const keys = (o: object) => Object.keys((o as unknown as { deps: object }).deps).sort();
    expect([keys(list), keys(get), keys(create), keys(rename), keys(activate), keys(remove)]).toEqual([
      ["repository", "unitOfWork"],
      ["repository", "unitOfWork"],
      ["clock", "repository", "unitOfWork"],
      ["repository", "unitOfWork"],
      ["repository", "unitOfWork"],
      ["clock", "repository", "unitOfWork"],
    ]);
  });
});

describe("100 DeleteRuleSet xoá bản share trong cùng transaction (D-2, AC-9)", () => {
  class FailingShareDelete extends SqliteRuleSetRepository {
    override deleteShare(): void {
      throw new Error("deleteShare failed");
    }
  }

  it("xoá bộ đã share: bản share mất cùng lúc; lỗi giữa chừng → bộ và bản share giữ nguyên", () => {
    const db = openAppStorage({ path: ":memory:" });
    const clock = new ControllableClock();
    clock.set(T0);
    const repository = new SqliteRuleSetRepository(db);
    const unitOfWork = new SqliteUnitOfWork(db);
    const save = new SaveRuleSet({ repository, unitOfWork, clock });
    const create = new CreateRuleSet({ repository, unitOfWork, clock });
    const v = save.save(MAI, { baseVersion: null, rows: [ops] });
    const id = v.ok ? v.ruleSet.ruleSetId : -1;
    const side = create.create(MAI, { name: "Bộ phụ" });
    const sideId = side.ok ? side.ruleSet.id : -1;
    save.save(MAI, { ruleSetId: sideId, baseVersion: null, rows: [ops] });
    repository.upsertShare({ ruleSetId: id, version: 1, name: "Bộ rule 1", sharedAt: T0 });
    repository.upsertShare({ ruleSetId: sideId, version: 1, name: "Bộ phụ", sharedAt: T0 });

    const failing = new DeleteRuleSet({ repository: new FailingShareDelete(db), unitOfWork, clock });
    expect(() => failing.delete(MAI, sideId)).toThrow("deleteShare failed");
    expect(repository.findById(sideId)?.deletedAt).toBeNull();
    expect(repository.findShare(sideId)).not.toBeNull();

    expect(new DeleteRuleSet({ repository, unitOfWork, clock }).delete(MAI, sideId)).toEqual({ ok: true });
    expect(repository.findById(sideId)?.deletedAt).toBe(T0);
    expect(repository.findShare(sideId)).toBeNull();
    expect(repository.findShare(id)).toEqual({ ruleSetId: id, version: 1, name: "Bộ rule 1", sharedAt: T0 });
  });
});
