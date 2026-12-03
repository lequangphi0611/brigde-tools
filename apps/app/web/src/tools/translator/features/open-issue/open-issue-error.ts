import { githubReasonHint, splitCode, type TextPart } from "../../shared/github-hint.ts";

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

export interface OpenIssueErrorCopy {
  readonly title: string;
  readonly hint: readonly TextPart[];
}

const KNOWN_CODES: readonly OpenIssueErrorCode[] = ["invalid_url", "wrong_host", "not_issue_url", "issue_not_found", "issue_not_on_board", "github_failed"];

/** Mã lỗi của server (`error`) → mã hiển thị. Mã lạ, `invalid_input`, 5xx → `unknown`. */
export function toErrorCode(serverError: unknown): OpenIssueErrorCode {
  return KNOWN_CODES.find((c) => c === serverError) ?? "unknown";
}

const UNKNOWN_HINT = "Lỗi không rõ. Thử lại; nếu vẫn lỗi, xem log của app.";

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
