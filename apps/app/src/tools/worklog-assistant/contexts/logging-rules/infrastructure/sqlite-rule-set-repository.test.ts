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
  },
  { project: "Core API", kind: "A", defaultLogTicket: null, workTypeTickets: [], signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] } },
];
function contentOf(rows: ProjectMappingInput[]): RuleSetContent {
  const r = parseProjectMappings(rows);
  if (!r.ok) throw new Error("content");
  return { rows: r.rows, instruction: "" };
}
const V1 = contentOf(INPUT);
const V2 = contentOf([...INPUT, { ...INPUT[1]!, project: "Ops" }]);

describe("093/094 SqliteRuleSetRepository (093 D-5 AC-12, 094 D-5 AC-10)", () => {
  let db: Database;
  let repo: SqliteRuleSetRepository;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteRuleSetRepository(db);
  });

  it("chưa có bộ → [] / null; create trả bộ với id mới, tên, active, createdAt từ Clock, chưa xoá; đọc lại theo id, bộ đang dùng, danh sách", () => {
    expect(repo.listLiveByOwner(7)).toEqual([]);
    expect(repo.findActive(7)).toBeNull();
    expect(repo.findById(1)).toBeNull();
    const set = repo.create(7, "Bộ rule 1", true, T0);
    expect(set).toEqual({ id: expect.any(Number), ownerUserId: 7, name: "Bộ rule 1", active: true, createdAt: T0, deletedAt: null });
    expect(repo.findById(set.id)).toEqual(set);
    expect(repo.findActive(7)).toEqual(set);
    expect(repo.listLiveByOwner(7)).toEqual([set]);
    expect(repo.findActive(8)).toBeNull();
    expect(repo.listLiveByOwner(8)).toEqual([]);
  });

  it("một người có nhiều bộ (index một-bộ-mỗi-người đã bỏ), danh sách theo createdAt rồi id; index bộ-đang-dùng chặn bộ active thứ hai", () => {
    const a = repo.create(7, "A", true, T1);
    const b = repo.create(7, "B", false, T0);
    const c = repo.create(7, "C", false, T1);
    repo.create(8, "X", true, T0);
    expect(repo.listLiveByOwner(7).map((s) => s.id)).toEqual([b.id, a.id, c.id]);
    expect(() => repo.create(7, "D", true, T1)).toThrow();
    expect(() => db.raw.prepare("UPDATE logging_rule_set SET active = 1 WHERE id = ?").run(b.id)).toThrow();
    expect(repo.listLiveByOwner(7)).toHaveLength(3);
  });

  it("rename, setActive (đúng một bộ active), markDeleted (bỏ active, khỏi danh sách còn sống nhưng findById vẫn đọc được); phiên bản không bị đụng", () => {
    const a = repo.create(7, "A", true, T0);
    const b = repo.create(7, "B", false, T0);
    repo.appendVersion(a.id, 1, V1, T0);
    repo.appendVersion(b.id, 1, V2, T0);
    repo.rename(b.id, "Bê");
    expect(repo.findById(b.id)?.name).toBe("Bê");
    repo.setActive(7, b.id);
    expect(repo.listLiveByOwner(7).map((s) => [s.id, s.active])).toEqual([[a.id, false], [b.id, true]]);
    repo.setActive(7, b.id);
    expect(repo.findActive(7)?.id).toBe(b.id);
    repo.markDeleted(a.id, T1);
    expect(repo.listLiveByOwner(7).map((s) => s.id)).toEqual([b.id]);
    expect(repo.findById(a.id)).toEqual({ ...a, active: false, deletedAt: T1 });
    expect(repo.version(a.id, 1)).toEqual({ ruleSetId: a.id, version: 1, savedAt: T0, content: V1 });
    expect(repo.currentVersion(a.id)?.version).toBe(1);
    repo.markDeleted(b.id, T1);
    expect([repo.findActive(7), repo.listLiveByOwner(7)]).toEqual([null, []]);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM logging_rule_set_version").get()).toEqual({ n: 2 });
  });

  it("CHECK: bộ đã xoá không thể active; active chỉ 0/1", () => {
    const a = repo.create(7, "A", false, T0);
    repo.markDeleted(a.id, T1);
    expect(() => db.raw.prepare("UPDATE logging_rule_set SET active = 1 WHERE id = ?").run(a.id)).toThrow();
    expect(() => db.raw.prepare("UPDATE logging_rule_set SET active = 2, deleted_at = NULL WHERE id = ?").run(a.id)).toThrow();
  });

  it("currentStamp: số và giờ lưu của phiên bản lớn nhất, không đọc nội dung (kể cả nội dung hỏng); chưa có → null", () => {
    const set = repo.create(7, "A", true, T0);
    expect(repo.currentStamp(set.id)).toBeNull();
    repo.appendVersion(set.id, 1, V1, T0);
    db.raw.prepare("INSERT INTO logging_rule_set_version (rule_set_id, version, content, saved_at) VALUES (?, 2, 'x', ?)").run(set.id, T1);
    expect(repo.currentStamp(set.id)).toEqual({ version: 2, savedAt: T1 });
  });

  it("ID không dùng lại (AUTOINCREMENT) sau khi hàng bị xoá hay xoá mềm", () => {
    const a = repo.create(7, "A", true, T0);
    repo.markDeleted(a.id, T1);
    const b = repo.create(7, "A", true, T0);
    expect(b.id).toBe(a.id + 1);
    db.raw.prepare("DELETE FROM logging_rule_set").run();
    expect(repo.create(7, "A", true, T0).id).toBe(b.id + 1);
  });

  it("appendVersion + currentVersion (lớn nhất) + version (đúng số, cũ vẫn đọc được); nội dung đọc lại bằng hệt", () => {
    const set = repo.create(7, "Bộ rule 1", true, T0);
    expect(repo.currentVersion(set.id)).toBeNull();
    repo.appendVersion(set.id, 1, V1, T0);
    repo.appendVersion(set.id, 2, V2, T1);
    expect(repo.currentVersion(set.id)).toEqual({ ruleSetId: set.id, version: 2, savedAt: T1, content: V2 });
    expect(repo.version(set.id, 1)).toEqual({ ruleSetId: set.id, version: 1, savedAt: T0, content: V1 });
    expect(repo.version(set.id, 3)).toBeNull();
    expect(repo.version(set.id + 1, 1)).toBeNull();
  });

  it("content lưu là JSON { rows } dạng chuẩn; instruction khác rỗng thêm khoá instruction, đọc lại bằng hệt", () => {
    const set = repo.create(7, "Bộ rule 1", true, T0);
    repo.appendVersion(set.id, 1, { rows: [], instruction: "" }, T0);
    repo.appendVersion(set.id, 2, { ...V1, instruction: "Comment: [{ticket}]\n\n\tHọp" }, T1);
    const stored = db.raw.prepare("SELECT content FROM logging_rule_set_version ORDER BY version").all().map((r) => (r as { content: string }).content);
    expect(stored[0]).toBe('{"rows":[]}');
    expect(stored[1]?.endsWith(',"instruction":"Comment: [{ticket}]\\n\\n\\tHọp"}')).toBe(true);
    expect(repo.version(set.id, 1)?.content).toEqual({ rows: [], instruction: "" });
    expect(repo.currentVersion(set.id)?.content).toEqual({ ...V1, instruction: "Comment: [{ticket}]\n\n\tHọp" });
  });

  it("phiên bản 093 (chuỗi {\"rows\":[...]}, không khoá instruction) đọc ra instruction \"\"; instruction không kiểm lại luật (chỉ hình dạng)", () => {
    const set = repo.create(7, "Bộ rule 1", true, T0);
    const raw093 = '{"rows":[{"project":"Core API","kind":"A","defaultLogTicket":null,"workTypeTickets":[],"signals":{"jiraPrefixes":["CORE"],"repos":[],"keywords":[]},"referencePatterns":["CORE-{số}"]}]}';
    db.raw.prepare("INSERT INTO logging_rule_set_version (rule_set_id, version, content, saved_at) VALUES (?, 1, ?, ?)").run(set.id, raw093, T0);
    expect(repo.version(set.id, 1)?.content.instruction).toBe("");
    // 192 AC-29: phiên bản cũ còn mẫu tham chiếu vẫn đọc được, mẫu bị bỏ.
    expect(repo.version(set.id, 1)?.content.rows).toEqual([V1.rows[1]]);
    const longCtl = JSON.stringify({ rows: [], instruction: `${"x".repeat(5000)}\u0001` });
    db.raw.prepare("INSERT INTO logging_rule_set_version (rule_set_id, version, content, saved_at) VALUES (?, 2, ?, ?)").run(set.id, longCtl, T0);
    expect(repo.version(set.id, 2)?.content.instruction).toHaveLength(5001);
  });

  it("phiên bản trùng (rule_set_id, version) bị chặn; bộ không tồn tại bị chặn", () => {
    const set = repo.create(7, "Bộ rule 1", true, T0);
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
    ["sai schema: instruction không phải chuỗi", '{"rows":[],"instruction":5}'],
    ["sai schema: instruction null", '{"rows":[],"instruction":null}'],
    ["không ở dạng chuẩn: instruction rỗng vẫn ghi khoá", '{"rows":[],"instruction":""}'],
    ["không ở dạng chuẩn: instruction đứng trước rows", '{"instruction":"abc-1","rows":[]}'],
  ])("content hỏng (%s) → StorageError corrupt, không đoán", (_label, raw) => {
    const set = repo.create(7, "Bộ rule 1", true, T0);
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
    const read = { rows: stored.rows.map(({ referencePatterns: _dropped, ...r }) => r), instruction: "" };
    expect(parseProjectMappings(stored.rows).ok, "vi phạm luật hiện hành").toBe(false);
    const set = repo.create(7, "Bộ rule 1", true, T0);
    const raw = JSON.stringify(stored);
    db.raw.prepare("INSERT INTO logging_rule_set_version (rule_set_id, version, content, saved_at) VALUES (?, 1, ?, ?)").run(set.id, raw, T0);
    expect(repo.currentVersion(set.id)).toEqual({ ruleSetId: set.id, version: 1, savedAt: T0, content: read });
    expect(repo.version(set.id, 1)?.content).toEqual(read);
  });

  it("clearAllTables (POST /__test__/reset) làm rỗng hai bảng (cả bộ đã xoá) và đặt lại ID (093 AC-15, 094 AC-10)", () => {
    const set = repo.create(7, "Bộ rule 1", true, T0);
    repo.appendVersion(set.id, 1, V1, T0);
    repo.create(7, "Bộ khác", false, T0);
    repo.markDeleted(repo.create(8, "Bộ rule 1", true, T0).id, T1);
    clearAllTables(db);
    expect(repo.listLiveByOwner(7)).toEqual([]);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM logging_rule_set").get()).toEqual({ n: 0 });
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM logging_rule_set_version").get()).toEqual({ n: 0 });
    expect(repo.create(9, "Bộ rule 1", true, T0).id).toBe(1);
  });
});

describe("100 SqliteRuleSetRepository: bản share (D-7, AC-10)", () => {
  let db: Database;
  let repo: SqliteRuleSetRepository;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteRuleSetRepository(db);
  });

  it("chưa share → null; upsertShare ghi rồi thay (một bản mỗi bộ); deleteShare xoá, không có thì không lỗi", () => {
    const set = repo.create(7, "Bộ rule 1", true, T0);
    repo.appendVersion(set.id, 1, V1, T0);
    repo.appendVersion(set.id, 2, V2, T1);
    expect(repo.findShare(set.id)).toBeNull();
    repo.upsertShare({ ruleSetId: set.id, version: 1, name: "Bộ rule 1", sharedAt: T0 });
    expect(repo.findShare(set.id)).toEqual({ ruleSetId: set.id, version: 1, name: "Bộ rule 1", sharedAt: T0 });
    repo.upsertShare({ ruleSetId: set.id, version: 2, name: "Sao Mai", sharedAt: T1 });
    expect(repo.findShare(set.id)).toEqual({ ruleSetId: set.id, version: 2, name: "Sao Mai", sharedAt: T1 });
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM logging_rule_set_share").get()).toEqual({ n: 1 });
    repo.deleteShare(set.id);
    expect(repo.findShare(set.id)).toBeNull();
    expect(() => repo.deleteShare(set.id)).not.toThrow();
    expect(() => repo.deleteShare(999)).not.toThrow();
  });

  it("upsertShare tới phiên bản không có → ném (khoá ngoại ghép)", () => {
    const set = repo.create(7, "Bộ rule 1", true, T0);
    expect(() => repo.upsertShare({ ruleSetId: set.id, version: 1, name: "x", sharedAt: T0 })).toThrow();
  });

  it("listShares: kèm chủ, bỏ bộ đã xoá, theo sharedAt rồi ruleSetId giảm dần", () => {
    const a = repo.create(7, "A", true, T0);
    const b = repo.create(8, "B", true, T0);
    const c = repo.create(8, "C", false, T0);
    for (const s of [a, b, c]) repo.appendVersion(s.id, 1, V1, T0);
    repo.upsertShare({ ruleSetId: a.id, version: 1, name: "A", sharedAt: T0 });
    repo.upsertShare({ ruleSetId: b.id, version: 1, name: "B", sharedAt: T1 });
    repo.upsertShare({ ruleSetId: c.id, version: 1, name: "C", sharedAt: T0 });
    expect(repo.listShares()).toEqual([
      { ruleSetId: b.id, version: 1, name: "B", sharedAt: T1, ownerUserId: 8 },
      { ruleSetId: c.id, version: 1, name: "C", sharedAt: T0, ownerUserId: 8 },
      { ruleSetId: a.id, version: 1, name: "A", sharedAt: T0, ownerUserId: 7 },
    ]);
    repo.markDeleted(c.id, T1);
    expect(repo.listShares().map((s) => s.ruleSetId)).toEqual([b.id, a.id]);
  });

  it("clearAllTables (/__test__/reset) làm rỗng bảng share dù có khoá ngoại", () => {
    const set = repo.create(7, "A", true, T0);
    repo.appendVersion(set.id, 1, V1, T0);
    repo.upsertShare({ ruleSetId: set.id, version: 1, name: "A", sharedAt: T0 });
    clearAllTables(db);
    for (const t of ["logging_rule_set_share", "logging_rule_set_version", "logging_rule_set"]) {
      expect(db.raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get()).toEqual({ n: 0 });
    }
    const again = repo.create(7, "A", true, T0);
    repo.appendVersion(again.id, 1, V1, T0);
    repo.upsertShare({ ruleSetId: again.id, version: 1, name: "A", sharedAt: T0 });
    expect(repo.listShares()).toHaveLength(1);
  });
});
