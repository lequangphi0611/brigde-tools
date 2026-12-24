import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import type { MemoAiCallStat } from "../application/memo-ai-calls.ts";
import type { MemoChannelNotes, MemoContent, MemoRecord, MemoRepository, MemoResult, NewMemo, StoredMemoResult } from "../application/memo-repository.port.ts";
import type { ChannelReadStatus, MemoStatus } from "../domain/memo-run.ts";

interface MemoRow {
  id: number;
  user_id: number;
  status: string;
  reason: string | null;
  from_date: string;
  to_date: string;
  call_names: string;
  created_at: string;
  finished_at: string | null;
}

interface ChannelRow {
  position: number;
  workspace_id: number;
  workspace_name: string;
  workspace_host: string;
  channel_id: string;
  channel_name: string;
  is_private: number;
  read_status: string | null;
}

const MEMO_COLUMNS = "id, user_id, status, reason, from_date, to_date, call_names, created_at, finished_at";

/** Bảng `catchup_memo`, `catchup_memo_channel`, `catchup_memo_ai_call` (migration 0049). */
export class SqliteMemoRepository implements MemoRepository {
  constructor(private readonly db: Database) {}

  create(memo: NewMemo): number {
    const { raw } = this.db;
    const id = Number(
      raw
        .prepare("INSERT INTO catchup_memo (user_id, status, from_date, to_date, call_names, created_at) VALUES (?, 'running', ?, ?, ?, ?)")
        .run(memo.userId, memo.from, memo.to, JSON.stringify(memo.callNames), memo.createdAt).lastInsertRowid,
    );
    const insert = raw.prepare(
      "INSERT INTO catchup_memo_channel (memo_id, position, workspace_id, workspace_name, workspace_host, channel_id, channel_name, is_private) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    memo.channels.forEach((c, i) => insert.run(id, i + 1, c.workspaceId, c.workspaceName, c.workspaceHost, c.channelId, c.name, c.isPrivate ? 1 : 0));
    return id;
  }

  finish(id: number, r: MemoResult): boolean {
    const { raw } = this.db;
    const { changes } = raw
      .prepare("UPDATE catchup_memo SET status = ?, reason = ?, content = ?, finished_at = ? WHERE id = ? AND status = 'running'")
      .run(r.status, r.reason, r.content === null ? null : JSON.stringify(r.content), r.finishedAt, id);
    if (Number(changes) === 0) return false;
    const update = raw.prepare("UPDATE catchup_memo_channel SET read_status = ?, notes = ? WHERE memo_id = ? AND position = ?");
    r.channels.forEach((notes, i) => update.run(notes.read, JSON.stringify(notes), id, i + 1));
    return true;
  }

  close(id: number, status: "cancelled" | "interrupted", at: string, reason?: string): boolean {
    return Number(this.db.raw.prepare("UPDATE catchup_memo SET status = ?, reason = ?, finished_at = ? WHERE id = ? AND status = 'running'").run(status, reason ?? null, at, id).changes) > 0;
  }

  interruptRunning(at: string): number {
    return Number(this.db.raw.prepare("UPDATE catchup_memo SET status = 'interrupted', finished_at = ? WHERE status = 'running'").run(at).changes);
  }

  addAiCalls(id: number, calls: readonly MemoAiCallStat[]): void {
    const { raw } = this.db;
    if (raw.prepare("SELECT 1 FROM catchup_memo WHERE id = ?").get(id) === undefined) return;
    const insert = raw.prepare(
      "INSERT INTO catchup_memo_ai_call (memo_id, seq, step, channel, attempt, content_chars, result, input_tokens, output_tokens, ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    calls.forEach((c, i) => insert.run(id, i + 1, c.step, c.channel, c.attempt, c.contentChars, c.result, c.inputTokens, c.outputTokens, c.ms));
  }

  of(userId: number, id: number): MemoRecord | null {
    return this.recordOf(this.db.raw.prepare(`SELECT ${MEMO_COLUMNS} FROM catchup_memo WHERE id = ? AND user_id = ?`).get(id, userId) as MemoRow | undefined);
  }

  latestOf(userId: number): MemoRecord | null {
    return this.recordOf(this.db.raw.prepare(`SELECT ${MEMO_COLUMNS} FROM catchup_memo WHERE user_id = ? ORDER BY id DESC LIMIT 1`).get(userId) as MemoRow | undefined);
  }

  listOf(userId: number): readonly MemoRecord[] {
    const rows = this.db.raw.prepare(`SELECT ${MEMO_COLUMNS} FROM catchup_memo WHERE user_id = ? ORDER BY id DESC`).all(userId) as unknown as MemoRow[];
    return rows.flatMap((row) => this.recordOf(row) ?? []);
  }

  resultOf(userId: number, id: number): StoredMemoResult | null {
    const { raw } = this.db;
    const memo = raw.prepare("SELECT content FROM catchup_memo WHERE id = ? AND user_id = ?").get(id, userId) as { content: string | null } | undefined;
    if (memo === undefined) return null;
    const channels = raw.prepare("SELECT notes FROM catchup_memo_channel WHERE memo_id = ? ORDER BY position").all(id) as Array<{ notes: string | null }>;
    return {
      content: memo.content === null ? null : (JSON.parse(memo.content) as MemoContent),
      channels: channels.map(({ notes }) => (notes === null ? null : (JSON.parse(notes) as MemoChannelNotes))),
    };
  }

  remove(userId: number, id: number): boolean {
    const { raw } = this.db;
    // SQLite mặc định chỉ đánh dấu trang trống, chữ của memo vẫn nằm trong file: bật ghi đè cho riêng lần xoá này.
    raw.exec("PRAGMA secure_delete = ON");
    try {
      if (Number(raw.prepare("DELETE FROM catchup_memo WHERE id = ? AND user_id = ?").run(id, userId).changes) === 0) return false;
      raw.prepare("DELETE FROM catchup_memo_channel WHERE memo_id = ?").run(id);
      raw.prepare("DELETE FROM catchup_memo_ai_call WHERE memo_id = ?").run(id);
      return true;
    } finally {
      raw.exec("PRAGMA secure_delete = OFF");
    }
  }

  private recordOf(row: MemoRow | undefined): MemoRecord | null {
    if (row === undefined) return null;
    const channels = this.db.raw
      .prepare("SELECT position, workspace_id, workspace_name, workspace_host, channel_id, channel_name, is_private, read_status FROM catchup_memo_channel WHERE memo_id = ? ORDER BY position")
      .all(row.id) as unknown as ChannelRow[];
    const ai = this.db.raw
      .prepare("SELECT COUNT(*) AS calls, SUM(input_tokens) AS input_tokens, SUM(output_tokens) AS output_tokens FROM catchup_memo_ai_call WHERE memo_id = ?")
      .get(row.id) as { calls: number; input_tokens: number | null; output_tokens: number | null };
    return {
      id: row.id,
      userId: row.user_id,
      status: row.status as MemoStatus,
      reason: row.reason,
      from: row.from_date,
      to: row.to_date,
      callNames: JSON.parse(row.call_names) as string[],
      createdAt: row.created_at,
      finishedAt: row.finished_at,
      channels: channels.map((c) => ({
        label: `ch${c.position}`,
        workspaceId: c.workspace_id,
        workspaceName: c.workspace_name,
        workspaceHost: c.workspace_host,
        channelId: c.channel_id,
        name: c.channel_name,
        isPrivate: c.is_private === 1,
      })),
      reads: channels.map((c) => c.read_status as ChannelReadStatus | null),
      ai: { calls: ai.calls, inputTokens: ai.input_tokens, outputTokens: ai.output_tokens },
    };
  }
}
