/** Giải nghĩa `LastTaskResult` của Task Scheduler. Bảng phản chiếu `describeTaskResult` của `scripts/diagnose/checks.mjs` (không import được: ngoài rootDir), thêm mã thoát 1/2/3/4 của app và launcher (020a). */
const KNOWN: Readonly<Record<number, string>> = {
  0: "đã chạy xong",
  1: "app thoát mã 1 (already_running, port_in_use, lỗi lưu trữ hoặc crash; xem service.log)",
  2: "lỗi cấu hình (xem service.log)",
  3: "launcher không chạy được release (xem service.log)",
  4: "không thấy node.exe, cài lại (pnpm service install sau khi gỡ)",
  0x41301: "vẫn đang chạy (quá hạn chờ)",
  0x41303: "chưa chạy lần nào (task không được khởi động)",
  0x41306: "bị dừng giữa chừng",
  0x8007010b: "thư mục làm việc không hợp lệ",
  0x80070002: "không tìm thấy file chạy (node.exe/script)",
  0x80070005: "bị từ chối quyền (Access denied)",
  0x80070569: "user không có quyền logon cho task (GPO)",
};

/** macOS (179): mã thoát do launchd báo. */
const KNOWN_DARWIN: Readonly<Record<number, string>> = {
  0: KNOWN[0]!,
  1: KNOWN[1]!,
  2: KNOWN[2]!,
  3: KNOWN[3]!,
  0x4e: "launchd không chạy được node (đường dẫn node đã đổi): cài lại",
};

/** `code` có thể âm (HRESULT đọc kiểu int32) hoặc chuỗi số. Trả `<hex>:<giải nghĩa>`, ví dụ `0x41301:vẫn…` (khớp dòng `status`, AC-18). */
export function describeLastResult(code: number | string | null | undefined, platform = "win32"): string {
  const n = code === null || code === undefined || String(code).trim() === "" ? NaN : Number(code);
  if (!Number.isFinite(n)) return "unknown:không đọc được";
  const u = n >>> 0;
  return `0x${u.toString(16)}:${(platform === "darwin" ? KNOWN_DARWIN : KNOWN)[u] ?? "mã lạ"}`;
}
