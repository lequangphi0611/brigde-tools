import { describe, expect, it } from "vitest";
import { githubReasonHint, hostOfUrl, splitCode } from "./github-hint.ts";

describe("splitCode", () => {
  it("đoạn giữa hai dấu huyền là code", () => {
    expect(splitCode("a `b` c")).toEqual([{ text: "a " }, { text: "b", code: true }, { text: " c" }]);
    expect(splitCode("không có")).toEqual([{ text: "không có" }]);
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
