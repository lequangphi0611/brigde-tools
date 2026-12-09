import { getConnInfo } from "@hono/node-server/conninfo";
import type { Context } from "hono";

/** Giá trị khi không đọc được địa chỉ socket (vd. `app.request` trong test không truyền `env`): không bao giờ là loopback. */
export const UNKNOWN_ADDRESS = "unknown";

/**
 * Địa chỉ client của request (029, D-6): CHỈ từ socket (`getConnInfo`), không bao giờ đọc `Host`,
 * `X-Forwarded-For`, `Forwarded`, `X-Real-IP` (client tự khai được). Nhánh fake bọc hàm này để harness ghi đè.
 */
export function clientAddressOf(c: Context): string {
  try {
    const address = getConnInfo(c).remote.address;
    return typeof address === "string" && address !== "" ? address : UNKNOWN_ADDRESS;
  } catch {
    return UNKNOWN_ADDRESS;
  }
}

/** Máy server = địa chỉ loopback: `127.0.0.0/8`, `::1`, `::ffff:127.x.x.x`. */
export function isLoopbackAddress(address: string): boolean {
  const a = address.trim().toLowerCase();
  if (a === "::1") return true;
  const v4 = a.startsWith("::ffff:") ? a.slice("::ffff:".length) : a;
  const m = /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(v4);
  return m !== null && [m[1], m[2], m[3]].every((part) => Number(part) <= 255);
}
