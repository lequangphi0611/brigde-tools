/** Một đoạn của câu giải thích; `code` render bằng `<code>`. */
export interface TextPart {
  readonly text: string;
  readonly code?: true;
}

/** Cắt chuỗi theo dấu huyền: đoạn nằm giữa hai dấu ` là `code`. */
export function splitCode(text: string): TextPart[] {
  return text.split("`").flatMap((part, i): TextPart[] => (part === "" ? [] : i % 2 === 1 ? [{ text: part, code: true }] : [{ text: part }]));
}

/** Câu giải thích theo `reason` của `github_failed`. `host` là tên máy chủ GitHub (lấy từ URL người dùng nhập). */
export function githubReasonHint(reason: string | undefined, host: string): string {
  switch (reason) {
    case "not_authenticated":
      return `\`gh\` chưa đăng nhập vào máy chủ GitHub. Chạy \`gh auth login --hostname ${host}\` rồi thử lại.`;
    case "scope_missing":
      return `Token của \`gh\` thiếu quyền. Chạy \`gh auth refresh -s read:project --hostname ${host}\` rồi thử lại.`;
    case "gh_not_found":
      return "Không tìm thấy lệnh `gh` trên máy. Cài GitHub CLI, đăng nhập rồi khởi động lại app.";
    case "network":
      return "Không kết nối được tới máy chủ GitHub. Kiểm tra mạng hoặc VPN rồi thử lại.";
    case "timeout":
      return "GitHub phản hồi quá lâu. Thử lại sau ít phút.";
    case "process_failed":
      return "Lệnh `gh` bị lỗi. Thử lại; nếu vẫn lỗi, chạy `pnpm diagnose` để kiểm tra.";
    case "bad_output":
      return "Không đọc được kết quả từ `gh`. Thử lại; nếu vẫn lỗi, chạy `pnpm diagnose` để kiểm tra.";
    default:
      return "Lỗi không rõ. Thử lại; nếu vẫn lỗi, chạy `pnpm diagnose` để kiểm tra.";
  }
}

/** Vai trò người xem để chọn biến thể copy (117): `admin` giữ câu có lệnh vận hành; `member` (cả khi chưa biết phiên) không có lệnh. */
export type CopyRole = "admin" | "member";

/** `useIsAdmin()` → vai trò của copy: chưa biết phiên coi như member (câu "báo admin" an toàn cho cả hai). */
export const copyRoleOf = (isAdmin: boolean): CopyRole => (isAdmin ? "admin" : "member");

/**
 * Câu giải thích theo `reason` của `github_failed` cho member (117, UI-4): nói lỗi nằm ở máy chạy app rồi việc member làm được.
 * Không lệnh `gh …`/`pnpm …`, không biến môi trường, không tên máy chủ, không dấu huyền (không đoạn `code`).
 */
export function githubReasonHintMember(reason: string | undefined): string {
  switch (reason) {
    case "not_authenticated":
      return "GitHub CLI trên máy chạy app chưa đăng nhập. Báo admin.";
    case "scope_missing":
      return "Token của GitHub CLI trên máy chạy app thiếu quyền. Báo admin.";
    case "gh_not_found":
      return "Máy chạy app chưa cài GitHub CLI. Báo admin.";
    case "network":
      return "Máy chạy app không kết nối được tới máy chủ GitHub. Thử lại sau ít phút; nếu vẫn lỗi, báo admin.";
    case "timeout":
      return "GitHub phản hồi quá lâu. Thử lại sau ít phút; nếu vẫn lỗi, báo admin.";
    case "process_failed":
      return "GitHub CLI trên máy chạy app bị lỗi. Thử lại; nếu vẫn lỗi, báo admin.";
    case "bad_output":
      return "App không đọc được kết quả từ GitHub CLI. Thử lại; nếu vẫn lỗi, báo admin.";
    default:
      return MEMBER_UNKNOWN_HINT;
  }
}

/** Câu "lỗi không rõ" của member (117 GATE 2 điểm 2): member không xem được log của app. */
export const MEMBER_UNKNOWN_HINT = "Lỗi không rõ. Thử lại; nếu vẫn lỗi, báo admin.";

/** Tên máy chủ trong URL người dùng nhập (server đã kiểm khớp `GH_HOST` trước khi báo `github_failed`); không đọc được thì giữ chữ `GH_HOST`. */
export function hostOfUrl(text: string): string {
  try {
    return new URL(text.trim()).host || "GH_HOST";
  } catch {
    return "GH_HOST";
  }
}
