import type { WhatsNewLoadReport } from "./whats-new-catalog.ts";

/** Tên file trong dòng log: ký tự điều khiển, ký tự định dạng (vd. đảo chiều hai chiều) và khoảng trắng thành `?` để một file luôn là một dòng, một trường. */
const safeFile = (file: string): string => file.replace(/[\s\p{Cc}\p{Cf}]/gu, "?");

/**
 * Dòng `[whats-new]` lúc khởi động (125, D-2): mỗi file lỗi một dòng `BATCH_INVALID file=<tên> fields=<đường dẫn trường,…>`, thư mục
 * không đọc được `DIR_UNREADABLE`, cuối cùng luôn `LOADED published=<n> skipped=<n> invalid=<n>`. Chỉ tên file và đường dẫn trường:
 * không giá trị, không câu chữ của mục, không từ cấm bị bắt. Không có dòng nào khi lấy hay đánh dấu đợt.
 */
export function whatsNewLoadLines(report: WhatsNewLoadReport): string[] {
  return [
    ...report.invalid.map((f) => `[whats-new] BATCH_INVALID file=${safeFile(f.file)} fields=${f.fields.join(",")}`),
    ...(report.unreadable ? ["[whats-new] DIR_UNREADABLE"] : []),
    `[whats-new] LOADED published=${report.published} skipped=${report.skipped} invalid=${report.invalid.length}`,
  ];
}
