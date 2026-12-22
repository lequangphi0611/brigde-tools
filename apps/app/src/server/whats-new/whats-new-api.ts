import type { Context } from "hono";
import { z } from "zod";
import type { UserAccess } from "../../contexts/identity-access/domain/tool-access.ts";
import type { GetMyUnseenWhatsNew, MarkWhatsNewSeen } from "../../contexts/whats-new/application/my-whats-new.ts";
import type { WhatsNewReader } from "../../contexts/whats-new/domain/visibility.ts";
import { batchIdProblems } from "../../contexts/whats-new/domain/whats-new.ts";
import { jsonBodyOf, type ApiRouter } from "../api-route.ts";
import { currentUserOf, userAccessOf } from "../identity/current-user.ts";
import { APP_TOOL, WHATS_NEW_TOOLS } from "../tool-catalog.ts";

/** Phần của `Deps` mà route Có gì mới dùng (125, D-6). Use case nhận người đọc dựng từ phiên: không có cách chọn chủ dấu. */
export interface WhatsNewApiDeps {
  readonly getUnseen: Pick<GetMyUnseenWhatsNew, "execute">;
  readonly markSeen: Pick<MarkWhatsNewSeen, "execute">;
}

/** Trần byte của thân `PUT /api/whats-new/seen`: 50 id × ≤ 60 ký tự ASCII + ngoặc kép, dấu phẩy, tên trường ≈ 3,2 KB; trần gấp hơn hai lần. */
export const WHATS_NEW_SEEN_MAX_BODY_BYTES = 8192;
/** Số id tối đa một lần đánh dấu (một modal hiện vài đợt; 50 là trần an toàn). */
export const WHATS_NEW_SEEN_MAX_IDS = 50;

const batchIdSchema = z.string().refine((id) => batchIdProblems(id).length === 0);
/** `strict`: trường thừa (`userId`…) → `invalid_input`; chủ của dấu luôn lấy từ phiên. Id trùng được gộp ở use case. */
const seenSchema = z.object({ batchIds: z.array(batchIdSchema).min(1).max(WHATS_NEW_SEEN_MAX_IDS) }).strict();

/**
 * Người đọc Có gì mới từ người dùng + quyền đã gắn trên request (125, D-4): admin (`full`) → mọi tool Có gì mới; member → `app` + các
 * tool được cấp (kể cả tool `scope: "project"` chưa có board nào), giao với `WHATS_NEW_TOOLS`, theo thứ tự của `WHATS_NEW_TOOLS`.
 * Không bao giờ chứa `admin`. Thuần.
 */
export function whatsNewReaderOf(user: { readonly userId: number }, access: UserAccess): WhatsNewReader {
  if (access.kind === "full") return { userId: user.userId, isAdmin: true, tools: [...WHATS_NEW_TOOLS] };
  const granted = new Set<string>([APP_TOOL, ...access.tools.map((g) => g.tool)]);
  return { userId: user.userId, isAdmin: false, tools: WHATS_NEW_TOOLS.filter((t) => granted.has(t)) };
}

/**
 * Route Có gì mới (125, D-6, D-9). Tool nền tảng `app`: mọi người đã đăng nhập, kể cả member chưa có tool nào; chưa đăng nhập → 401
 * (cổng phiên). `GET /api/whats-new` trả đợt chưa xem của chính người gọi (`{ batches: [{ id, date, entries }] }`, không `stories`,
 * `publish`, không dữ liệu của người khác); `PUT /api/whats-new/seen { batchIds }` đánh dấu đã xem, id không đang hiện bị bỏ qua (vẫn
 * `200`). Mọi response do handler trả có `Cache-Control: no-store`. Không log; `PUT` không phát tín hiệu đẩy (`route-signals.ts`).
 */
/** Đường của route đánh dấu đã xem; `route-signals.ts` dựng danh sách route im lặng từ hằng số này (D-9), đổi đường thì cả hai cùng đổi. */
export const WHATS_NEW_SEEN_PATH = "/api/whats-new/seen";

export function registerWhatsNewApi(api: ApiRouter, deps: WhatsNewApiDeps): void {
  const noStore = (c: Context): void => c.header("Cache-Control", "no-store");
  const readerOf = (c: Context): WhatsNewReader | null => {
    const user = currentUserOf(c);
    const access = userAccessOf(c);
    return user && access ? whatsNewReaderOf(user, access) : null;
  };

  api.route("GET", "/api/whats-new", { tool: "app", access: "read" }, (c: Context) => {
    noStore(c);
    const reader = readerOf(c);
    if (!reader) return c.json({ error: "unauthenticated" }, 401);
    return c.json({ batches: deps.getUnseen.execute(reader) });
  });

  api.route("PUT", WHATS_NEW_SEEN_PATH, { tool: "app", access: "self", maxBodyBytes: WHATS_NEW_SEEN_MAX_BODY_BYTES }, async (c: Context) => {
    noStore(c);
    const reader = readerOf(c);
    if (!reader) return c.json({ error: "unauthenticated" }, 401);
    const parsed = seenSchema.safeParse(await jsonBodyOf(c));
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    deps.markSeen.execute(reader, parsed.data.batchIds);
    return c.json({ ok: true });
  });
}
