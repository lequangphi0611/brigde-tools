import type { JiraPat } from "../../../shared/ports/jira-gateway.port.ts";

export type ParsedJiraPat = { readonly ok: true; readonly token: JiraPat } | { readonly ok: false };

const PAT = /^[\x21-\x7e]{8,512}$/;
/** Độ dài tối thiểu để dạng che có 4 ký tự cuối (089 D-1, như 067). */
const MASK_TAIL_MIN_LENGTH = 16;

/**
 * Kiểm Jira PAT (089 D-1): bỏ khoảng trắng đầu/cuối; 8–512 ký tự ASCII nhìn thấy (0x21–0x7E): không khoảng trắng, không CR/LF,
 * không ký tự ngoài ASCII. Cùng luật token AI (067), không đoán định dạng PAT của Jira. Thuần; không bao giờ đưa token vào lỗi.
 */
export function parseJiraPat(raw: string): ParsedJiraPat {
  const t = raw.trim();
  return PAT.test(t) ? { ok: true, token: t as JiraPat } : { ok: false };
}

/** Dạng che (089 D-1): `…` + 4 ký tự cuối khi token ≥ 16 ký tự, ngắn hơn chỉ `…`. Lưu rõ ở cột `token_hint`. */
export function maskJiraPat(token: JiraPat): string {
  return `…${token.length >= MASK_TAIL_MIN_LENGTH ? token.slice(-4) : ""}`;
}
