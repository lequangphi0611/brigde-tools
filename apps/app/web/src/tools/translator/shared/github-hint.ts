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

/** Tên máy chủ trong URL người dùng nhập (server đã kiểm khớp `GH_HOST` trước khi báo `github_failed`); không đọc được thì giữ chữ `GH_HOST`. */
export function hostOfUrl(text: string): string {
  try {
    return new URL(text.trim()).host || "GH_HOST";
  } catch {
    return "GH_HOST";
  }
}
