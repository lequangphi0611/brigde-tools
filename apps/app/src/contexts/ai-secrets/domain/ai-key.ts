import type { SealedSecret as KernelSealedSecret } from "../../../shared/ports/secret-cipher.port.ts";

/** Key AI đã lưu (067, D-3/D-4): token (virtual key LiteLLM), model của key, kiểu header. Hàm thuần, không I/O. */

/** `app` (key của app, 067) | `user:<id>` (key member, 073). */
export type AiKeyOwner = "app" | `user:${number}`;

export const APP_OWNER: AiKeyOwner = "app";

/**
 * (073, D-1) Chủ key AI cá nhân của người dùng `userId`: `user:<userId>`. Chỉ nhận số nguyên dương (lỗi lập trình nếu sai,
 * không phải ca nghiệp vụ): không có cách nào dựng ra chủ `app` từ đây.
 */
export function userAiKeyOwner(userId: number): AiKeyOwner {
  if (!Number.isSafeInteger(userId) || userId < 1) throw new Error("userAiKeyOwner: userId phải là số nguyên dương");
  return `user:${userId}`;
}

/**
 * (073, D-1) userId từ `ViewerId` của tool (`user:<id>`, 029) cho composition root khi cài port của tool. Chỉ nhận đúng mẫu
 * `^user:[1-9][0-9]*$` (không khoảng trắng, không số 0 đầu); `local`, `app` hay mọi chuỗi khác → `null`.
 */
export function userIdOfViewer(viewer: string): number | null {
  if (!/^user:[1-9][0-9]*$/.test(viewer)) return null;
  const id = Number(viewer.slice("user:".length));
  return Number.isSafeInteger(id) ? id : null;
}

export type AiAuthHeader = "bearer" | "x-api-key";

export const DEFAULT_AI_AUTH_HEADER: AiAuthHeader = "bearer";

export const isAiAuthHeader = (v: unknown): v is AiAuthHeader => v === "bearer" || v === "x-api-key";

/** Chuỗi đã niêm phong `v1:<keyId>:<iv>:<ct>:<tag>` (bí danh kiểu của kernel, 087). */
export type SealedSecret = KernelSealedSecret;

export interface StoredAiKey {
  readonly owner: AiKeyOwner;
  readonly sealedToken: SealedSecret;
  /** Dạng che của token (`maskAiToken`), lưu rõ. */
  readonly tokenHint: string;
  readonly model: string;
  readonly authHeader: AiAuthHeader;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly updatedBy: number | null;
}

export type ParsedAiToken = { readonly ok: true; readonly token: string } | { readonly ok: false };

/** Bỏ khoảng trắng đầu/cuối; 8–512 ký tự ASCII nhìn thấy được (0x21–0x7E): không khoảng trắng, không CR/LF. */
export function parseAiToken(raw: string): ParsedAiToken {
  const t = raw.trim();
  return /^[\x21-\x7e]{8,512}$/.test(t) ? { ok: true, token: t } : { ok: false };
}

export type ParsedAiKeyModel = { readonly ok: true; readonly model: string } | { readonly ok: false };

/** Bỏ khoảng trắng đầu/cuối; 1–200 code point; không ký tự điều khiển. Tên tuỳ ý (alias, không cần `claude-*`). */
export function parseAiKeyModel(raw: string): ParsedAiKeyModel {
  const m = raw.trim();
  const length = [...m].length;
  if (length < 1 || length > 200) return { ok: false };
  if (/[\u0000-\u001f\u007f-\u009f]/.test(m)) return { ok: false };
  return { ok: true, model: m };
}

/** `sk-` nếu token bắt đầu bằng `sk-`, rồi `…`, rồi 4 ký tự cuối khi token ≥ 16 ký tự. */
export function maskAiToken(token: string): string {
  const prefix = token.startsWith("sk-") ? "sk-" : "";
  return `${prefix}…${token.length >= 16 ? token.slice(-4) : ""}`;
}
