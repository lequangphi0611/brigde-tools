import { describe, expect, it } from "vitest";
import { githubReasonHint, hostOfUrl, openIssueErrorCopy, splitCode, toErrorCode, type OpenIssueErrorCode } from "./open-issue-error.ts";

const flat = (parts: readonly { text: string }[]) => parts.map((p) => p.text).join("");

describe("toErrorCode", () => {
  it("giữ mã đã biết, còn lại là unknown", () => {
    for (const c of ["invalid_url", "wrong_host", "not_issue_url", "issue_not_found", "issue_not_on_board", "github_failed"]) expect(toErrorCode(c)).toBe(c);
    for (const c of ["invalid_input", "lạ", undefined, 5]) expect(toErrorCode(c)).toBe("unknown");
  });
});

describe("splitCode", () => {
  it("đoạn giữa hai dấu huyền là code", () => {
    expect(splitCode("a `b` c")).toEqual([{ text: "a " }, { text: "b", code: true }, { text: " c" }]);
    expect(splitCode("không có")).toEqual([{ text: "không có" }]);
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

describe("githubReasonHint", () => {
  it("mỗi reason một câu, reason lạ hoặc thiếu dùng câu chung", () => {
    expect(githubReasonHint("scope_missing", "h")).toBe("Token của `gh` thiếu quyền. Chạy `gh auth refresh -s read:project --hostname h` rồi thử lại.");
    expect(githubReasonHint("gh_not_found", "h")).toBe("Không tìm thấy lệnh `gh` trên máy. Cài GitHub CLI, đăng nhập rồi khởi động lại app.");
    expect(githubReasonHint("network", "h")).toBe("Không kết nối được tới máy chủ GitHub. Kiểm tra mạng hoặc VPN rồi thử lại.");
    expect(githubReasonHint("timeout", "h")).toBe("GitHub phản hồi quá lâu. Thử lại sau ít phút.");
    expect(githubReasonHint("process_failed", "h")).toBe("Lệnh `gh` bị lỗi. Thử lại; nếu vẫn lỗi, chạy `pnpm diagnose` để kiểm tra.");
    expect(githubReasonHint("bad_output", "h")).toBe("Không đọc được kết quả từ `gh`. Thử lại; nếu vẫn lỗi, chạy `pnpm diagnose` để kiểm tra.");
    for (const r of ["project_not_found", "projects_v2_unsupported", undefined]) {
      expect(githubReasonHint(r, "h")).toBe("Lỗi không rõ. Thử lại; nếu vẫn lỗi, chạy `pnpm diagnose` để kiểm tra.");
    }
  });
});

describe("hostOfUrl", () => {
  it("lấy host (kèm cổng) từ URL đã nhập, trim; không đọc được thì GH_HOST", () => {
    expect(hostOfUrl("  https://ghes.example/acme/web/issues/1 ")).toBe("ghes.example");
    expect(hostOfUrl("https://ghes.example:8443/a/b/issues/1")).toBe("ghes.example:8443");
    expect(hostOfUrl("abc")).toBe("GH_HOST");
  });
});
