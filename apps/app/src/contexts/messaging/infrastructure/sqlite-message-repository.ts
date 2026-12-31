import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import type { InboxMessage, MessageAboutSomething, MessageRepository, NewMessage, Recall, StoredMessage, StoredTarget } from "../application/message-repository.port.ts";
import type { MessageAbout, MessageLevel } from "../domain/message.ts";

interface SentRow {
  id: number;
  sent_by: number;
  sent_at: string;
  level: MessageLevel;
  target: StoredTarget["kind"];
  tool: string | null;
  body: string;
  recalled_at: string | null;
  recalled_by: number | null;
  about: string | null;
  recipients: number;
  read: number;
}
interface InboxRow {
  id: number;
  level: MessageLevel;
  body: string;
  sent_at: string;
  read: number;
}

const SENT = `SELECT m.*, (SELECT count(*) FROM member_message_recipient r WHERE r.message_id = m.id) AS recipients,
  (SELECT count(*) FROM member_message_recipient r WHERE r.message_id = m.id AND r.read = 1) AS read FROM member_message m`;
const INBOX = `SELECT m.id, m.level, m.body, m.sent_at, r.read FROM member_message_recipient r JOIN member_message m ON m.id = r.message_id WHERE r.user_id = ? AND m.recalled_at IS NULL`;

const sentOf = (r: SentRow): StoredMessage => ({
  id: r.id,
  sentBy: r.sent_by,
  sentAt: r.sent_at,
  level: r.level,
  to: r.target === "tool" ? { kind: "tool", tool: r.tool ?? "" } : { kind: r.target },
  body: r.body,
  recipients: r.recipients,
  read: r.read,
  recalled: r.recalled_at !== null && r.recalled_by !== null ? { at: r.recalled_at, by: r.recalled_by } : null,
  about: r.about === null ? null : (JSON.parse(r.about) as MessageAbout), // chỉ `add` ghi cột này, và DB kiểm là JSON
});
const inboxOf = (r: InboxRow): InboxMessage => ({ id: r.id, level: r.level, body: r.body, sentAt: r.sent_at, read: r.read === 1 });

/** Bảng `member_message`, `member_message_recipient` (migration 0062, 0063, 0064). Nơi duy nhất ngoài migration và harness nhắc hai bảng này. */
export class SqliteMessageRepository implements MessageRepository {
  constructor(private readonly db: Database) {}

  add(m: NewMessage, recipientIds: readonly number[]): number {
    const tool = m.to.kind === "tool" ? m.to.tool : null;
    const { lastInsertRowid } = this.db.raw.prepare("INSERT INTO member_message (sent_by, sent_at, level, target, tool, body, about) VALUES (?, ?, ?, ?, ?, ?, ?)").run(m.sentBy, m.sentAt, m.level, m.to.kind, tool, m.body, m.about === null ? null : JSON.stringify(m.about));
    const id = Number(lastInsertRowid);
    const insert = this.db.raw.prepare("INSERT INTO member_message_recipient (user_id, message_id) VALUES (?, ?)");
    for (const userId of recipientIds) insert.run(userId, id);
    return id;
  }

  find(id: number): StoredMessage | null {
    const row = this.db.raw.prepare(`${SENT} WHERE m.id = ?`).get(id) as unknown as SentRow | undefined;
    return row ? sentOf(row) : null;
  }

  sent(before: number | null, limit: number): StoredMessage[] {
    const rows = this.db.raw.prepare(`${SENT} WHERE m.id < ? ORDER BY m.id DESC LIMIT ?`).all(before ?? Number.MAX_SAFE_INTEGER, limit);
    return (rows as unknown as SentRow[]).map(sentOf);
  }

  recipientsOf(id: number): { userId: number; read: boolean }[] {
    const rows = this.db.raw.prepare("SELECT user_id, read FROM member_message_recipient WHERE message_id = ? ORDER BY user_id").all(id);
    return (rows as unknown as { user_id: number; read: number }[]).map((r) => ({ userId: r.user_id, read: r.read === 1 }));
  }

  aboutSince(since: string): MessageAboutSomething[] {
    const rows = this.db.raw.prepare("SELECT id, sent_at, sent_by, about FROM member_message WHERE about IS NOT NULL AND recalled_at IS NULL AND sent_at >= ? ORDER BY id DESC").all(since);
    return (rows as unknown as { id: number; sent_at: string; sent_by: number; about: string }[]).map((r) => ({
      id: r.id, sentAt: r.sent_at, sentBy: r.sent_by, about: JSON.parse(r.about) as MessageAbout, recipientIds: this.recipientsOf(r.id).map((p) => p.userId),
    }));
  }

  recall(id: number, { by, at }: Recall): boolean {
    return Number(this.db.raw.prepare("UPDATE member_message SET recalled_at = ?, recalled_by = ? WHERE id = ? AND recalled_at IS NULL").run(at, by, id).changes) > 0;
  }

  inbox(userId: number, latest: number): InboxMessage[] {
    const rows = this.db.raw
      .prepare(`${INBOX} AND (r.read = 0 OR m.id IN (SELECT id FROM (${INBOX} ORDER BY r.message_id DESC LIMIT ?))) ORDER BY m.id DESC`)
      .all(userId, userId, latest);
    return (rows as unknown as InboxRow[]).map(inboxOf);
  }

  unread(userId: number): { count: number; important: InboxMessage[] } {
    const { n } = this.db.raw.prepare(`SELECT count(*) AS n FROM (${INBOX} AND r.read = 0)`).get(userId) as unknown as { n: number };
    if (n === 0) return { count: 0, important: [] };
    const rows = this.db.raw.prepare(`${INBOX} AND r.read = 0 AND m.level = 'important' ORDER BY m.id DESC`).all(userId);
    return { count: n, important: (rows as unknown as InboxRow[]).map(inboxOf) };
  }

  markSeen(userId: number, ids: readonly number[]): number {
    const update = this.db.raw.prepare(
      "UPDATE member_message_recipient SET read = 1 WHERE user_id = ? AND message_id = ? AND read = 0 AND EXISTS (SELECT 1 FROM member_message m WHERE m.id = message_id AND m.level = 'info' AND m.recalled_at IS NULL)",
    );
    return ids.reduce((changed, id) => changed + Number(update.run(userId, id).changes), 0);
  }

  markRead(userId: number, id: number): "changed" | "unchanged" | "not_found" {
    const row = this.db.raw.prepare("SELECT r.read, m.recalled_at FROM member_message_recipient r JOIN member_message m ON m.id = r.message_id WHERE r.user_id = ? AND r.message_id = ?").get(userId, id) as unknown as
      | { read: number; recalled_at: string | null }
      | undefined;
    if (!row) return "not_found";
    if (row.read === 1 || row.recalled_at !== null) return "unchanged";
    this.db.raw.prepare("UPDATE member_message_recipient SET read = 1 WHERE user_id = ? AND message_id = ?").run(userId, id);
    return "changed";
  }
}
