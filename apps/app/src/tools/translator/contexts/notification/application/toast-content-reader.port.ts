/**
 * Port của Notification: đọc dữ liệu hiển thị của toast lúc gửi (ADR-0016). Adapter bọc phương thức đọc của
 * Tracking và Translation (`infrastructure/issue-toast-content-reader.ts`). Đồng bộ.
 */
export interface ToastContent {
  /** Title tiếng Việt hiện hành (`stale` vẫn dùng); null nếu chưa có bản dịch. */
  readonly titleVi: string | null;
  /** Tên project; null nếu chưa biết. */
  readonly projectTitle: string | null;
}

export interface ToastContentReader {
  /** `undefined` nếu issue không còn. */
  read(projectId: string, issueId: string): ToastContent | undefined;
}
