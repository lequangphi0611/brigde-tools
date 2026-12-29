import { z } from "zod";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { StorageError } from "../../../../../shared/infrastructure/sqlite/storage-error.ts";
import type { ChatRepository } from "../application/chat-repository.port.ts";
import type { AssistantPayload, ChatMessage, ChatRole, ChatThread } from "../domain/chat-thread.ts";
import { ANSWER_LINKS, JIRA_UNAVAILABLE_REASONS, QUESTION_STATUSES, QUESTION_TYPES } from "../domain/chat-question.ts";
import { DRAFT_AI_KINDS } from "../domain/draft-ai-output.ts";
import type { VnDate } from "../domain/vn-date.ts";

/** Câu trả lời câu hỏi trong payload (101 D-6). */
const answerSchema = z
  .object({
    type: z.enum(QUESTION_TYPES),
    status: z.enum(QUESTION_STATUSES),
    reason: z.enum(JIRA_UNAVAILABLE_REASONS).optional(),
    link: z.enum(ANSWER_LINKS).nullable(),
    range: z.object({ from: z.string(), to: z.string() }).strict().nullable(),
    logged: z
      .object({
        snapshotAt: z.string(),
        rows: z.array(
          z
            .object({
              date: z.string(),
              startTime: z.string(),
              issueKey: z.string(),
              issueSummary: z.string().nullable(),
              seconds: z.number(),
              issueUrl: z.string(),
              // (113 D-3) Tuỳ chọn: tin cũ không có khoá; vắng = không có description (`null`).
              description: z.string().optional(),
            })
            .strict(),
        ),
        totalSeconds: z.number(),
        count: z.number(),
        shown: z.number(),
      })
      .strict()
      .nullable(),
  })
  .strict();

/** Hình dạng cột `payload` của tin AI (095 D-6, D-8; 101 D-6 thêm `answer`, vắng → `null`): chỉ kiểm cấu trúc, sai → `StorageError("corrupt")`. */
const payloadSchema = z
  .object({
    kind: z.enum(DRAFT_AI_KINDS),
    focusDate: z.string().nullable(),
    table: z
      .object({
        snapshotAt: z.string(),
        rows: z.array(
          z
            .object({
              entryId: z.number(),
              date: z.string(),
              logTicket: z.string().nullable(),
              workRef: z.string().nullable(),
              durationMinutes: z.number().nullable(),
              description: z.string(),
              change: z.enum(["added", "updated", "deleted"]),
              ticketSource: z.enum(["rules", "user", "outside"]).nullable(),
            })
            .strict(),
        ),
        totals: z.array(z.object({ date: z.string(), draftMinutes: z.number(), loggedSeconds: z.number().nullable() }).strict()),
      })
      .strict()
      .nullable(),
    answer: answerSchema.nullable().optional(),
    // (202) Vắng ở tin cũ và ở lượt không có ngày đoán.
    dateGuesses: z.array(z.object({ date: z.string(), suggestedDate: z.string(), entryIds: z.array(z.number()) }).strict()).optional(),
  })
  .strict();

function payloadOf(raw: string | null): AssistantPayload | null {
  if (raw === null) return null;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new StorageError("corrupt", "worklog_chat_message.payload không phải JSON");
  }
  const shaped = payloadSchema.safeParse(json);
  if (!shaped.success) throw new StorageError("corrupt", "worklog_chat_message.payload sai cấu trúc");
  const { dateGuesses, ...data } = shaped.data;
  const answer = data.answer ?? null;
  const logged = answer?.logged ?? null;
  return {
    ...data,
    ...(dateGuesses === undefined ? {} : { dateGuesses: dateGuesses.map((g) => ({ ...g, date: g.date as VnDate, suggestedDate: g.suggestedDate as VnDate })) }),
    answer: answer === null ? null : { ...answer, logged: logged === null ? null : { ...logged, rows: logged.rows.map((r) => ({ ...r, description: r.description ?? null })) } },
  } as AssistantPayload;
}

/** JSON của cột `payload` (113 D-3): dòng bảng worklog đã log chỉ ghi khoá `description` khi khác `null`. */
function payloadJsonOf(payload: AssistantPayload): string {
  const logged = payload.answer?.logged ?? null;
  if (payload.answer === null || logged === null) return JSON.stringify(payload);
  const rows = logged.rows.map(({ description, ...row }) => (description === null ? row : { ...row, description }));
  return JSON.stringify({ ...payload, answer: { ...payload.answer, logged: { ...logged, rows } } });
}

type ThreadRow = { id: number; owner_user_id: number; created_at: string; closed_at: string | null };
type MessageRow = { id: number; thread_id: number; role: string; text: string; payload: string | null; created_at: string };

const threadOf = (row: ThreadRow): ChatThread => ({ id: row.id, ownerUserId: row.owner_user_id, createdAt: row.created_at, closedAt: row.closed_at });
const messageOf = (row: MessageRow): ChatMessage => ({
  id: row.id,
  threadId: row.thread_id,
  role: row.role as ChatRole, // CHECK của bảng giữ miền giá trị
  text: row.text,
  createdAt: row.created_at,
  payload: payloadOf(row.payload),
});

const MESSAGE_COLUMNS = "id, thread_id, role, text, payload, created_at";

/** Bảng `worklog_chat_thread`, `worklog_chat_message` (migration 0025, 095 D-9). */
export class SqliteChatRepository implements ChatRepository {
  constructor(private readonly db: Database) {}

  deleteExpired(cutoff: string): void {
    this.db.raw.prepare("DELETE FROM worklog_chat_message WHERE created_at < ?").run(cutoff);
    this.db.raw
      .prepare("DELETE FROM worklog_chat_thread WHERE closed_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM worklog_chat_message m WHERE m.thread_id = worklog_chat_thread.id)")
      .run();
  }

  openThread(ownerUserId: number): ChatThread | null {
    const row = this.db.raw.prepare("SELECT id, owner_user_id, created_at, closed_at FROM worklog_chat_thread WHERE owner_user_id = ? AND closed_at IS NULL").get(ownerUserId) as
      | ThreadRow
      | undefined;
    return row === undefined ? null : threadOf(row);
  }

  createThread(ownerUserId: number, at: string): ChatThread {
    const id = Number(this.db.raw.prepare("INSERT INTO worklog_chat_thread (owner_user_id, created_at, closed_at) VALUES (?, ?, NULL)").run(ownerUserId, at).lastInsertRowid);
    return { id, ownerUserId, createdAt: at, closedAt: null };
  }

  closeOpenThread(ownerUserId: number, at: string): void {
    this.db.raw.prepare("UPDATE worklog_chat_thread SET closed_at = ? WHERE owner_user_id = ? AND closed_at IS NULL").run(at, ownerUserId);
  }

  messagesOf(threadId: number): ChatMessage[] {
    const rows = this.db.raw.prepare(`SELECT ${MESSAGE_COLUMNS} FROM worklog_chat_message WHERE thread_id = ? ORDER BY id`).all(threadId) as unknown as MessageRow[];
    return rows.map(messageOf);
  }

  recentMessagesOf(threadId: number, limit: number): ChatMessage[] {
    const rows = this.db.raw
      .prepare(`SELECT ${MESSAGE_COLUMNS} FROM worklog_chat_message WHERE thread_id = ? ORDER BY id DESC LIMIT ?`)
      .all(threadId, limit) as unknown as MessageRow[];
    return rows.reverse().map(messageOf);
  }

  appendMessage(threadId: number, message: { readonly role: ChatRole; readonly text: string; readonly payload: AssistantPayload | null }, at: string): ChatMessage {
    const payload = message.payload === null ? null : payloadJsonOf(message.payload);
    const id = Number(
      this.db.raw.prepare("INSERT INTO worklog_chat_message (thread_id, role, text, payload, created_at) VALUES (?, ?, ?, ?, ?)").run(threadId, message.role, message.text, payload, at).lastInsertRowid,
    );
    return { id, threadId, role: message.role, text: message.text, createdAt: at, payload: message.payload };
  }
}
