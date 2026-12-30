/** Một lần đọc máy chạy app (222). Số nào hệ điều hành không cho đọc thì là `null`. Dung lượng tính bằng byte. */
export interface MachineReading {
  /** CPU của **cả máy**, phần trăm trung bình từ lần đọc trước. */
  readonly cpuPercent: number | null;
  /** RAM đang dùng của cả máy, và tổng RAM. */
  readonly ramUsedBytes: number;
  readonly ramTotalBytes: number;
  /** RAM của riêng tiến trình app, không gồm Claude CLI. */
  readonly appRamBytes: number;
  /** Ổ chứa dữ liệu của app. */
  readonly diskFreeBytes: number | null;
  readonly diskTotalBytes: number | null;
  /** `app.db` và file ghi tạm đi kèm; `null` khi DB không nằm trên ổ đĩa. */
  readonly dbBytes: number | null;
  /** Lần app đứng lâu nhất từ lần đọc trước (ms): lúc đó mọi request đều phải chờ mà đồng hồ của route không thấy. */
  readonly longestStallMs: number;
}

/** Port: đọc máy chạy app. Đồng bộ, nhanh, không ném; không gắn với hệ điều hành nào. */
export interface MachineProbe {
  read(): MachineReading;
}
