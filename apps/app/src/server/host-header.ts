import type { IncomingMessage } from "node:http";

/**
 * Hạ chữ thường header `Host` trước khi `@hono/node-server` dựng `Request` (032). Thư viện từ chối (400 text/plain) mọi
 * `Host` có chữ hoa kèm cổng (vd. `BRIDGE-PC:4317`) vì `new URL` đã hạ chữ thường; tên host không phân biệt hoa thường
 * (RFC 3986) và allowlist (`isAllowedHost`) so khớp chữ thường, nên chuẩn hoá ở đây để host đã khai luôn được nhận.
 * Không đổi nghĩa: host lạ vẫn bị middleware `Host` từ chối `403 forbidden_host`.
 */
export function lowercaseHostHeader(req: Pick<IncomingMessage, "headers">): void {
  const host = req.headers.host;
  if (typeof host === "string") req.headers.host = host.toLowerCase();
}
