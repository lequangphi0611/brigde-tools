/** Dòng `[attention]` (227): thông báo việc nặng trên máy chạy app. Chỉ mã và số đếm. */
export const noticeShownLine = (count: number): string => `[attention] NOTIFIED count=${count}`;
export const noticeFailedLine = (reason: string): string => `[attention] FAIL notice reason=${reason}`;
/** Không đọc được số đo để xét việc nặng; `source` là `measures` (hệ ngoài, ổ đĩa) hoặc `backup`. */
export const checkFailedLine = (source: string): string => `[attention] FAIL check source=${source}`;
