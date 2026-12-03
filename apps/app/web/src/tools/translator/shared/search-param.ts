import { z } from "zod";

/** Độ dài tối đa của từ khoá tìm issue (khớp giới hạn của API, spec 010 Q-1). */
export const SEARCH_MAX_LENGTH = 200;

/**
 * Search param `q`: TanStack Router đọc `?q=12` thành số 12 (JSON.parse từng giá trị), nên nhận cả số lẫn chuỗi rồi đổi về chuỗi.
 * Quá 200 ký tự → cắt; giá trị lạ → bỏ.
 */
export const searchTextParam = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).slice(0, SEARCH_MAX_LENGTH))
  .optional()
  .catch(undefined);

/** Từ khoá đã cắt khoảng trắng hai đầu; rỗng → `undefined` (không ghi lên URL, không gửi lên API). */
export const normalizeSearchText = (raw: string | undefined): string | undefined => {
  const t = raw?.trim();
  return t ? t : undefined;
};
