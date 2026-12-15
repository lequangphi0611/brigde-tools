import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import type { ProjectMappingInput } from "../domain/project-mapping.ts";
import { SqliteRuleSetRepository } from "../infrastructure/sqlite-rule-set-repository.ts";
import { ReadRuleSetSnapshot } from "./read-rule-set-snapshot.ts";
import { ActivateRuleSet, CreateRuleSet, DeleteRuleSet } from "./manage-rule-sets.ts";
import { SaveRuleSet } from "./save-rule-set.ts";

const T0 = "2026-12-11T03:00:00.000Z";
const T1 = "2026-12-11T04:30:00.000Z";
const row = (project: string, pattern: string): ProjectMappingInput => ({
  project, kind: "A", defaultLogTicket: null, workTypeTickets: [], signals: { jiraPrefixes: [], repos: [], keywords: [] }, referencePatterns: [pattern],
});

describe("093 ReadRuleSetSnapshot (D-4, AC-11)", () => {
  let read: ReadRuleSetSnapshot;
  let save: SaveRuleSet;
  let clock: ControllableClock;
  let create: CreateRuleSet;
  let activate: ActivateRuleSet;
  let remove: DeleteRuleSet;
  beforeEach(() => {
    const db = openAppStorage({ path: ":memory:" });
    clock = new ControllableClock();
    clock.set(T0);
    const repository = new SqliteRuleSetRepository(db);
    read = new ReadRuleSetSnapshot({ repository });
    const unitOfWork = new SqliteUnitOfWork(db);
    save = new SaveRuleSet({ repository, unitOfWork, clock });
    create = new CreateRuleSet({ repository, unitOfWork, clock });
    activate = new ActivateRuleSet({ repository, unitOfWork });
    remove = new DeleteRuleSet({ repository, unitOfWork, clock });
  });

  it("chưa có bộ → current null, of → not_found", () => {
    expect(read.current(2)).toBeNull();
    expect(read.of(2, 1, 1)).toEqual({ ok: false, error: "not_found" });
  });

  it("current trả phiên bản lớn nhất; of(owner, id, v) trả đúng phiên bản cũ sau khi đã có phiên bản mới (bất biến)", () => {
    const v1 = save.save(2, { baseVersion: null, rows: [row("Core", "CORE-{so}")] });
    clock.set(T1);
    save.save(2, { baseVersion: 1, rows: [row("Core", "CORE-{số}"), row("Ops", "OPS-{số}")] });
    const id = v1.ok ? v1.ruleSet.ruleSetId : -1;
    expect(read.current(2)).toEqual({ ruleSetId: id, version: 2, savedAt: T1, rows: [expect.objectContaining({ project: "Core" }), expect.objectContaining({ project: "Ops" })], instruction: "" });
    expect(read.of(2, id, 1)).toEqual({ ok: true, snapshot: { ruleSetId: id, version: 1, savedAt: T0, rows: [expect.objectContaining({ project: "Core", referencePatterns: ["CORE-{số}"] })], instruction: "" } });
    expect(read.of(2, id, 2)).toMatchObject({ ok: true, snapshot: { version: 2 } });
  });

  it("bộ của người khác hoặc phiên bản không có → not_found", () => {
    const mai = save.save(2, { baseVersion: null, rows: [row("Core", "CORE-{số}")] });
    save.save(3, { baseVersion: null, rows: [] });
    const id = mai.ok ? mai.ruleSet.ruleSetId : -1;
    expect(read.of(3, id, 1)).toEqual({ ok: false, error: "not_found" });
    expect(read.of(2, id, 2)).toEqual({ ok: false, error: "not_found" });
    expect(read.of(2, id + 99, 1)).toEqual({ ok: false, error: "not_found" });
    expect(read.of(99, id, 1)).toEqual({ ok: false, error: "not_found" });
  });

  it("hình dạng bản chụp là hợp đồng: bốn khoá của 093 + instruction (094, chỉ thêm)", () => {
    save.save(2, { baseVersion: null, rows: [] });
    expect(Object.keys(read.current(2) ?? {}).sort()).toEqual(["instruction", "rows", "ruleSetId", "savedAt", "version"]);
  });

  it("094: current = phiên bản hiện hành của bộ đang dùng (đổi bộ đang dùng thì current đổi; bộ đang dùng chưa có phiên bản → null)", () => {
    const a = save.save(2, { baseVersion: null, rows: [row("Core", "CORE-{số}")], instruction: "A" });
    const made = create.create(2, { name: "B" });
    const idB = made.ok ? made.ruleSet.id : -1;
    expect(read.current(2)).toMatchObject({ ruleSetId: a.ok ? a.ruleSet.ruleSetId : -1, instruction: "A" });
    activate.activate(2, idB);
    expect(read.current(2)).toBeNull();
    save.save(2, { ruleSetId: idB, baseVersion: null, rows: [], instruction: "B" });
    expect(read.current(2)).toMatchObject({ ruleSetId: idB, version: 1, instruction: "B" });
  });

  it("094: of(owner, id, v) vẫn trả đúng phiên bản (kèm instruction) sau khi bộ bị xoá và sau khi có phiên bản mới; người khác → not_found", () => {
    save.save(2, { baseVersion: null, rows: [] });
    const made = create.create(2, { name: "B" });
    const idB = made.ok ? made.ruleSet.id : -1;
    save.save(2, { ruleSetId: idB, baseVersion: null, rows: [row("Ops", "OPS-{số}")], instruction: "v1" });
    clock.set(T1);
    save.save(2, { ruleSetId: idB, baseVersion: 1, rows: [], instruction: "v2" });
    expect(remove.delete(2, idB)).toEqual({ ok: true });
    expect(read.of(2, idB, 1)).toEqual({ ok: true, snapshot: { ruleSetId: idB, version: 1, savedAt: T0, rows: [expect.objectContaining({ project: "Ops" })], instruction: "v1" } });
    expect(read.of(2, idB, 2)).toMatchObject({ ok: true, snapshot: { version: 2, savedAt: T1, rows: [], instruction: "v2" } });
    expect(read.of(3, idB, 1)).toEqual({ ok: false, error: "not_found" });
    expect(read.of(2, idB, 3)).toEqual({ ok: false, error: "not_found" });
  });

  it("099 AC-11: latest = phiên bản lớn nhất của bộ, dù không đang dùng; người khác, không có, đã xoá → not_found; chưa có phiên bản → snapshot null", () => {
    const a = save.save(2, { baseVersion: null, rows: [row("Core", "CORE-{số}")] });
    const idA = a.ok ? a.ruleSet.ruleSetId : -1;
    clock.set(T1);
    save.save(2, { baseVersion: 1, rows: [row("Core", "CORE-{số}")], instruction: "v2" });
    const made = create.create(2, { name: "B" });
    const idB = made.ok ? made.ruleSet.id : -1;
    expect(read.latest(2, idB)).toEqual({ ok: true, snapshot: null });
    save.save(2, { ruleSetId: idB, baseVersion: null, rows: [], instruction: "b1" });
    expect(read.latest(2, idA)).toEqual({ ok: true, snapshot: { ruleSetId: idA, version: 2, savedAt: T1, rows: [expect.objectContaining({ project: "Core" })], instruction: "v2" } });
    expect(read.latest(2, idB)).toMatchObject({ ok: true, snapshot: { ruleSetId: idB, version: 1, instruction: "b1" } });
    expect(read.latest(3, idA)).toEqual({ ok: false, error: "not_found" });
    expect(read.latest(2, idB + 99)).toEqual({ ok: false, error: "not_found" });
    expect(remove.delete(2, idB)).toEqual({ ok: true });
    expect(read.latest(2, idB)).toEqual({ ok: false, error: "not_found" });
  });
});
