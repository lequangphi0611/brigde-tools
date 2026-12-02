/** Nhãn nút Dịch ngay (N = số nội dung cần dịch). */
export const translateNowLabel = (count: number): string => `Dịch ngay (${count})`;

/** Nút chỉ hiện khi còn nội dung cần dịch (kể cả issue đã đóng và chế độ "Chỉ tiếng Việt"). */
export const showTranslateNow = (count: number): boolean => count > 0;

/** Câu báo sau khi gửi yêu cầu. */
export const translateNowDoneText = (queued: number): string =>
  queued > 0 ? `Đã đưa ${queued} nội dung vào hàng đợi dịch.` : "Không còn nội dung nào cần dịch.";

export const TRANSLATE_NOW_ERROR_TEXT = "Không gửi được yêu cầu dịch. Kiểm tra app còn đang chạy rồi thử lại.";
export const TRANSLATE_NOW_CLOSED_NOTE = "Nút “Dịch ngay” vẫn dịch được nội dung app đang lưu.";

/** Lần gửi đã xong: `baselineCount` là số nội dung cần dịch ngay sau khi tải lại dữ liệu. */
export interface TranslateNowDone {
  readonly queued: number;
  readonly baselineCount: number;
}

/** Câu "đã gửi" hiện tới khi số nội dung cần dịch đổi (vd. job lỗi làm nút hiện lại). */
export const isDoneVisible = (done: TranslateNowDone | null, count: number): boolean => done !== null && done.baselineCount === count;
