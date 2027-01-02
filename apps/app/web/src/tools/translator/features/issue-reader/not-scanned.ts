import { formatClockTime } from "../../../../shared/lib/format-time.ts";
import { scanDayTime } from "../../shared/board-scan.ts";

export const LOAD_NEW_LABEL = "Tải nội dung mới";
export const LOADING_NEW_LABEL = "Đang tải…";
export const LOAD_NEW_ERROR = "Không tải được từ GitHub, nội dung bên dưới vẫn là bản cũ. Hãy thử lại sau ít phút.";

export interface NotScannedText {
  readonly title: string;
  readonly body: string;
}

/**
 * Hộp của issue không còn board nào đang quét (018 AC-15). `loadedAt`: lúc "Tải nội dung mới" thành công trong lượt xem này
 * (API không lưu mốc, mở lại trang thì về câu "có thể đã cũ").
 */
export function notScannedText(since: string, loadedAt: string | null, ghUpdatedAt: string, now: Date = new Date()): NotScannedText {
  if (loadedAt !== null) {
    return {
      title: `Đã tải nội dung mới nhất từ GitHub lúc ${formatClockTime(loadedAt)}`,
      body: "Board của issue này vẫn tạm dừng quét, nên thay đổi sau lúc này không tự về.",
    };
  }
  // GitHub ghi issue đổi sau lúc dừng mà app đã có bản đó: đã có người tải nội dung mới hơn.
  const rest =
    Date.parse(ghUpdatedAt) > Date.parse(since)
      ? "Nội dung đã được tải lại sau đó, nhưng thay đổi mới hơn thì chưa tự về."
      : "Nội dung và trạng thái đóng, mở là của lúc đó.";
  return { title: "Nội dung có thể đã cũ", body: `Board của issue này tạm dừng quét từ ${scanDayTime(since, now)}. ${rest}` };
}
