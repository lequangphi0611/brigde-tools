/** Mã lỗi hiển thị ở `open-issue-url-error` (`data-error-code`). */
export type OpenIssueErrorCode =
  | "invalid_url"
  | "wrong_host"
  | "not_issue_url"
  | "issue_not_found"
  | "issue_not_on_board"
  | "github_failed"
  | "network"
  | "unknown";

/** Một đoạn của câu giải thích; `code` render bằng `<code>`. */
export interface TextPart {
  readonly text: string;
  readonly code?: true;
}

export interface OpenIssueErrorCopy {
  readonly title: string;
  readonly hint: readonly TextPart[];
}

const KNOWN_CODES: readonly OpenIssueErrorCode[] = ["invalid_url", "wrong_host", "not_issue_url", "issue_not_found", "issue_not_on_board", "github_failed"];

/** Mã lỗi của server (`error`) → mã hiển thị. Mã lạ, `invalid_input`, 5xx → `unknown`. */
export function toErrorCode(serverError: unknown): OpenIssueErrorCode {
  return KNOWN_CODES.find((c) => c === serverError) ?? "unknown";
}

/** Cắt chuỗi theo dấu huyền: đoạn nằm giữa hai dấu ` là `code`. */
export function splitCode(text: string): TextPart[] {
  return text.split("`").flatMap((part, i): TextPart[] => (part === "" ? [] : i % 2 === 1 ? [{ text: part, code: true }] : [{ text: part }]));
}

const UNKNOWN_HINT = "Lỗi không rõ. Thử lại; nếu vẫn lỗi, xem log của app.";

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

/** Tiêu đề + câu giải thích của từng mã lỗi (copy đã chốt ở GATE 2, mục UI của spec 011). */
export function openIssueErrorCopy(code: OpenIssueErrorCode, reason: string | undefined, host: string): OpenIssueErrorCopy {
  switch (code) {
    case "invalid_url":
      return { title: "URL không hợp lệ.", hint: splitCode("Dán đầy đủ link issue, dạng https://<máy chủ GitHub>/<owner>/<repo>/issues/<số>.") };
    case "wrong_host":
      return {
        title: "URL không thuộc máy chủ GitHub app đang theo dõi.",
        hint: splitCode("App chỉ mở issue trên máy chủ đã cấu hình trong GH_HOST. Kiểm tra lại tên máy chủ trong link."),
      };
    case "not_issue_url":
      return {
        title: "Đây không phải link issue.",
        hint: splitCode("Link cần có dạng …/<owner>/<repo>/issues/<số>. Link pull request hay trang repo không mở được."),
      };
    case "issue_not_found":
      return { title: "Không tìm thấy issue trên GitHub.", hint: splitCode("Issue không tồn tại, bạn không có quyền xem, hoặc số này là pull request.") };
    case "issue_not_on_board":
      return {
        title: "Issue không nằm trên board đang theo dõi.",
        hint: splitCode("App chỉ mở issue có trên board. Nếu issue vừa được thêm vào board, chờ chu kỳ poll sau rồi thử lại."),
      };
    case "github_failed":
      return { title: "Không lấy được issue từ GitHub.", hint: splitCode(githubReasonHint(reason, host)) };
    case "network":
      return { title: "Không gửi được yêu cầu.", hint: splitCode("App không phản hồi. Kiểm tra app còn đang chạy rồi thử lại.") };
    case "unknown":
      return { title: "Không mở được issue.", hint: splitCode(UNKNOWN_HINT) };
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
