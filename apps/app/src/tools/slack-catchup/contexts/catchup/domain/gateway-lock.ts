/**
 * Khoá gateway (146, ADR-0062): nội dung Slack chỉ đi tới gateway AI mà admin đã xác nhận. Thuần: so dấu vân base URL đã xác nhận với
 * dấu vân base URL của chính credential sắp dùng. Dấu vân = 8 hex đầu sha256 của base URL đã chuẩn hoá, đúng giá trị trang Cài đặt AI
 * và `ai-check` đang hiện (067), nên admin đối chiếu được bằng mắt. Composition root tính dấu vân; tool chỉ so.
 */
declare const gatewayFingerprintBrand: unique symbol;
export type GatewayFingerprint = string & { readonly [gatewayFingerprintBrand]: true };

const FINGERPRINT = /^[0-9a-f]{8}$/;

/** Dạng đúng 8 hex thường; sai dạng (kể cả chữ hoa, khoảng trắng) → `null`. */
export function parseGatewayFingerprint(text: string): GatewayFingerprint | null {
  return FINGERPRINT.test(text) ? (text as GatewayFingerprint) : null;
}

export type GatewayLockFailure = "gateway_not_confirmed" | "gateway_changed";
export type GatewayLockVerdict = { readonly ok: true } | { readonly ok: false; readonly reason: GatewayLockFailure };

/**
 * `confirmed` = dấu vân admin đã xác nhận (chưa có hoặc sai dạng → chưa xác nhận); `current` = dấu vân base URL của credential sắp dùng
 * (sai dạng → coi như lệch). Chỉ khớp đúng từng ký tự mới cho gọi.
 */
export function gatewayLockVerdict(confirmed: string | null, current: string): GatewayLockVerdict {
  const c = confirmed === null ? null : parseGatewayFingerprint(confirmed);
  if (c === null) return { ok: false, reason: "gateway_not_confirmed" };
  const now = parseGatewayFingerprint(current);
  if (now === null || now !== c) return { ok: false, reason: "gateway_changed" };
  return { ok: true };
}
