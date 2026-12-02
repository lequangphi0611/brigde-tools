/** Port: thông báo cho người dùng. Thật = toast Windows; fake = ghi lại để e2e assert. */
export interface Toast {
  readonly title: string;
  readonly body: string;
  readonly openUrl: string;
}

export type ToastFailureReason = "unsupported_platform" | "not_found" | "timeout" | "process_failed" | "bad_toast";

/** Lỗi gửi toast (007, ADR-0016). Chỉ mang mã và exit code, không chứa nội dung toast, stderr hay đường dẫn. */
export class ToastFailure extends Error {
  constructor(
    readonly reason: ToastFailureReason,
    readonly exitCode?: number,
  ) {
    super(reason);
    this.name = "ToastFailure";
  }
}

export interface Notifier {
  /** Thất bại ném `ToastFailure`. */
  notify(toast: Toast): Promise<void>;
}
