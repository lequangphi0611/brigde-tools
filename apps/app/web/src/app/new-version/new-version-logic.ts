/**
 * Logic thuần của Gợi ý bản mới (129, ADR-0059 "Quyết định (129)").
 * - Phiên bản server = `build.version` (chuỗi khác rỗng) của `GET /api/health`; sai hình = lần kiểm hỏng (`null`), bỏ qua như lỗi mạng (D-1).
 * - Mốc phiên bản của tab = phiên bản của lần kiểm thành công đầu tiên trong một lần tải trang; không bao giờ đổi sau đó (D-2).
 * - Gợi ý hiện ⇔ có mốc và lần kiểm thành công gần nhất trả phiên bản khác mốc (so chuỗi chính xác, không diễn giải, không so `commit`) (D-3).
 */

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** `build.version` của thân `GET /api/health`, hoặc `null` khi thân sai hình (lần kiểm hỏng). */
export function parseServerVersion(json: unknown): string | null {
  if (!isObject(json) || !isObject(json.build)) return null;
  const { version } = json.build;
  return typeof version === "string" && version !== "" ? version : null;
}

/** Mốc sau một lần kiểm: chưa có mốc thì lấy phiên bản của lần thành công này; lần hỏng (`null`) không đặt mốc. */
export function nextBaseline(baseline: string | null, latest: string | null): string | null {
  return baseline ?? latest;
}

/** Có bản mới: đã có mốc, đã có lần kiểm thành công, và hai chuỗi khác nhau. */
export function newVersionAvailable(baseline: string | null, latest: string | null): boolean {
  return baseline !== null && latest !== null && baseline !== latest;
}
