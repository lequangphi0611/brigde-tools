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
    const copy = openIssueErrorCopy(code, undefined, "ghes.example", "admin");
    expect(copy.title).toBe(title);
    expect(flat(copy.hint)).toBe(hint);
  });

  it("github_failed: tiêu đề + câu theo reason", () => {
    const copy = openIssueErrorCopy("github_failed", "not_authenticated", "ghes.example", "admin");
    expect(copy.title).toBe("Không lấy được issue từ GitHub.");
    expect(copy.hint).toContainEqual({ text: "gh auth login --hostname ghes.example", code: true });
    expect(flat(copy.hint)).toBe("gh chưa đăng nhập vào máy chủ GitHub. Chạy gh auth login --hostname ghes.example rồi thử lại.");
  });
});

describe("117 AC-13 openIssueErrorCopy biến thể member", () => {
  const ALL_CODES: OpenIssueErrorCode[] = ["invalid_url", "wrong_host", "not_issue_url", "issue_not_found", "issue_not_on_board", "github_failed", "network", "unknown"];
  const REASONS = ["not_authenticated", "scope_missing", "gh_not_found", "network", "timeout", "process_failed", "bad_output", "la", undefined];
  const noOps = (text: string) => {
    for (const w of ["gh ", "pnpm", "GH_HOST", "ghes.example", "log của app"]) expect(text, w).not.toContain(w);
  };

  it("mọi mã, mọi reason: không lệnh vận hành, không biến môi trường, không tên máy chủ, không đoạn code", () => {
    for (const code of ALL_CODES) {
      for (const reason of REASONS) {
        const c = openIssueErrorCopy(code, reason, "ghes.example", "member");
        expect(c.hint.every((p) => !("code" in p)), `${code} ${reason}`).toBe(true);
        noOps(`${c.title} ${flat(c.hint)}`);
      }
    }
  });

  it("issue_not_on_board, github_failed, wrong_host, unknown: copy member (UI-2, UI-4)", () => {
    const notOnBoard = openIssueErrorCopy("issue_not_on_board", undefined, "h", "member");
    expect(notOnBoard.title).toBe("Issue không nằm trên board bạn được xem.");
    expect(flat(notOnBoard.hint)).toBe(
      "Kiểm tra lại link. Nếu issue vừa được thêm vào board, chờ lần quét sau rồi thử lại. Nếu issue nằm trên board khác, nhờ admin cấp quyền xem board đó.",
    );
    const failed = openIssueErrorCopy("github_failed", "not_authenticated", "h", "member");
    expect(failed.title).toBe("App không lấy được issue từ GitHub.");
    expect(flat(failed.hint)).toBe("GitHub CLI trên máy chạy app chưa đăng nhập. Báo admin.");
    for (const reason of REASONS) expect(flat(openIssueErrorCopy("github_failed", reason, "h", "member").hint)).toMatch(/báo admin/i);
    const host = openIssueErrorCopy("wrong_host", undefined, "h", "member");
    expect(host.title).toBe("URL không thuộc máy chủ GitHub app đang theo dõi.");
    expect(flat(host.hint)).toBe("App chỉ mở issue trên máy chủ GitHub đã cấu hình cho app. Kiểm tra lại tên máy chủ trong link.");
    expect(openIssueErrorCopy("unknown", undefined, "h", "member")).toEqual({ title: "Không mở được issue.", hint: [{ text: "Lỗi không rõ. Thử lại; nếu vẫn lỗi, báo admin." }] });
  });

  it("invalid_url, not_issue_url, issue_not_found, network: như admin", () => {
    for (const code of ["invalid_url", "not_issue_url", "issue_not_found", "network"] as const) {
      expect(openIssueErrorCopy(code, undefined, "h", "member")).toEqual(openIssueErrorCopy(code, undefined, "h", "admin"));
    }
  });
});
