export interface InterruptHold {
  /** Người dùng đã bấm Ctrl+C (hoặc đóng cửa sổ) từ lúc giữ. */
  interrupted(): boolean;
  release(): void;
}

/** Port: giữ Ctrl+C trong đoạn mà dừng giữa chừng sẽ để app nằm im (183). Người gọi tự kiểm `interrupted` giữa các bước. */
export interface InterruptGuard {
  hold(): InterruptHold;
}
