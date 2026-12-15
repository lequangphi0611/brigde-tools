import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import type { EditExampleContent } from "../domain/edit-example.ts";
import type { VnDate } from "../domain/vn-date.ts";
import type { DraftRuleSet } from "../domain/worklog-draft.ts";
import { SqliteEditExampleRepository } from "../infrastructure/sqlite-edit-example-repository.ts";
import { DeleteEditExample, ListEditExamples, vnDateTimeTextOf } from "./edit-examples.ts";

const MAI = 7;
const LAN = 8;
const RULES: DraftRuleSet = {
  ruleSetId: 3,
  version: 3,
  instruction: "",
  rows: [{ project: "Sao Mai", kind: "A", defaultLogTicket: "SM-1", workTypeTickets: [{ workType: "Họp", ticket: "SM-2" }], signals: { jiraPrefixes: [], repos: [], keywords: [] }, referencePatterns: ["SM-{số}"] }],
};
const content = (i: number, over: Partial<EditExampleContent> = {}): EditExampleContent => ({
  ruleSetId: 3,
  ruleVersion: 1,
  userText: `câu ${i}`,
  aiEntry: { logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "Họp sprint" },
  logged: { date: "2026-12-10" as VnDate, logTicket: "SM-2", workRef: null, durationMinutes: 60, description: "Họp sprint" },
  createdAt: `2026-12-1${i}T02:30:00.000Z`,
  ...over,
});

describe("099 ListEditExamples / DeleteEditExample (D-7, AC-11)", () => {
  let db: Database;
  let repo: SqliteEditExampleRepository;
  let list: ListEditExamples;
  let del: DeleteEditExample;
  let versions: Map<string, DraftRuleSet>;
  let reads: string[];
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteEditExampleRepository(db);
    const unitOfWork = new SqliteUnitOfWork(db);
    versions = new Map([
      ["7:3:1", { ...RULES, version: 1 }],
      ["7:3:2", { ...RULES, version: 2, rows: [{ ...RULES.rows[0]!, defaultLogTicket: "SM-9" }] }],
      ["7:3:3", RULES],
    ]);
    reads = [];
    const ruleVersions = {
      of: (u: number, id: number, v: number) => {
        reads.push(`of ${u}:${id}:${v}`);
        return versions.get(`${u}:${id}:${v}`) ?? null;
      },
      latest: (u: number, id: number) =>
        u === MAI && id === 3 ? { found: true as const, ruleSet: versions.get(`7:3:${Math.max(...[...versions.keys()].map((k) => Number(k.split(":")[2])))}`) ?? null } : { found: false as const },
    };
    list = new ListEditExamples({ examples: repo, ruleVersions, unitOfWork });
    del = new DeleteEditExample({ examples: repo, unitOfWork });
  });

  it("vnDateTimeTextOf: HH:mm DD/MM/YYYY giờ VN", () => {
    expect(vnDateTimeTextOf("2026-12-10T17:05:00.000Z")).toBe("00:05 11/12/2026");
  });

  it("mới → cũ; DTO đủ trường, không aiOrigin/model/loggedEntryId; usable so với phiên bản mới nhất; mỗi phiên bản đọc một lần", () => {
    const a = repo.add(MAI, content(1), 99);
    const b = repo.add(MAI, content(2, { ruleVersion: 2, aiEntry: { logTicket: "SM-1", workRef: null, durationMinutes: 90, description: "a" }, logged: { date: "2026-12-11" as VnDate, logTicket: "SM-1", workRef: "SM-5", durationMinutes: 60, description: "b" } }), null);
    const c = repo.add(MAI, content(3, { ruleVersion: 3 }), null);
    repo.add(MAI, content(4, { ruleVersion: 1 }), null);
    repo.add(MAI, content(5, { ruleSetId: 4 }), null);
    repo.add(LAN, content(6), null);
    const r = list.forRuleSet(MAI, 3);
    if (!r.ok) throw new Error("not_found");
    expect(r.view.max).toBe(50);
    expect(r.view.perPrompt).toBe(10);
    expect(r.view.examples.map((e) => [e.id, e.usable])).toEqual([
      [4, true],
      [c, true],
      [b, false],
      [a, true],
    ]);
    expect(r.view.examples[3]).toEqual({
      id: a,
      createdAt: "2026-12-11T02:30:00.000Z",
      createdTime: "09:30 11/12/2026",
      date: "2026-12-10",
      message: "câu 1",
      aiDraft: { logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "Họp sprint" },
      logged: { logTicket: "SM-2", workRef: null, durationMinutes: 60, description: "Họp sprint" },
      changed: ["logTicket"],
      usable: true,
    });
    expect(r.view.examples[2]!.changed).toEqual(["workRef", "durationMinutes", "description"]);
    expect(reads.sort()).toEqual(["of 7:3:1", "of 7:3:2"]);
    expect(JSON.stringify(r)).not.toMatch(/aiOrigin|loggedEntryId|logged_entry_id|model|ownerUserId/);
  });

  it("bộ của người khác / không có → not_found; bộ chưa có phiên bản → mọi ví dụ usable false", () => {
    const a = repo.add(MAI, content(1), null);
    expect(list.forRuleSet(LAN, 3)).toEqual({ ok: false, error: "not_found" });
    expect(list.forRuleSet(MAI, 9)).toEqual({ ok: false, error: "not_found" });
    versions.clear();
    const r = list.forRuleSet(MAI, 3);
    expect(r.ok && r.view.examples.map((e) => [e.id, e.usable])).toEqual([[a, false]]);
  });

  it("một ví dụ hỏng (JSON) không che các ví dụ còn lại: danh sách bỏ bản hỏng, các bản khác vẫn xem và xoá được", () => {
    const a = repo.add(MAI, content(1, { ruleVersion: 3 }), null);
    const b = repo.add(MAI, content(2, { ruleVersion: 3 }), null);
    const c = repo.add(MAI, content(3, { ruleVersion: 3 }), null);
    db.raw.prepare("UPDATE worklog_edit_example SET ai_entry = 'không phải json' WHERE id = ?").run(b);
    const r = list.forRuleSet(MAI, 3);
    expect(r.ok && r.view.examples.map((e) => e.id)).toEqual([c, a]);
    expect(del.delete(MAI, a)).toEqual({ ok: true });
    const after = list.forRuleSet(MAI, 3);
    expect(after.ok && after.view.examples.map((e) => e.id)).toEqual([c]);
  });

  it("đọc phiên bản của ví dụ ném lỗi → ví dụ đó usable false, danh sách vẫn trả", () => {
    const a = repo.add(MAI, content(1, { ruleVersion: 1 }), null);
    const c = repo.add(MAI, content(2, { ruleVersion: 3 }), null);
    const original = versions.get.bind(versions);
    versions.get = (k: string) => {
      if (k === "7:3:1") throw new Error("corrupt");
      return original(k);
    };
    const r = list.forRuleSet(MAI, 3);
    expect(r.ok && r.view.examples.map((e) => [e.id, e.usable])).toEqual([
      [c, true],
      [a, false],
    ]);
  });

  it("xoá chỉ của chính người gọi; không có hoặc của người khác → not_found", () => {
    const a = repo.add(MAI, content(1), null);
    expect(del.delete(LAN, a)).toEqual({ ok: false, error: "not_found" });
    expect(repo.countOf(MAI)).toBe(1);
    expect(del.delete(MAI, a)).toEqual({ ok: true });
    expect(del.delete(MAI, a)).toEqual({ ok: false, error: "not_found" });
  });
});
