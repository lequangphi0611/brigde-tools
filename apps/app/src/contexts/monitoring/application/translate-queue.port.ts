/** Board không ai mở (228) đang có bao nhiêu job chờ dịch. */
export interface IdleBoardWaiting {
  readonly seq: number;
  readonly title: string | null;
  readonly idleDays: number;
  readonly waiting: number;
}

/** Hàng đợi dịch ngay lúc này (226). */
export interface TranslateQueueNow {
  readonly paused: boolean;
  /** Job chạy được mà chưa tới lượt. */
  readonly waiting: number;
  /** Job đang hẹn giờ thử lại. */
  readonly later: number;
  /** Job đã hết lượt thử, chờ admin. */
  readonly failed: number;
  /** Trong `failed`, số job hỏng vì key AI riêng của người yêu cầu bị từ chối hoặc hết hạn mức: việc của họ, admin không làm gì được. */
  readonly failedOwnKey: number;
  /** Job `waiting` chờ lâu nhất đã chờ bao lâu, không gồm lúc app tắt, máy ngủ hay tạm dừng; `null` khi không có, hoặc hàng đợi đang tạm dừng. */
  readonly longestWaitMs: number | null;
  /** (228) Trong `waiting`, job của issue mà mọi board đang theo dõi của nó đều không ai mở; mỗi job tính cho một board. */
  readonly idleBoards: readonly IdleBoardWaiting[];
}

/** Port: hỏi hàng đợi dịch (226). Composition root cài bằng worker của translator (context không import tool, luật L20). Đồng bộ, chỉ đọc; gọi ngoài `UnitOfWork.run`. */
export interface TranslateQueue {
  now(): TranslateQueueNow;
}
