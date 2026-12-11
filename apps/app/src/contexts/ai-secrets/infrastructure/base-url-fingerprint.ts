import { createHash } from "node:crypto";

/** Dấu vân base URL (067, D-3): 8 hex đầu sha256 của URL đã chuẩn hoá; bằng `env hash=` của `litellm-check`. Tính lúc đọc, không lưu. */
export function baseUrlFingerprint(normalizedUrl: string): string {
  return createHash("sha256").update(normalizedUrl).digest("hex").slice(0, 8);
}
