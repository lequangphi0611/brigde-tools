import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import type { ProjectMappingInput } from "../domain/project-mapping.ts";
import { SqliteRuleSetRepository } from "../infrastructure/sqlite-rule-set-repository.ts";
import { CreateRuleSet, RenameRuleSet } from "./manage-rule-sets.ts";
import { SaveRuleSet } from "./save-rule-set.ts";
import type { ShareOwnerDirectory } from "./share-owner-directory.port.ts";
import { GetRuleSetShare, ShareRuleSet, UnshareRuleSet } from "./share-rule-set.ts";
import { GetSharedRuleSet } from "./shared-rule-sets.ts";

const T0 = "2026-12-11T03:00:00.000Z";
const T1 = "2026-12-11T04:30:00.000Z";
const MAI = 2;
const AN = 3;
const ops: ProjectMappingInput = { project: "Ops", kind: "A", defaultLogTicket: null, workTypeTickets: [], signals: { jiraPrefixes: [], repos: [], keywords: [] }, referencePatterns: ["OPS-{số}"] };
const core: ProjectMappingInput = { ...ops, project: "Core API", referencePatterns: ["CORE-{số}"] };

/** Người share đủ điều kiện: map giả (tài khoản, khoá, quyền tool do adapter thật ở composition root quyết). */
class FakeOwners implements ShareOwnerDirectory {
  readonly eligible = new Map<number, string>([
    [MAI, "mai"],
    [AN, "an"],
  ]);
  eligibleOwners(userIds: readonly number[]): ReadonlyMap<number, string> {
    return new Map(userIds.flatMap((id) => (this.eligible.has(id) ? [[id, this.eligible.get(id)!] as const] : [])));
  }
}

describe("100 GetRuleSetShare, ShareRuleSet, UnshareRuleSet (D-5, AC-9)", () => {
  let db: Database;
  let clock: ControllableClock;
  let repository: SqliteRuleSetRepository;
  let owners: FakeOwners;
  let save: SaveRuleSet;
  let getShare: GetRuleSetShare;
  let share: ShareRuleSet;
  let unshare: UnshareRuleSet;
  let getShared: GetSharedRuleSet;
  let rename: RenameRuleSet;
  let id: number;
  const shareRows = () => (db.raw.prepare("SELECT COUNT(*) AS n FROM logging_rule_set_share").get() as { n: number }).n;

  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    clock = new ControllableClock();
    clock.set(T0);
    repository = new SqliteRuleSetRepository(db);
    owners = new FakeOwners();
    const unitOfWork = new SqliteUnitOfWork(db);
    save = new SaveRuleSet({ repository, unitOfWork, clock });
    getShare = new GetRuleSetShare({ repository, owners, unitOfWork, clock });
    share = new ShareRuleSet({ repository, unitOfWork, clock });
    unshare = new UnshareRuleSet({ repository, unitOfWork });
    getShared = new GetSharedRuleSet({ repository, owners, unitOfWork });
    rename = new RenameRuleSet({ repository, unitOfWork });
    const v1 = save.save(MAI, { baseVersion: null, rows: [ops] });
    id = v1.ok ? v1.ruleSet.ruleSetId : -1;
    save.save(MAI, { ruleSetId: id, baseVersion: 1, rows: [ops, core], instruction: "Họp: log vào ticket họp" });
  });

  it("GetRuleSetShare chưa share: share null, không outdated, preview = phiên bản hiện hành, tên hiện tại, giờ share = bây giờ", () => {
    expect(getShare.of(MAI, id)).toEqual({
      ok: true,
      view: {
        share: null,
        outdated: false,
        preview: { id, name: "Bộ rule 1", ownerName: "mai", version: 2, sharedAt: T0, projectCount: 2, rows: expect.any(Array), instruction: "Họp: log vào ticket họp" },
      },
    });
  });

  it("preview bằng đúng giá trị GetSharedRuleSet trả sau khi share (cùng hàm dựng)", () => {
    const before = getShare.of(MAI, id);
    expect(share.share(MAI, id, { version: 2 })).toMatchObject({ ok: true, changed: true });
    const seen = getShared.of(AN, id);
    expect(seen.ok && before.ok ? seen.sharedRuleSet : null).toEqual(before.ok ? before.view.preview : "x");
    // Sau khi share, xem trước lúc khác vẫn giữ giờ share cũ (share lại sẽ không đổi gì).
    clock.set(T1);
    const after = getShare.of(MAI, id);
    expect(after.ok ? after.view.preview?.sharedAt : null).toBe(T0);
  });

  it("ShareRuleSet: share phiên bản hiện hành; lặp lại → changed false, sharedAt giữ; phiên bản cũ/khác → version_conflict kèm hiện hành", () => {
    expect(share.share(MAI, id, { version: 2 })).toEqual({ ok: true, changed: true, share: { ruleSetId: id, version: 2, name: "Bộ rule 1", sharedAt: T0 } });
    clock.set(T1);
    expect(share.share(MAI, id, { version: 2 })).toEqual({ ok: true, changed: false, share: { ruleSetId: id, version: 2, name: "Bộ rule 1", sharedAt: T0 } });
    expect(share.share(MAI, id, { version: 1 })).toEqual({ ok: false, error: "version_conflict", current: { version: 2, savedAt: T0 } });
    expect(share.share(MAI, id, { version: 3 })).toEqual({ ok: false, error: "version_conflict", current: { version: 2, savedAt: T0 } });
    expect(shareRows()).toBe(1);
  });

  it("bộ chưa có phiên bản: preview null; share → version_conflict current null", () => {
    const side = new CreateRuleSet({ repository, unitOfWork: new SqliteUnitOfWork(db), clock }).create(MAI, { name: "Bộ phụ" });
    const sideId = side.ok ? side.ruleSet.id : -1;
    expect(getShare.of(MAI, sideId)).toEqual({ ok: true, view: { share: null, outdated: false, preview: null } });
    expect(share.share(MAI, sideId, { version: 1 })).toEqual({ ok: false, error: "version_conflict", current: null });
    expect(shareRows()).toBe(0);
  });

  it("outdated khi lưu phiên bản mới hoặc đổi tên; cập nhật bản share ghi đè con trỏ, giờ share mới", () => {
    share.share(MAI, id, { version: 2 });
    clock.set(T1);
    save.save(MAI, { ruleSetId: id, baseVersion: 2, rows: [ops, core], instruction: "Họp: làm tròn 30 phút" });
    let v = getShare.of(MAI, id);
    expect(v.ok && v.view.outdated).toBe(true);
    expect(v.ok ? v.view.preview : null).toMatchObject({ version: 3, name: "Bộ rule 1", sharedAt: T1, instruction: "Họp: làm tròn 30 phút" });
    expect(getShared.of(AN, id)).toMatchObject({ ok: true, sharedRuleSet: { version: 2, instruction: "Họp: log vào ticket họp" } });
    rename.rename(MAI, id, { name: "Sao Mai" });
    expect(share.share(MAI, id, { version: 3 })).toEqual({ ok: true, changed: true, share: { ruleSetId: id, version: 3, name: "Sao Mai", sharedAt: T1 } });
    v = getShare.of(MAI, id);
    expect(v.ok && v.view.outdated).toBe(false);
    // Chỉ đổi tên (cùng phiên bản) → outdated; share lại cùng phiên bản thì ghi tên mới.
    rename.rename(MAI, id, { name: "Sao Mai 2" });
    v = getShare.of(MAI, id);
    expect(v.ok && v.view.outdated).toBe(true);
    expect(share.share(MAI, id, { version: 3 })).toMatchObject({ ok: true, changed: true, share: { name: "Sao Mai 2" } });
  });

  it("UnshareRuleSet: xoá bản share, idempotent; bộ của người khác / không có / đã xoá → not_found ở cả ba use case", () => {
    share.share(MAI, id, { version: 2 });
    expect(unshare.unshare(MAI, id)).toEqual({ ok: true });
    expect(unshare.unshare(MAI, id)).toEqual({ ok: true });
    expect(shareRows()).toBe(0);
    share.share(MAI, id, { version: 2 });
    expect(getShare.of(AN, id)).toEqual({ ok: false, error: "not_found" });
    expect(share.share(AN, id, { version: 2 })).toEqual({ ok: false, error: "not_found" });
    expect(unshare.unshare(AN, id)).toEqual({ ok: false, error: "not_found" });
    expect(getShare.of(MAI, 999)).toEqual({ ok: false, error: "not_found" });
    expect(shareRows()).toBe(1);
    repository.markDeleted(id, T1);
    expect(getShare.of(MAI, id)).toEqual({ ok: false, error: "not_found" });
    expect(share.share(MAI, id, { version: 2 })).toEqual({ ok: false, error: "not_found" });
    expect(unshare.unshare(MAI, id)).toEqual({ ok: false, error: "not_found" });
  });

  it("chủ không đủ điều kiện (không thể khi đã qua cổng quyền) → GetRuleSetShare ném, không dựng bản xem trước thiếu tên chủ", () => {
    owners.eligible.delete(MAI);
    expect(() => getShare.of(MAI, id)).toThrow();
  });
});
