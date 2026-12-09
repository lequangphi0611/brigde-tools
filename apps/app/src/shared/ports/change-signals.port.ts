/**
 * Chủ đề thay đổi (052, ADR-0037): chuỗi `<tool>.<tên>` (vd `translator.issues`), chỉ là tên, không bao giờ mang dữ liệu.
 * Mỗi tool khai báo chủ đề của mình ở composition root; kernel không biết tên chủ đề của tool.
 */
export type ChangeTopic = string;

/** Giới hạn người nhận của một tín hiệu: chỉ các kết nối đẩy của người dùng này. */
export interface SignalTarget {
  readonly userId: number;
}

/**
 * Port: báo cho UI biết "cái gì vừa đổi" (052). Đồng bộ, chỉ ghi nhận vào bộ nhớ, không I/O, nên gọi được trong
 * transaction và trong handler của bus (ADR-0011). Không idempotent theo nghĩa chặt: nhiều lần gọi được gộp thành một
 * message cho mỗi kết nối. Chủ đề chưa đăng ký bị bỏ qua. `target` vắng → mọi kết nối đủ điều kiện nhận theo người nhận của chủ đề.
 */
export interface ChangeSignals {
  signal(topics: readonly ChangeTopic[], target?: SignalTarget): void;
}

/** Bản không làm gì (test, nhánh không có trạm đẩy). */
export const noChangeSignals: ChangeSignals = { signal: () => {} };
