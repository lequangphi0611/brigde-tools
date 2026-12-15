import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import type { ProjectMapping, ProjectMappingInput } from "../domain/project-mapping.ts";
import { ruleSetContentJson } from "../domain/rule-set.ts";
import { SqliteRuleSetRepository } from "../infrastructure/sqlite-rule-set-repository.ts";
import { ListRuleSets } from "./list-rule-sets.ts";
import { CreateRuleSet } from "./manage-rule-sets.ts";
import { SaveRuleSet } from "./save-rule-set.ts";
import type { ShareOwnerDirectory } from "./share-owner-directory.port.ts";
import { ShareRuleSet } from "./share-rule-set.ts";
import { CopySharedRuleSet, GetSharedRuleSet, ListSharedRuleSets } from "./shared-rule-sets.ts";

const T0 = "2026-12-11T03:00:00.000Z";
const T1 = "2026-12-11T04:30:00.000Z";
const ADMIN = 1;
const MAI = 2;
const AN = 3;
const ops: ProjectMappingInput = { project: "Ops", kind: "A", defaultLogTicket: null, workTypeTickets: [], signals: { jiraPrefixes: [], repos: [], keywords: [] }, referencePatterns: ["OPS-{số}"] };
const saoMai: ProjectMappingInput = { project: "Sao Mai", kind: "B", defaultLogTicket: "SMLOG-1", workTypeTickets: [{ workType: "họp", ticket: "SMLOG-2" }], signals: { jiraPrefixes: ["SM"], repos: [], keywords: [] }, referencePatterns: ["SM-{số}"] };

class FakeOwners implements ShareOwnerDirectory {
  readonly eligible = new Map<number, string>([
    [ADMIN, "fake-user"],
    [MAI, "mai"],
    [AN, "an"],
  ]);
  eligibleOwners(userIds: readonly number[]): ReadonlyMap<number, string> {
    return new Map(userIds.flatMap((id) => (this.eligible.has(id) ? [[id, this.eligible.get(id)!] as const] : [])));
  }
}

describe("100 ListSharedRuleSets, GetSharedRuleSet, CopySharedRuleSet (D-5, AC-8, AC-9)", () => {
  let db: Database;
  let clock: ControllableClock;
  let repository: SqliteRuleSetRepository;
  let owners: FakeOwners;
  let save: SaveRuleSet;
  let share: ShareRuleSet;
  let list: ListSharedRuleSets;
  let get: GetSharedRuleSet;
  let copy: CopySharedRuleSet;
  let mine: ListRuleSets;
  let create: CreateRuleSet;
  let id: number;
  const count = (table: string) => (db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    clock = new ControllableClock();
    clock.set(T0);
    repository = new SqliteRuleSetRepository(db);
    owners = new FakeOwners();
    const unitOfWork = new SqliteUnitOfWork(db);
    save = new SaveRuleSet({ repository, unitOfWork, clock });
    share = new ShareRuleSet({ repository, unitOfWork, clock });
    list = new ListSharedRuleSets({ repository, owners, unitOfWork });
    get = new GetSharedRuleSet({ repository, owners, unitOfWork });
    copy = new CopySharedRuleSet({ repository, owners, unitOfWork, clock });
    mine = new ListRuleSets({ repository, unitOfWork });
    create = new CreateRuleSet({ repository, unitOfWork, clock });
    const v = save.save(MAI, { baseVersion: null, rows: [saoMai, ops], instruction: "Họp: log vào ticket họp" });
    id = v.ok ? v.ruleSet.ruleSetId : -1;
    share.share(MAI, id, { version: 1 });
  });

  it("danh sách cho người khác (không gồm bộ của chính mình), chi tiết đúng phiên bản ghim; khoá đúng như D-6", () => {
    expect(list.forUser(AN)).toEqual([{ id, name: "Bộ rule 1", ownerName: "mai", version: 1, sharedAt: T0, projectCount: 2 }]);
    expect(list.forUser(MAI)).toEqual([]);
    const seen = get.of(AN, id);
    expect(seen.ok).toBe(true);
    if (!seen.ok) return;
    expect(Object.keys(seen.sharedRuleSet).sort()).toEqual(["id", "instruction", "name", "ownerName", "projectCount", "rows", "sharedAt", "version"]);
    expect(seen.sharedRuleSet.instruction).toBe("Họp: log vào ticket họp");
    expect(get.of(MAI, id)).toEqual({ ok: false, error: "not_found" });
    expect(get.of(AN, 999)).toEqual({ ok: false, error: "not_found" });
  });

  it("danh sách theo giờ share mới nhất trước; bộ đã xoá biến mất; admin làm chủ luôn hiện", () => {
    clock.set(T1);
    const a = save.save(ADMIN, { baseVersion: null, rows: [ops] });
    const adminSet = a.ok ? a.ruleSet.ruleSetId : -1;
    share.share(ADMIN, adminSet, { version: 1 });
    expect(list.forUser(AN).map((s) => [s.id, s.ownerName])).toEqual([
      [adminSet, "fake-user"],
      [id, "mai"],
    ]);
    repository.markDeleted(id, T1);
    expect(list.forUser(AN).map((s) => s.id)).toEqual([adminSet]);
  });

  it("AC-8 chủ không đủ điều kiện (khoá / mất quyền) → ẩn khỏi danh sách, chi tiết và copy not_found, bản ghi share còn; đủ lại → hiện lại cùng phiên bản; đổi username → ownerName theo", () => {
    owners.eligible.delete(MAI);
    expect(list.forUser(AN)).toEqual([]);
    expect(get.of(AN, id)).toEqual({ ok: false, error: "not_found" });
    expect(copy.copy(AN, id, { version: 1, name: "Bộ của An" })).toEqual({ ok: false, error: "not_found" });
    expect(count("logging_rule_set_share")).toBe(1);
    owners.eligible.set(MAI, "mai-moi");
    expect(list.forUser(AN)).toEqual([{ id, name: "Bộ rule 1", ownerName: "mai-moi", version: 1, sharedAt: T0, projectCount: 2 }]);
    expect(get.of(AN, id)).toMatchObject({ ok: true, sharedRuleSet: { ownerName: "mai-moi", version: 1 } });
  });

  it("copy thành công: bộ mới của người copy, phiên bản 1 có JSON chuẩn bằng hệt phiên bản ghim, đang dùng chỉ khi chưa có bộ; không liên kết gốc", () => {
    const first = copy.copy(AN, id, { version: 1, name: "  Bộ rule 1 " });
    expect(first).toEqual({ ok: true, ruleSet: { id: expect.any(Number), name: "Bộ rule 1", active: true, version: 1, savedAt: T0 } });
    const newId = first.ok ? first.ruleSet.id : -1;
    expect(newId).not.toBe(id);
    const copied = repository.version(newId, 1);
    expect(ruleSetContentJson(copied!.content)).toBe(ruleSetContentJson(repository.version(id, 1)!.content));
    expect(repository.findById(newId)).toMatchObject({ ownerUserId: AN, deletedAt: null });
    expect(repository.findShare(newId)).toBeNull();
    // Chỉ thêm bộ + phiên bản; bảng share không đổi; bộ của mai không đổi.
    expect(count("logging_rule_set_share")).toBe(1);
    expect(mine.forUser(MAI)).toEqual([{ id, name: "Bộ rule 1", active: true, version: 1, savedAt: T0 }]);
    const second = copy.copy(AN, id, { version: 1, name: "Bộ rule 1 (copy)" });
    expect(second).toMatchObject({ ok: true, ruleSet: { name: "Bộ rule 1 (copy)", active: false, version: 1 } });
    // Sửa bản copy không đụng bộ gốc.
    save.save(AN, { ruleSetId: newId, baseVersion: 1, rows: [ops] });
    expect(repository.currentStamp(id)).toEqual({ version: 1, savedAt: T0 });
    expect(get.of(AN, id)).toMatchObject({ ok: true, sharedRuleSet: { version: 1, projectCount: 2 } });
  });

  it("thứ tự lỗi: invalid_name → not_found → share_changed → too_many_rule_sets → duplicate_name → shared_content_invalid; lỗi không tạo bộ", () => {
    for (let i = 1; i <= 10; i++) create.create(AN, { name: i === 1 ? "Bộ rule 1" : `Bộ ${i}` });
    const before = count("logging_rule_set");
    // invalid_name thắng mọi lỗi khác (bản share không có, phiên bản sai, đủ 10 bộ).
    expect(copy.copy(AN, 999, { version: 9, name: "" })).toEqual({ ok: false, error: "invalid_name", code: "required" });
    expect(copy.copy(AN, 999, { version: 9, name: "Bộ rule 1" })).toEqual({ ok: false, error: "not_found" });
    expect(copy.copy(AN, id, { version: 9, name: "Bộ rule 1" })).toEqual({ ok: false, error: "share_changed", current: { ruleSetId: id, version: 1, name: "Bộ rule 1", sharedAt: T0 } });
    expect(copy.copy(AN, id, { version: 1, name: "Bộ rule 1" })).toEqual({ ok: false, error: "too_many_rule_sets", max: 10 });
    const last = mine.forUser(AN).at(-1)!;
    repository.markDeleted(last.id, T1);
    expect(copy.copy(AN, id, { version: 1, name: "BỘ RULE 1" })).toEqual({ ok: false, error: "duplicate_name" });
    // Phiên bản ghim không còn qua luật hiện hành (kiểu B thiếu ticket): giả lập bằng nội dung đã lưu ở dạng chuẩn.
    const broken = { rows: [{ ...repository.version(id, 1)!.content.rows[0]!, defaultLogTicket: null } as ProjectMapping], instruction: "" };
    repository.appendVersion(id, 2, broken, T1);
    share.share(MAI, id, { version: 2 });
    expect(copy.copy(AN, id, { version: 2, name: "Bộ mới" })).toEqual({ ok: false, error: "shared_content_invalid" });
    expect(count("logging_rule_set")).toBe(before);
  });

  it("copy bộ của chính mình → not_found (bộ của mình không được share cho mình)", () => {
    expect(copy.copy(MAI, id, { version: 1, name: "Bản sao" })).toEqual({ ok: false, error: "not_found" });
  });
});
