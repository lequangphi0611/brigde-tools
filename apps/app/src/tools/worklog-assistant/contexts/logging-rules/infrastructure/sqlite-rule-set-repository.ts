import { z } from "zod";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { StorageError } from "../../../../../shared/infrastructure/sqlite/storage-error.ts";
import type { RuleSetRepository } from "../application/rule-set-repository.port.ts";
import { ruleSetContentJson, type RuleSet, type RuleSetContent, type RuleSetVersion } from "../domain/rule-set.ts";

/** Schema strict của cột `content` (093 D-5). 094 thêm khoá `instruction` thì mở rộng ở đây (phiên bản cũ đọc ra ""). */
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
          referencePatterns: strings,
        })
        .strict(),
    ),
  })
  .strict();

type SetRow = { id: number; owner_user_id: number; created_at: string };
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
  // Giá trị đã qua kiểm khi lưu (bất biến): mang brand `LogTicket` / `ReferencePattern` mà không kiểm lại.
  const content = shaped.data as unknown as RuleSetContent;
  if (ruleSetContentJson(content) !== raw) throw new StorageError("corrupt", "logging_rule_set_version.content không ở dạng chuẩn");
  return content;
}

const versionOf = (row: VersionRow): RuleSetVersion => ({ ruleSetId: row.rule_set_id, version: row.version, savedAt: row.saved_at, content: contentOf(row.content) });

/** Bảng `logging_rule_set`, `logging_rule_set_version` (migration 0023, 093 D-5). */
export class SqliteRuleSetRepository implements RuleSetRepository {
  constructor(private readonly db: Database) {}

  findByOwner(ownerUserId: number): RuleSet | null {
    const row = this.db.raw.prepare("SELECT id, owner_user_id, created_at FROM logging_rule_set WHERE owner_user_id = ?").get(ownerUserId) as SetRow | undefined;
    return row === undefined ? null : { id: row.id, ownerUserId: row.owner_user_id, createdAt: row.created_at };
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

  create(ownerUserId: number, at: string): RuleSet {
    const result = this.db.raw.prepare("INSERT INTO logging_rule_set (owner_user_id, created_at) VALUES (?, ?)").run(ownerUserId, at);
    return { id: Number(result.lastInsertRowid), ownerUserId, createdAt: at };
  }

  appendVersion(ruleSetId: number, version: number, content: RuleSetContent, at: string): void {
    this.db.raw.prepare("INSERT INTO logging_rule_set_version (rule_set_id, version, content, saved_at) VALUES (?, ?, ?, ?)").run(ruleSetId, version, ruleSetContentJson(content), at);
  }
}
