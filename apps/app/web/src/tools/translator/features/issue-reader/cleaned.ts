/** Chữ và luật của issue đã dọn nội dung (230, mục UI). Thuần. */
import { formatDateTime } from "../../../../shared/lib/format-time.ts";

export const CLEANED_COPY = {
  closed: "Đã đóng",
  body: "Issue này đóng đã lâu nên app chỉ giữ tiêu đề và link. Bấm Tải lại để lấy mô tả và bình luận từ GitHub.",
  reload: "Tải lại",
  reloading: "Đang tải…",
  error: "Chưa tải được từ GitHub. Hãy thử lại sau ít phút.",
  unavailableTitle: "Không lấy lại được nội dung",
  unavailableBody: "GitHub không cho đọc issue này nữa: có thể issue đã bị xoá, chuyển sang repo khác, hoặc app mất quyền đọc. App chỉ còn tiêu đề và link.",
  github: "Mở trên GitHub",
} as const;

export const cleanedTitle = (cleanedAt: string): string => `Nội dung đã được dọn ngày ${formatDateTime(cleanedAt).slice(0, 10)}`;

/** Câu sau khi tải lại; câu về bản dịch chỉ khi issue đang đóng và còn nội dung để Dịch ngay. */
export const reloadedText = (closed: boolean, translateCount: number): string =>
  closed && translateCount > 0 ? "Đã tải lại từ GitHub. Bản dịch cũ không còn; cần tiếng Việt thì bấm Dịch ngay." : "Đã tải lại từ GitHub.";
