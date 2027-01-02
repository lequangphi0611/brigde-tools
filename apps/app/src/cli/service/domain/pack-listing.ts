/** Hai danh sách in ra trước khi hỏi xác nhận đóng gói (183, AC-2). Thuần; không đường dẫn, không giá trị biến, không tên máy chủ. */

export interface PackInventory {
  readonly releaseId: string;
  readonly sourceFiles: number;
  /** Gồm cả WAL chưa gộp. */
  readonly databaseBytes: number;
  readonly masterKey: "included" | "absent" | "invalid";
  readonly claudeConfig: "included" | "absent";
  /** `missing` = cấu hình có trỏ tới mà không thấy file; `none` = cấu hình không trỏ tới file nào. */
  readonly claudeSettings: "included" | "missing" | "none";
  readonly appLogs: LogSummary;
  readonly serviceLogs: LogSummary;
  /** Tên các biến CA/proxy đang đặt trên máy này. */
  readonly networkEnv: readonly string[];
}

export interface LogSummary {
  readonly files: number;
  readonly bytes: number;
}

const ABSENT = "không có trên máy này";

export function formatSize(bytes: number): string {
  const kb = bytes / 1024;
  return kb < 1024 ? `${Math.ceil(kb)} KB` : `${(kb / 1024).toFixed(1)} MB`;
}

const logs = ({ files, bytes }: LogSummary): string => (files === 0 ? ABSENT : `${files} file, ${formatSize(bytes)}`);

export function packListing(i: PackInventory): string[] {
  const masterKey = {
    included: "có",
    absent: ABSENT,
    invalid: "KHÔNG mang theo vì file khoá trên máy này hỏng hoặc không đọc được; key AI và token Jira phải nhập lại trên máy mới",
  }[i.masterKey];
  const settings = { included: "có", missing: "KHÔNG mang theo vì không thấy file mà cấu hình trỏ tới", none: ABSENT }[i.claudeSettings];
  return [
    "Có trong gói (mã hoá bằng mật khẩu, trừ mã nguồn):",
    `  - mã nguồn bản đang chạy ${i.releaseId}, để rõ: ${i.sourceFiles} file`,
    `  - dữ liệu app.db (tài khoản, bản dịch, Todo, key và token đã lưu): ${formatSize(i.databaseBytes)}`,
    `  - khoá mở các key và token đó: ${masterKey}`,
    "  - config.json, cổng, máy chủ GitHub: có",
    `  - cấu hình Claude CLI: ${i.claudeConfig === "included" ? "có" : ABSENT}`,
    `  - file settings của Claude CLI: ${settings}`,
    `  - log của app: ${logs(i.appLogs)}`,
    `  - log của bản cài: ${logs(i.serviceLogs)}`,
    "Không có trong gói:",
    "  - đăng nhập gh: đăng nhập sẵn trên máy mới",
    "  - đăng nhập Claude CLI: đăng nhập trên máy mới nếu còn dùng",
    `  - biến CA/proxy và file CA: ${i.networkEnv.length === 0 ? "máy này không đặt biến nào" : `máy này đang đặt ${i.networkEnv.join(", ")}; đặt lại trên máy mới trước khi chạy lệnh cài`}`,
    "  - node_modules, bản build: máy mới tự cài và build",
    "  - bản sao lưu DB cũ (backups), các bản cài cũ: còn trên máy này; muốn giữ thì chép riêng",
  ];
}
