import { describe, expect, it } from "vitest";
import { openIssueErrorCopy, toErrorCode, type OpenIssueErrorCode } from "./open-issue-error.ts";

const flat = (parts: readonly { text: string }[]) => parts.map((p) => p.text).join("");

describe("toErrorCode", () => {
  it("giữ mã đã biết, còn lại là unknown", () => {
    for (const c of ["invalid_url", "wrong_host", "not_issue_url", "issue_not_found", "issue_not_on_board", "github_failed"]) expect(toErrorCode(c)).toBe(c);
    for (const c of ["invalid_input", "lạ", undefined, 5]) expect(toErrorCode(c)).toBe("unknown");
  });
});

describe("openIssueErrorCopy", () => {
  const cases: Array<[OpenIssueErrorCode, string, string]> = [
    ["invalid_url", "URL không hợp lệ.", "Dán đầy đủ link issue, dạng https://<máy chủ GitHub>/<owner>/<repo>/issues/<số>."],
    ["wrong_host", "URL không thuộc máy chủ GitHub app đang theo dõi.", "App chỉ mở issue trên máy chủ đã cấu hình trong GH_HOST. Kiểm tra lại tên máy chủ trong link."],
    ["not_issue_url", "Đây không phải link issue.", "Link cần có dạng …/<owner>/<repo>/issues/<số>. Link pull request hay trang repo không mở được."],
    ["issue_not_found", "Không tìm thấy issue trên GitHub.", "Issue không tồn tại, bạn không có quyền xem, hoặc số này là pull request."],
    ["issue_not_on_board", "Issue không nằm trên board đang theo dõi.", "App chỉ mở issue có trên board. Nếu issue vừa được thêm vào board, chờ chu kỳ poll sau rồi thử lại."],
    ["network", "Không gửi được yêu cầu.", "App không phản hồi. Kiểm tra app còn đang chạy rồi thử lại."],
    ["unknown", "Không mở được issue.", "Lỗi không rõ. Thử lại; nếu vẫn lỗi, xem log của app."],
  ];
  it.each(cases)("%s", (code, title, hint) => {
    const copy = openIssueErrorCopy(code, undefined, "ghes.example");
    expect(copy.title).toBe(title);
    expect(flat(copy.hint)).toBe(hint);
  });

  it("github_failed: tiêu đề + câu theo reason", () => {
    const copy = openIssueErrorCopy("github_failed", "not_authenticated", "ghes.example");
    expect(copy.title).toBe("Không lấy được issue từ GitHub.");
    expect(copy.hint).toContainEqual({ text: "gh auth login --hostname ghes.example", code: true });
    expect(flat(copy.hint)).toBe("gh chưa đăng nhập vào máy chủ GitHub. Chạy gh auth login --hostname ghes.example rồi thử lại.");
  });
});
