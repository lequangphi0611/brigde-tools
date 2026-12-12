import type { Context } from "hono";

/**
 * Đọc thân JSON của request với trần byte (073; cùng cách `readJsonWithin` của worklog 093): `Content-Length` khai quá trần →
 * từ chối ngay, không đọc; không khai (chunked) thì đọc dần và huỷ luồng khi vượt trần. Quá trần, không đọc được hay JSON hỏng →
 * `undefined` (route trả `400 invalid_input`). Không ném, không log: thân có thể chứa bí mật.
 */
export async function readJsonWithin(c: Context, maxBytes: number): Promise<unknown> {
  const declared = Number(c.req.header("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) return undefined;
  const raw = c.req.raw;
  let text: string;
  if (raw.body === null || raw.bodyUsed) {
    // Thân đã được đọc trước (vd cổng route `bodyOptional`) và cache lại trong Hono, hoặc không có thân.
    const cached = await c.req.text().catch(() => undefined);
    if (cached === undefined || new TextEncoder().encode(cached).byteLength > maxBytes) return undefined;
    text = cached;
  } else {
    const reader = raw.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) {
          await reader.cancel().catch(() => undefined);
          return undefined;
        }
        chunks.push(value);
      }
    } catch {
      return undefined;
    }
    const bytes = new Uint8Array(size);
    let at = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, at);
      at += chunk.byteLength;
    }
    text = new TextDecoder().decode(bytes);
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}
