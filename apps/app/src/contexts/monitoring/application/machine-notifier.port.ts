/** Thông báo hiện trên máy chạy app (227). Chữ tiếng Việt, không có tên người. */
export interface MachineNotice {
  readonly title: string;
  readonly body: string;
  /** Trang mở ra khi bấm, bắt đầu bằng `/`. */
  readonly path: string;
}

/** `unsupported`: máy này không có cách hiện thông báo, thử lại cũng vô ích. `reason` là mã `snake_case`. */
export type NoticeResult = { readonly kind: "shown" } | { readonly kind: "unsupported" } | { readonly kind: "failed"; readonly reason: string };

/** Port: hiện một thông báo trên máy chạy app (227). Composition root nối sang bộ gửi có sẵn, nên không gắn với hệ điều hành nào. Không ném. */
export interface MachineNotifier {
  show(notice: MachineNotice): Promise<NoticeResult>;
}
