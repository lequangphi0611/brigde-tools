import { z } from "zod";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { StorageError } from "../../../../../shared/infrastructure/sqlite/storage-error.ts";
import type { OwnedRuleSetShare, RuleSetRepository } from "../application/rule-set-repository.port.ts";
import type { RuleSetShare } from "../domain/rule-set-share.ts";
import { ruleSetContentJson, type RuleSet, type RuleSetContent, type RuleSetVersion, type RuleSetVersionStamp } from "../domain/rule-set.ts";

/** Schema strict của cột `content` (093 D-5). 094: khoá `instruction` tuỳ chọn (vắng = "", mọi phiên bản 093). */
const strings = z.array(z.string());
const contentSchema = z
  .object({
    rows: z.array(
      z
        .object({
          project: z.string(),
          kind: z.enum(["A", "B"]),
          defaultLogTicket: z.string().nullable(),
          workTypeTickets: z.array(z.object({ workType: z.string(), ticket: z.string() }).strict()),
          signals: z.object({ jiraPrefixes: strings, repos: strings, keywords: strings }).strict(),
          // 192 AC-29: phiên bản cũ còn mẫu tham chiếu; đọc để kiểm dạng chuẩn rồi bỏ.
          referencePatterns: strings,
        })
        .strict(),
    ),
    instruction: z.string().optional(),
  })
  .strict();

type SetRow = { id: number; owner_user_id: number; name: string; active: number; created_at: string; deleted_at: string | null };
type VersionRow = { rule_set_id: number; version: number; content: string; saved_at: string };

/**
 * Nội dung đã lưu → `RuleSetContent`. Chỉ kiểm hình dạng: đúng schema strict và đúng chuỗi JSON chuẩn mà `appendVersion` ghi
 * (`ruleSetContentJson`); không thì `StorageError("corrupt")` (không đoán, message không chứa dữ liệu).
 * KHÔNG chạy lại kiểm nghiệp vụ hiện hành (`parseProjectMappings`: giới hạn số mục/độ dài, B bắt buộc ticket, cú pháp mẫu…): phiên bản là bất
 * biến, đã qua kiểm của lúc lưu; siết luật về sau không được làm phiên bản cũ đọc ra lỗi (ADR-0045, ghi nhận 093).
 */
function contentOf(raw: string): RuleSetContent {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new StorageError("corrupt", "logging_rule_set_version.content không phải JSON");
  }
  const shaped = contentSchema.safeParse(json);
  if (!shaped.success) throw new StorageError("corrupt", "logging_rule_set_version.content sai schema");
  // Giá trị đã qua kiểm khi lưu (bất biến): mang brand `LogTicket` mà không kiểm lại; instruction không kiểm lại luật
  // (độ dài, ký tự) mà chỉ hình dạng. `"instruction":""` không phải dạng chuẩn → corrupt ở bước dưới.
  const rows = shaped.data.rows.map(({ referencePatterns: _dropped, ...row }) => row);
  const content = { rows, instruction: shaped.data.instruction ?? "" } as unknown as RuleSetContent;
  const storedPatterns = shaped.data.rows.map((r) => r.referencePatterns);
  if (ruleSetContentJson(content, storedPatterns) !== raw) throw new StorageError("corrupt", "logging_rule_set_version.content không ở dạng chuẩn");
  return content;
}

const versionOf = (row: VersionRow): RuleSetVersion => ({ ruleSetId: row.rule_set_id, version: row.version, savedAt: row.saved_at, content: contentOf(row.content) });

const SET_COLUMNS = "id, owner_user_id, name, active, created_at, deleted_at";
const setOf = (row: SetRow): RuleSet => ({ id: row.id, ownerUserId: row.owner_user_id, name: row.name, active: row.active === 1, createdAt: row.created_at, deletedAt: row.deleted_at });

type ShareRow = { rule_set_id: number; version: number; name: string; shared_at: string };
const shareOf = (row: ShareRow): RuleSetShare => ({ ruleSetId: row.rule_set_id, version: row.version, name: row.name, sharedAt: row.shared_at });

/** Bảng `logging_rule_set`, `logging_rule_set_version` (migration 0023, 0024; 093 D-5, 094 D-5), `logging_rule_set_share` (0029, 100 D-7). */
export class SqliteRuleSetRepository implements RuleSetRepository {
  constructor(private readonly db: Database) {}

  listLiveByOwner(ownerUserId: number): RuleSet[] {
    const rows = this.db.raw
      .prepare(`SELECT ${SET_COLUMNS} FROM logging_rule_set WHERE owner_user_id = ? AND deleted_at IS NULL ORDER BY created_at, id`)
      .all(ownerUserId) as SetRow[];
    return rows.map(setOf);
  }

  findById(ruleSetId: number): RuleSet | null {
    const row = this.db.raw.prepare(`SELECT ${SET_COLUMNS} FROM logging_rule_set WHERE id = ?`).get(ruleSetId) as SetRow | undefined;
    return row === undefined ? null : setOf(row);
  }

  findActive(ownerUserId: number): RuleSet | null {
    const row = this.db.raw.prepare(`SELECT ${SET_COLUMNS} FROM logging_rule_set WHERE owner_user_id = ? AND active = 1`).get(ownerUserId) as SetRow | undefined;
    return row === undefined ? null : setOf(row);
  }

  currentStamp(ruleSetId: number): RuleSetVersionStamp | null {
    const row = this.db.raw
      .prepare("SELECT version, saved_at FROM logging_rule_set_version WHERE rule_set_id = ? ORDER BY version DESC LIMIT 1")
      .get(ruleSetId) as { version: number; saved_at: string } | undefined;
    return row === undefined ? null : { version: row.version, savedAt: row.saved_at };
  }

  currentVersion(ruleSetId: number): RuleSetVersion | null {
    const row = this.db.raw
      .prepare("SELECT rule_set_id, version, content, saved_at FROM logging_rule_set_version WHERE rule_set_id = ? ORDER BY version DESC LIMIT 1")
      .get(ruleSetId) as VersionRow | undefined;
    return row === undefined ? null : versionOf(row);
  }

  version(ruleSetId: number, version: number): RuleSetVersion | null {
    const row = this.db.raw
      .prepare("SELECT rule_set_id, version, content, saved_at FROM logging_rule_set_version WHERE rule_set_id = ? AND version = ?")
      .get(ruleSetId, version) as VersionRow | undefined;
    return row === undefined ? null : versionOf(row);
  }

  create(ownerUserId: number, name: string, active: boolean, at: string): RuleSet {
    const result = this.db.raw
      .prepare("INSERT INTO logging_rule_set (owner_user_id, name, active, created_at) VALUES (?, ?, ?, ?)")
      .run(ownerUserId, name, active ? 1 : 0, at);
    return { id: Number(result.lastInsertRowid), ownerUserId, name, active, createdAt: at, deletedAt: null };
  }

  rename(ruleSetId: number, name: string): void {
    this.db.raw.prepare("UPDATE logging_rule_set SET name = ? WHERE id = ?").run(name, ruleSetId);
  }

  setActive(ownerUserId: number, ruleSetId: number): void {
    this.db.raw.prepare("UPDATE logging_rule_set SET active = 0 WHERE owner_user_id = ? AND active = 1 AND id <> ?").run(ownerUserId, ruleSetId);
    this.db.raw.prepare("UPDATE logging_rule_set SET active = 1 WHERE id = ? AND owner_user_id = ? AND deleted_at IS NULL").run(ruleSetId, ownerUserId);
  }

  markDeleted(ruleSetId: number, at: string): void {
    this.db.raw.prepare("UPDATE logging_rule_set SET deleted_at = ?, active = 0 WHERE id = ?").run(at, ruleSetId);
  }

  appendVersion(ruleSetId: number, version: number, content: RuleSetContent, at: string): void {
    this.db.raw.prepare("INSERT INTO logging_rule_set_version (rule_set_id, version, content, saved_at) VALUES (?, ?, ?, ?)").run(ruleSetId, version, ruleSetContentJson(content), at);
  }

  findShare(ruleSetId: number): RuleSetShare | null {
    const row = this.db.raw.prepare("SELECT rule_set_id, version, name, shared_at FROM logging_rule_set_share WHERE rule_set_id = ?").get(ruleSetId) as ShareRow | undefined;
    return row === undefined ? null : shareOf(row);
  }

  upsertShare(share: RuleSetShare): void {
    this.db.raw
      .prepare(
        "INSERT INTO logging_rule_set_share (rule_set_id, version, name, shared_at) VALUES (?, ?, ?, ?) ON CONFLICT (rule_set_id) DO UPDATE SET version = excluded.version, name = excluded.name, shared_at = excluded.shared_at",
      )
      .run(share.ruleSetId, share.version, share.name, share.sharedAt);
  }

  deleteShare(ruleSetId: number): void {
    this.db.raw.prepare("DELETE FROM logging_rule_set_share WHERE rule_set_id = ?").run(ruleSetId);
  }

  listShares(): OwnedRuleSetShare[] {
    const rows = this.db.raw
      .prepare(
        "SELECT s.rule_set_id, s.version, s.name, s.shared_at, r.owner_user_id FROM logging_rule_set_share s JOIN logging_rule_set r ON r.id = s.rule_set_id WHERE r.deleted_at IS NULL ORDER BY s.shared_at DESC, s.rule_set_id DESC",
      )
      .all() as Array<ShareRow & { owner_user_id: number }>;
    return rows.map((row) => ({ ...shareOf(row), ownerUserId: row.owner_user_id }));
  }
}
