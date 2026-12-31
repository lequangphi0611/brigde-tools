/**
 * Loại lỗi của app (221, ADR-0086): `system` app tự hỏng; `external` hệ ngoài (GitHub, Jira, Slack, AI) không trả lời dùng được; `web` trang
 * hỏng ở máy người dùng; `input` người dùng thao tác và bị từ chối, gồm cả hệ ngoài từ chối vì token hay ticket của chính họ.
 */
export type AppErrorKind = "system" | "external" | "web" | "input";

/** Một lỗi được báo. Chỉ mã và id số: không thông điệp lỗi, không nội dung, không tên, không địa chỉ. */
export interface ErrorReport {
  readonly kind: AppErrorKind;
  readonly tool: string;
  /** Mã `snake_case`. Lỗi hệ ngoài luôn là `<hệ ngoài>_failed`: `github_failed`, `jira_failed`, `slack_failed`, `ai_failed`. */
  readonly code: string;
  /** Lý do cụ thể, cũng `snake_case` (vd `timeout`). */
  readonly detail?: string | undefined;
  /** Chỗ xảy ra. Vắng: route của request đang xử lý. Việc chạy nền phải khai, hoặc chạy trong `within` của `createErrorWatch` (tự log, 206). */
  readonly source?: string;
  /** Người gặp lỗi; `null` = không của ai (việc nền của app). Vắng: người gọi của request đang xử lý. Việc chạy nền phải khai. */
  readonly userId?: number | null;
}

/**
 * Port: báo một lỗi vừa xảy ra (221). Chỉ ghi nhận vào bộ nhớ, không I/O, không ném, nên gọi được ở mọi nơi kể cả trong transaction. Dùng cho
 * lỗi không hiện ra ở response của route: response lỗi thì `server/monitoring/` tự đọc.
 */
export interface ErrorReporter {
  report(error: ErrorReport): void;
}

/** Bản không làm gì (test, nhánh không ghi lỗi). */
export const noErrorReporter: ErrorReporter = { report: () => {} };
