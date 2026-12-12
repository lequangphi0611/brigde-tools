import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import type { ProjectMappingInput } from "../domain/project-mapping.ts";
import { SqliteRuleSetRepository } from "../infrastructure/sqlite-rule-set-repository.ts";
import { ReadRuleSetSnapshot } from "./read-rule-set-snapshot.ts";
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
  beforeEach(() => {
    const db = openAppStorage({ path: ":memory:" });
    clock = new ControllableClock();
    clock.set(T0);
    const repository = new SqliteRuleSetRepository(db);
    read = new ReadRuleSetSnapshot({ repository });
    save = new SaveRuleSet({ repository, unitOfWork: new SqliteUnitOfWork(db), clock });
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
    expect(read.current(2)).toEqual({ ruleSetId: id, version: 2, savedAt: T1, rows: [expect.objectContaining({ project: "Core" }), expect.objectContaining({ project: "Ops" })] });
    expect(read.of(2, id, 1)).toEqual({ ok: true, snapshot: { ruleSetId: id, version: 1, savedAt: T0, rows: [expect.objectContaining({ project: "Core", referencePatterns: ["CORE-{số}"] })] } });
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

  it("hình dạng bản chụp là hợp đồng: đúng bốn khoá ruleSetId, version, savedAt, rows", () => {
    save.save(2, { baseVersion: null, rows: [] });
    expect(Object.keys(read.current(2) ?? {}).sort()).toEqual(["rows", "ruleSetId", "savedAt", "version"]);
  });
});
