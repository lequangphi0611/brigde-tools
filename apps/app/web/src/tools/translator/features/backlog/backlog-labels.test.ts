import { describe, expect, it } from "vitest";
import type { BacklogRowDto } from "./api.ts";
import { emptyCopy, loadErrorCopy, projectName, projectRefLabel, rowRef, rowTags, rowTitle, scanLine, toLoadErrorCode, truncatedLine } from "./backlog-labels.ts";

const row = (o: Partial<BacklogRowDto> = {}): BacklogRowDto => ({
  id: "I_1",
  repo: "acme/web",
  number: 12,
  url: "https://ghes.example/acme/web/issues/12",
  titleSource: "ログイン",
  titleTranslation: null,
  updatedAt: "2026-12-01T01:00:00Z",
  closedOnBoard: false,
  contentsLoaded: true,
  listening: true,
  status: null,
  assignees: null,
  labels: null,
  ...o,
});
const flat = (parts: readonly { text: string }[]) => parts.map((p) => p.text).join("");

describe("rowTitle", () => {
  it("đã tải + có bản dịch: link, chữ Việt + dòng Nhật phụ", () => {
    expect(rowTitle(row({ titleTranslation: { text: "[vi] ログイン", stale: false } }))).toEqual({ kind: "link", vi: "[vi] ログイン", ja: "ログイン" });
  });
  it("đã tải chưa dịch: link chỉ có Nhật", () => {
    expect(rowTitle(row())).toEqual({ kind: "link", vi: null, ja: "ログイン" });
  });
  it("chỉ có mốc, có thẻ: không link", () => {
    expect(rowTitle(row({ contentsLoaded: false }))).toEqual({ kind: "plain", ja: "ログイン" }); // 117 AC-13: mọi vai trò
  });
  it("chỉ có mốc, chưa có thẻ: no-card", () => {
    expect(rowTitle(row({ contentsLoaded: false, titleSource: null, repo: null, number: null, url: null }))).toEqual({ kind: "no-card" });
  });
});

describe("rowRef", () => {
  it("repo#number, thiếu thì null", () => {
    expect(rowRef(row())).toBe("acme/web#12");
    expect(rowRef(row({ repo: null }))).toBeNull();
    expect(rowRef(row({ number: null }))).toBeNull();
  });
});

describe("rowTags", () => {
  it("thứ tự closed → unlisten → baseline", () => {
    expect(rowTags(row({ closedOnBoard: true, listening: false, contentsLoaded: false }))).toEqual([
      { tag: "closed", label: "Đóng trên board" },
      { tag: "unlisten", label: "Không theo dõi" },
      { tag: "baseline", label: "Chỉ có mốc" },
    ]);
  });
  it("dòng thường không nhãn", () => {
    expect(rowTags(row())).toEqual([]);
  });
});

describe("toLoadErrorCode", () => {
  it("giữ mã đã biết, còn lại unknown", () => {
    for (const c of ["github_failed", "issue_unavailable", "issue_not_found"]) expect(toLoadErrorCode(c)).toBe(c);
    for (const c of ["invalid_input", undefined, 5]) expect(toLoadErrorCode(c)).toBe("unknown");
  });
});

describe("loadErrorCopy", () => {
  it("github_failed dùng githubReasonHint với host", () => {
    const c = loadErrorCopy("github_failed", "network", "ghes.example", "admin");
    expect(c.title).toBe("Không tải được nội dung từ GitHub.");
    expect(flat(c.hint)).toBe("Không kết nối được tới máy chủ GitHub. Kiểm tra mạng hoặc VPN rồi thử lại.");
    expect(flat(loadErrorCopy("github_failed", "not_authenticated", "ghes.example", "admin").hint)).toContain("--hostname ghes.example");
  });
  it("các mã còn lại", () => {
    expect(loadErrorCopy("issue_unavailable", undefined, "h", "admin")).toMatchObject({ title: "GitHub không trả issue này." });
    expect(flat(loadErrorCopy("issue_unavailable", undefined, "h", "admin").hint)).toBe("Issue có thể đã bị xoá, chuyển sang repo bạn không có quyền, hoặc bạn không có quyền đọc.");
    expect(loadErrorCopy("issue_not_found", undefined, "h", "admin").title).toBe("App không còn issue này.");
    expect(flat(loadErrorCopy("issue_not_found", undefined, "h", "admin").hint)).toBe("Tải lại trang để xem danh sách mới.");
    expect(loadErrorCopy("unknown", undefined, "h", "admin").title).toBe("Không tải được nội dung.");
    expect(flat(loadErrorCopy("unknown", undefined, "h", "admin").hint)).toBe("Lỗi không rõ. Thử lại; nếu vẫn lỗi, xem log của app.");
  });
});

describe("emptyCopy", () => {
  it("theo bộ lọc", () => {
    expect(emptyCopy("open")).toBe("Không có issue đang mở trên board.");
    expect(emptyCopy("closed")).toBe("Không có issue đã đóng trên board.");
    expect(emptyCopy("all")).toBe("Board chưa có issue nào.");
  });
});

describe("projectName / projectRefLabel / scanLine / truncatedLine", () => {
  it("tên board: title, trống thì owner/number", () => {
    expect(projectName({ title: "Bảng", owner: "fake", number: 1 })).toBe("Bảng");
    expect(projectName({ title: null, owner: "fake", number: 1 })).toBe("fake/1");
    expect(projectName({ title: "  ", owner: "fake", number: 1 })).toBe("fake/1");
    expect(projectRefLabel({ owner: "fake", number: 1 })).toBe("fake/1");
  });
  it("dòng quét", () => {
    expect(scanLine({ owner: "fake", number: 1 }, null)).toBe("fake/1 · Chưa quét");
    expect(scanLine({ owner: "fake", number: 1 }, "x", "09:15")).toBe("fake/1 · Quét lần cuối lúc 09:15");
  });
  it("trần", () => {
    expect(truncatedLine(1000, 1005)).toBe("Đang hiện 1000 / 1005 issue.");
  });
});

describe("117 AC-13 loadErrorCopy biến thể member", () => {
  const REASONS = ["not_authenticated", "scope_missing", "gh_not_found", "network", "timeout", "process_failed", "bad_output", "la", undefined];
  const noOps = (text: string) => {
    for (const w of ["gh ", "pnpm", "GH_HOST", "ghes.example", "`", "log của app"]) expect(text, w).not.toContain(w);
  };
  it("github_failed mọi reason: tiêu đề có chủ ngữ App, câu báo admin, không lệnh vận hành, không đoạn code", () => {
    for (const reason of REASONS) {
      const c = loadErrorCopy("github_failed", reason, "ghes.example", "member");
      expect(c.title).toBe("App không tải được nội dung từ GitHub.");
      expect(c.hint.every((p) => !("code" in p))).toBe(true);
      expect(flat(c.hint)).toMatch(/báo admin/i);
      noOps(`${c.title} ${flat(c.hint)}`);
    }
    expect(flat(loadErrorCopy("github_failed", "network", "h", "member").hint)).toBe(
      "Máy chạy app không kết nối được tới máy chủ GitHub. Thử lại sau ít phút; nếu vẫn lỗi, báo admin.",
    );
  });
  it("issue_unavailable, unknown của member; issue_not_found như admin", () => {
    const unavailable = loadErrorCopy("issue_unavailable", undefined, "h", "member");
    expect(unavailable.title).toBe("GitHub không trả issue này cho app.");
    expect(flat(unavailable.hint)).toBe("Issue có thể đã bị xoá hoặc chuyển sang repo khác. Nếu bạn vẫn mở được issue trên GitHub, báo admin.");
    expect(loadErrorCopy("unknown", undefined, "h", "member")).toEqual({ title: "Không tải được nội dung.", hint: [{ text: "Lỗi không rõ. Thử lại; nếu vẫn lỗi, báo admin." }] });
    expect(loadErrorCopy("issue_not_found", undefined, "h", "member")).toEqual(loadErrorCopy("issue_not_found", undefined, "h", "admin"));
    for (const code of ["issue_unavailable", "unknown", "issue_not_found"] as const) {
      const c = loadErrorCopy(code, undefined, "h", "member");
      noOps(`${c.title} ${flat(c.hint)}`);
    }
  });
});
