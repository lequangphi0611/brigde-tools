import { gatewayLockVerdict, parseGatewayFingerprint, type GatewayFingerprint } from "./gateway-lock.ts";

/** Xác nhận gateway (173, ADR-0071): admin cho phép gateway có dấu vân này nhận nội dung Slack. Thuần. */
export interface GatewayConfirmation {
  readonly fingerprint: GatewayFingerprint;
  readonly confirmedAt: string;
  readonly confirmedBy: number;
}

export type GatewayStatus = "no_gateway" | "not_confirmed" | "changed" | "confirmed";

/** Trạng thái cho admin xem, cùng luật với khoá gateway lúc gọi AI (`gatewayLockVerdict`). `current` `null` = chưa có base URL dùng được. */
export function gatewayStatusOf(confirmed: GatewayConfirmation | null, current: string | null): GatewayStatus {
  if (current === null) return "no_gateway";
  const verdict = gatewayLockVerdict(confirmed?.fingerprint ?? null, current);
  if (verdict.ok) return "confirmed";
  return verdict.reason === "gateway_changed" ? "changed" : "not_confirmed";
}

export const encodeGatewayConfirmation = (c: GatewayConfirmation): string =>
  JSON.stringify({ fingerprint: c.fingerprint, confirmedAt: c.confirmedAt, confirmedBy: c.confirmedBy });

/** Đọc giá trị đã lưu; vắng hay hỏng → `null` (coi như chưa xác nhận: không gửi nội dung Slack). */
export function decodeGatewayConfirmation(raw: string | null): GatewayConfirmation | null {
  if (raw === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const { fingerprint, confirmedAt, confirmedBy } = value as Record<string, unknown>;
  const parsed = typeof fingerprint === "string" ? parseGatewayFingerprint(fingerprint) : null;
  if (parsed === null || typeof confirmedAt !== "string" || typeof confirmedBy !== "number") return null;
  return { fingerprint: parsed, confirmedAt, confirmedBy };
}
