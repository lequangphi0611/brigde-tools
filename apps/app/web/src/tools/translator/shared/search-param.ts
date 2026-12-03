import { z } from "zod";

/** Độ dài tối đa của từ khoá tìm issue (khớp giới hạn của API, spec 010 Q-1). */
export const SEARCH_MAX_LENGTH = 200;

/**
 * Search param `q`: TanStack Router đọc `?q=12` thành số 12 (JSON.parse từng giá trị), nên nhận cả số lẫn chuỗi rồi đổi về chuỗi.
 * Quá 200 đơn vị UTF-16 → cắt; giá trị lạ → bỏ.
 */
/** Cắt ≤ 200 đơn vị UTF-16 (server đếm kiểu đó), không cắt đôi cặp surrogate. */
export const clampSearchText = (v: string): string => {
  if (v.length <= SEARCH_MAX_LENGTH) return v;
  const last = v.charCodeAt(SEARCH_MAX_LENGTH - 1);
  return v.slice(0, last >= 0xd800 && last <= 0xdbff ? SEARCH_MAX_LENGTH - 1 : SEARCH_MAX_LENGTH);
};

export const searchTextParam = z
  .union([z.string(), z.number()])
  .transform((v) => clampSearchText(String(v)))
  .optional()
  .catch(undefined);

/** Từ khoá đã cắt khoảng trắng hai đầu; rỗng → `undefined` (không ghi lên URL, không gửi lên API). */
export const normalizeSearchText = (raw: string | undefined): string | undefined => {
  const t = raw?.trim();
  return t ? t : undefined;
};

/**
 * Search param `issue` (027): id issue đang mở trong panel, 1–200 ký tự. TanStack đọc `?issue=123` thành số nên nhận cả số;
 * rỗng, quá dài hoặc kiểu lạ → bỏ (không mở panel).
 */
export const issueParam = z
  .union([z.string(), z.number()])
  .transform((v) => {
    const s = String(v);
    return s.length >= 1 && s.length <= 200 ? s : undefined;
  })
  .optional()
  .catch(undefined);
