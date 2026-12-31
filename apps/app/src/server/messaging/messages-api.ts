import type { Context } from "hono";
import { z } from "zod";
import type { MyMessages } from "../../contexts/messaging/application/my-messages.ts";
import type { RecallMessage } from "../../contexts/messaging/application/recall-message.ts";
import type { ListAudiences, SendMessage } from "../../contexts/messaging/application/send-message.ts";
import type { SentMessages } from "../../contexts/messaging/application/sent-messages.ts";
import type { ExternalService } from "../../shared/ports/external-calls.port.ts";
import { jsonBodyOf, type ApiRouter } from "../api-route.ts";
import { currentUserOf } from "../identity/current-user.ts";

/** Phần của `Deps` mà route tin nhắn dùng (223). */
export interface MessagesApiDeps {
  readonly mine: Pick<MyMessages, "list" | "unread" | "seen" | "acknowledge">;
  readonly send: Pick<SendMessage, "execute">;
  readonly recall: Pick<RecallMessage, "execute">;
  readonly audiences: Pick<ListAudiences, "execute">;
  readonly sent: Pick<SentMessages, "list" | "recipients">;
}

/** Đường của bốn route ghi; `route-signals.ts` dùng chung để không phát chủ đề quản trị. */
export const MESSAGES_SEEN_PATH = "/api/messages/seen";
export const MESSAGE_ACK_PATH = "/api/messages/:id/ack";
export const SEND_MESSAGE_PATH = "/api/admin/messages";
export const RECALL_MESSAGE_PATH = "/api/admin/messages/:id/recall";

/** Rộng hơn hẳn 1.000 ký tự, để dán quá dài vẫn nhận đúng `body_too_long`; vượt cả trần này thì router trả `invalid_input`. */
export const SEND_MAX_BODY_BYTES = 64 * 1024;
/** 200 id. */
export const SEEN_MAX_BODY_BYTES = 8192;
/** Thân `{}` của "Đã hiểu" và thu hồi. */
export const EMPTY_MAX_BODY_BYTES = 256;

const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const ids = z.array(id).min(1).max(200);
/** `strict`: người gửi, người đọc và giờ luôn lấy từ phiên và đồng hồ server. */
const seenSchema = z.object({ ids }).strict();
const emptySchema = z.object({}).strict();
/** Chuẩn hoá về dạng `Clock` ghi, để mọi giờ đã lưu cùng một dạng. */
const instant = z.string().datetime().transform((iso) => new Date(iso).toISOString());
/** `Record` để thêm hệ ngoài mới mà quên ở đây thì typecheck đỏ, thay vì tin về hệ đó bị từ chối. */
const SERVICES = Object.keys({ github: true, jira: true, slack: true, ai: true } satisfies Record<ExternalService, true>) as [ExternalService, ...ExternalService[]];
const aboutText = z.string().min(1).max(200);
/** Việc tin nói tới (234). Tool và mã không kiểm có thật: sai thì chỉ là không khớp dòng nào. */
const aboutSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("outage"), service: z.enum(SERVICES), from: instant, to: instant.nullable() }).strict(),
  z.object({ kind: z.literal("error"), tool: aboutText, code: aboutText }).strict(),
]).refine((a) => a.kind !== "outage" || a.to === null || a.from <= a.to);
const sendSchema = z
  .object({
    to: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("people"), userIds: ids }).strict(),
      z.object({ kind: z.literal("tool"), tool: z.string() }).strict(),
      z.object({ kind: z.literal("everyone") }).strict(),
    ]),
    level: z.enum(["info", "important"]),
    body: z.string(),
    about: aboutSchema.optional(),
  })
  .strict();

/** Id trên đường dẫn hoặc query: số nguyên dương; khác → `null`. */
const idOf = (raw: string | undefined): number | null => (raw !== undefined && /^[1-9]\d{0,14}$/.test(raw) ? Number(raw) : null);

/**
 * Route tin nhắn (223, 233, ADR-0087). Phần của người nhận là tool nền tảng `app` nên member chưa được cấp tool nào cũng dùng được, và chỉ chạm
 * tin của chính người gọi. Phần gửi là tool `admin`. Response không cache; không log nội dung hay tên.
 */
export function registerMessagesApi(api: ApiRouter, deps: MessagesApiDeps): void {
  const handler = (run: (c: Context, userId: number) => Response | Promise<Response>) => (c: Context) => {
    c.header("Cache-Control", "no-store");
    const user = currentUserOf(c);
    return user ? run(c, user.userId) : c.json({ error: "unauthenticated" }, 401);
  };

  api.route("GET", "/api/messages/unread", { tool: "app", access: "read" }, handler((c, me) => c.json(deps.mine.unread(me))));

  api.route("GET", "/api/messages", { tool: "app", access: "read" }, handler((c, me) => c.json({ messages: deps.mine.list(me) })));

  api.route("PUT", MESSAGES_SEEN_PATH, { tool: "app", access: "self", maxBodyBytes: SEEN_MAX_BODY_BYTES }, handler(async (c, me) => {
    const parsed = seenSchema.safeParse(await jsonBodyOf(c));
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    deps.mine.seen(me, parsed.data.ids);
    return c.json({ ok: true });
  }));

  api.route("POST", MESSAGE_ACK_PATH, { tool: "app", access: "self", maxBodyBytes: EMPTY_MAX_BODY_BYTES }, handler(async (c, me) => {
    if (!emptySchema.safeParse(await jsonBodyOf(c)).success) return c.json({ error: "invalid_input" }, 400);
    const messageId = idOf(c.req.param("id"));
    if (messageId === null || !deps.mine.acknowledge(me, messageId)) return c.json({ error: "message_not_found" }, 404);
    return c.json({ ok: true });
  }));

  api.route("GET", "/api/admin/messages/audiences", { tool: "admin", access: "read" }, handler((c, me) => c.json(deps.audiences.execute(me))));

  api.route("GET", "/api/admin/messages", { tool: "admin", access: "read" }, handler((c) => {
    const raw = c.req.query("before");
    const before = idOf(raw);
    if (raw !== undefined && before === null) return c.json({ error: "invalid_input" }, 400);
    return c.json(deps.sent.list(before));
  }));

  api.route("GET", "/api/admin/messages/:id/recipients", { tool: "admin", access: "read" }, handler((c) => {
    const messageId = idOf(c.req.param("id"));
    const recipients = messageId === null ? null : deps.sent.recipients(messageId);
    return recipients ? c.json({ recipients }) : c.json({ error: "message_not_found" }, 404);
  }));

  api.route("POST", SEND_MESSAGE_PATH, { tool: "admin", access: "write", maxBodyBytes: SEND_MAX_BODY_BYTES }, handler(async (c, me) => {
    const parsed = sendSchema.safeParse(await jsonBodyOf(c));
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    const result = deps.send.execute(me, parsed.data);
    if (result.ok) return c.json({ message: result.message, skipped: result.skipped });
    switch (result.error) {
      case "actor_not_admin":
        return c.json({ error: "forbidden" }, 403); // cùng mã với cổng phân quyền để web đọc lại phiên (062)
      case "no_recipients":
        return c.json({ error: result.error }, 409);
      case "unknown_tool":
        return c.json({ error: "invalid_input" }, 400);
      default:
        return c.json({ error: result.error }, 400);
    }
  }));

  api.route("POST", RECALL_MESSAGE_PATH, { tool: "admin", access: "write", maxBodyBytes: EMPTY_MAX_BODY_BYTES }, handler(async (c, me) => {
    if (!emptySchema.safeParse(await jsonBodyOf(c)).success) return c.json({ error: "invalid_input" }, 400);
    const messageId = idOf(c.req.param("id"));
    if (messageId === null) return c.json({ error: "message_not_found" }, 404);
    const result = deps.recall.execute(me, messageId);
    if (result.ok) return c.json({ message: result.message });
    return result.error === "actor_not_admin" ? c.json({ error: "forbidden" }, 403) : c.json({ error: result.error }, 404);
  }));
}
