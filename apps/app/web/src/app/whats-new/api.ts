import { getJson } from "../../shared/api/get-json.ts";
import { loadWithTimeout, REQUEST_TIMEOUT_MS } from "../../shared/api/polled.ts";
import { seenChunks, type WhatsNewBatchDto, type WhatsNewEntryDto } from "./whats-new-logic.ts";

export type { WhatsNewBatchDto, WhatsNewEntryDto };

/** Query tắt của modal (D-2): tải bằng `refetch` một lần mỗi lần shell có sidebar được gắn; luồng đẩy 052 không tải lại query tắt. */
export const whatsNewQueryKey = ["app", "whats-new"] as const;

const WHATS_NEW_URL = "/api/whats-new";
const WHATS_NEW_SEEN_URL = "/api/whats-new/seen";

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function entryOf(v: unknown): WhatsNewEntryDto {
  if (!isObject(v)) throw new Error("whats-new: mục không phải object");
  const { tool, audience, kind, text } = v;
  if (typeof tool !== "string" || typeof audience !== "string" || typeof kind !== "string" || typeof text !== "string") {
    throw new Error("whats-new: mục thiếu trường");
  }
  return { tool, audience, kind, text };
}

function batchOf(v: unknown): WhatsNewBatchDto {
  if (!isObject(v)) throw new Error("whats-new: đợt không phải object");
  const { id, date, entries } = v;
  if (typeof id !== "string" || typeof date !== "string" || !Array.isArray(entries)) throw new Error("whats-new: đợt thiếu trường");
  return { id, date, entries: entries.map(entryOf) };
}

/** Kiểm hình chặt thân `GET /api/whats-new` (125, D-6): sai hình thì ném (D-3: không mở modal). Trường thừa bị bỏ. */
export function parseWhatsNew(json: unknown): WhatsNewBatchDto[] {
  if (!isObject(json) || !Array.isArray(json.batches)) throw new Error("whats-new: thiếu batches");
  return json.batches.map(batchOf);
}

/** Đợt chưa xem của người gọi. Lỗi mạng, timeout 10 giây, status khác 200, thân sai hình → ném. */
export async function fetchWhatsNew(signal?: AbortSignal, timeoutMs: number = REQUEST_TIMEOUT_MS): Promise<WhatsNewBatchDto[]> {
  const r = await loadWithTimeout((s) => getJson(WHATS_NEW_URL, s, parseWhatsNew), signal, timeoutMs);
  if (r.kind !== "ok") throw new Error("whats-new: không tải được");
  return r.data;
}

/**
 * Ghi Dấu đã xem cho đúng các id đã hiện (D-4): mỗi `PUT` ≤ 50 id. Không bao giờ ném, không thử lại: lỗi thì đợt hiện lại ở lần gắn sau
 * (server idempotent). Không dùng `keepalive` (khuyến nghị của D-4, không phải AC): request `keepalive` của Chromium do tiến trình trình duyệt
 * gửi, việc chặn/quan sát của e2e với nó chưa kiểm được; đóng rồi tải lại ngay có thể mất PUT → đợt hiện lại một lần (phía an toàn, D-4).
 */
export async function putWhatsNewSeen(batchIds: readonly string[]): Promise<void> {
  await Promise.allSettled(
    seenChunks(batchIds).map((chunk) =>
      fetch(WHATS_NEW_SEEN_URL, {
        method: "PUT",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ batchIds: chunk }),
      }),
    ),
  );
}
