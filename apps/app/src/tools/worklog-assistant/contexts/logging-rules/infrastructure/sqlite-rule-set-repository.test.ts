import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { StorageError } from "../../../../../shared/infrastructure/sqlite/storage-error.ts";
import { clearAllTables } from "../../../../../shared/testing/clear-storage.ts";
import { parseProjectMappings, type ProjectMappingInput } from "../domain/project-mapping.ts";
import type { RuleSetContent } from "../domain/rule-set.ts";
import { SqliteRuleSetRepository } from "./sqlite-rule-set-repository.ts";

const T0 = "2026-12-11T03:00:00.000Z";
const T1 = "2026-12-11T04:30:00.000Z";

const INPUT: ProjectMappingInput[] = [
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
function contentOf(rows: ProjectMappingInput[]): RuleSetContent {
  const r = parseProjectMappings(rows);
  if (!r.ok) throw new Error("content");
  return { rows: r.rows };
}
const V1 = contentOf(INPUT);
const V2 = contentOf([...INPUT, { ...INPUT[1]!, project: "Ops", referencePatterns: ["OPS-{số}"] }]);

describe("093 SqliteRuleSetRepository (D-5, AC-12)", () => {
  let db: Database;
  let repo: SqliteRuleSetRepository;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteRuleSetRepository(db);
  });

  it("chưa có bộ → null; create trả bộ với id mới, createdAt từ Clock; findByOwner đọc lại", () => {
    expect(repo.findByOwner(7)).toBeNull();
    const set = repo.create(7, T0);
    expect(set).toEqual({ id: expect.any(Number), ownerUserId: 7, createdAt: T0 });
    expect(repo.findByOwner(7)).toEqual(set);
    expect(repo.findByOwner(8)).toBeNull();
  });

  it("index duy nhất theo owner chặn bộ thứ hai", () => {
    repo.create(7, T0);
    expect(() => repo.create(7, T1)).toThrow();
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM logging_rule_set").get()).toEqual({ n: 1 });
  });

  it("ID không dùng lại (AUTOINCREMENT) sau khi hàng bị xoá", () => {
    const a = repo.create(7, T0);
    db.raw.prepare("DELETE FROM logging_rule_set").run();
    expect(repo.create(7, T0).id).toBe(a.id + 1);
  });

  it("appendVersion + currentVersion (lớn nhất) + version (đúng số, cũ vẫn đọc được); nội dung đọc lại bằng hệt", () => {
    const set = repo.create(7, T0);
    expect(repo.currentVersion(set.id)).toBeNull();
    repo.appendVersion(set.id, 1, V1, T0);
    repo.appendVersion(set.id, 2, V2, T1);
    expect(repo.currentVersion(set.id)).toEqual({ ruleSetId: set.id, version: 2, savedAt: T1, content: V2 });
    expect(repo.version(set.id, 1)).toEqual({ ruleSetId: set.id, version: 1, savedAt: T0, content: V1 });
    expect(repo.version(set.id, 3)).toBeNull();
    expect(repo.version(set.id + 1, 1)).toBeNull();
  });

  it("content lưu là JSON { rows } dạng chuẩn", () => {
    const set = repo.create(7, T0);
    repo.appendVersion(set.id, 1, { rows: [] }, T0);
    expect(db.raw.prepare("SELECT content FROM logging_rule_set_version").get()).toEqual({ content: '{"rows":[]}' });
  });

  it("phiên bản trùng (rule_set_id, version) bị chặn; bộ không tồn tại bị chặn", () => {
    const set = repo.create(7, T0);
    repo.appendVersion(set.id, 1, V1, T0);
    expect(() => repo.appendVersion(set.id, 1, V2, T1)).toThrow();
    expect(() => repo.appendVersion(set.id + 5, 1, V1, T0)).toThrow();
    expect(repo.currentVersion(set.id)?.content).toEqual(V1);
  });

  it.each([
    ["JSON hỏng", "{\"rows\": ["],
    ["sai schema: thiếu rows", "{}"],
    ["sai schema: khoá lạ", "{\"rows\":[],\"x\":1}"],
    ["sai schema: kind C", JSON.stringify({ rows: [{ project: "P", kind: "C", defaultLogTicket: null, workTypeTickets: [], signals: { jiraPrefixes: [], repos: [], keywords: [] }, referencePatterns: ["X-{số}"] }] })],
    ["sai schema: ticket không phải chuỗi", JSON.stringify({ rows: [{ project: "abc-1", kind: "A", defaultLogTicket: 1, workTypeTickets: [], signals: { jiraPrefixes: [], repos: [], keywords: [] }, referencePatterns: ["X-{số}"] }] })],
    ["không ở dạng chuẩn: thứ tự khoá khác", JSON.stringify({ rows: [{ kind: "A", project: "abc-1", defaultLogTicket: null, workTypeTickets: [], signals: { jiraPrefixes: [], repos: [], keywords: [] }, referencePatterns: ["X-{số}"] }] })],
    ["không ở dạng chuẩn: có khoảng trắng", '{ "rows": [] }'],
  ])("content hỏng (%s) → StorageError corrupt, không đoán", (_label, raw) => {
    const set = repo.create(7, T0);
    db.raw.prepare("INSERT INTO logging_rule_set_version (rule_set_id, version, content, saved_at) VALUES (?, 1, ?, ?)").run(set.id, raw, T0);
    const read = () => repo.currentVersion(set.id);
    expect(read).toThrow(StorageError);
    try {
      read();
    } catch (e) {
      expect((e as StorageError).reason).toBe("corrupt");
      expect((e as Error).message).not.toContain("abc-1");
    }
    expect(() => repo.version(set.id, 1)).toThrow(StorageError);
  });

  it("đọc chỉ kiểm hình dạng: phiên bản cũ vi phạm giới hạn/luật hiện hành nhưng đúng schema vẫn đọc ra nguyên văn (không 500 khi siết luật)", () => {
    const row = (i: number) => ({
      project: `${"p".repeat(150)}${i}`,
      kind: "B" as const,
      defaultLogTicket: null,
      workTypeTickets: [],
      signals: { jiraPrefixes: ["1AB"], repos: ["có khoảng trắng"], keywords: [] },
      referencePatterns: ["không-chỗ-trống"],
    });
    const stored = { rows: Array.from({ length: 51 }, (_, i) => row(i)) };
    expect(parseProjectMappings(stored.rows).ok, "vi phạm luật hiện hành").toBe(false);
    const set = repo.create(7, T0);
    const raw = JSON.stringify(stored);
    db.raw.prepare("INSERT INTO logging_rule_set_version (rule_set_id, version, content, saved_at) VALUES (?, 1, ?, ?)").run(set.id, raw, T0);
    expect(repo.currentVersion(set.id)).toEqual({ ruleSetId: set.id, version: 1, savedAt: T0, content: stored });
    expect(repo.version(set.id, 1)?.content).toEqual(stored);
  });

  it("clearAllTables (POST /__test__/reset) làm rỗng hai bảng và đặt lại ID (AC-15)", () => {
    const set = repo.create(7, T0);
    repo.appendVersion(set.id, 1, V1, T0);
    repo.create(8, T0);
    clearAllTables(db);
    expect(repo.findByOwner(7)).toBeNull();
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM logging_rule_set_version").get()).toEqual({ n: 0 });
    expect(repo.create(9, T0).id).toBe(1);
  });
});
