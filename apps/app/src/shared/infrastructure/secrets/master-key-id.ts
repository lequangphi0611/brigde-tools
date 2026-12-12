import { createHash } from "node:crypto";

/** `keyId` = 8 hex đầu sha256 của khoá chủ (không lộ khoá). */
export function masterKeyIdOf(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex").slice(0, 8);
}
