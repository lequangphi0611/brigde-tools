import { describe, expect, it } from "vitest";
import { WHATS_NEW_FORBIDDEN_PATTERNS, WHATS_NEW_FORBIDDEN_TERMS, describeForbiddenHit, forbiddenTermsIn } from "./forbidden-terms.ts";

/** Viết hoa/thường xen kẽ: "migration" → "MiGrAtIoN". */
const mixCase = (s: string): string =>
  [...s].map((ch, i) => (i % 2 === 0 ? ch.toUpperCase() : ch.toLowerCase())).join("");

describe("WHATS_NEW_FORBIDDEN_TERMS (122, D-6)", () => {
  it("gồm đủ danh sách tối thiểu của spec", () => {
    const minimum = [
      "ADR", "bounded context", "context", "migration", "refactor", "schema", "endpoint", "route", "middleware", "commit", "merge",
      "pull request", "PR", "spec", "story", "e2e", "unit test", "test", "typecheck", "SQLite", "database", "DB", "aggregate",
      "invariant", "domain event", "event", "port", "adapter", "repository", "harness", "composition root", "zod", "Hono", "Vitest",
      "Playwright", "TypeScript", "Vite", "React", "pnpm", "npm", "JSON", "CSS", "frontend", "backend", "deploy", "rollback", "stack trace",
    ];
    expect(WHATS_NEW_FORBIDDEN_TERMS).toEqual(expect.arrayContaining(minimum));
  });

  it("không cấm chữ người dùng đang thấy trên UI", () => {
    const lower = WHATS_NEW_FORBIDDEN_TERMS.map((t) => t.toLowerCase());
    for (const ui of ["api", "ai", "key ai", "litellm", "github", "jira", "inbox", "backlog", "token"]) expect(lower).not.toContain(ui);
  });

  it("mỗi mẫu có tên", () => {
    expect(WHATS_NEW_FORBIDDEN_PATTERNS.length).toBeGreaterThan(0);
    for (const p of WHATS_NEW_FORBIDDEN_PATTERNS) expect(p.name.length).toBeGreaterThan(0);
  });
});

describe("forbiddenTermsIn (122, AC-5)", () => {
  it.each(WHATS_NEW_FORBIDDEN_TERMS.map((t) => [t]))("bắt từ %j viết hoa/thường lẫn lộn trong câu tiếng Việt", (term) => {
    const hits = forbiddenTermsIn(`Giờ bạn thấy ${mixCase(term)} ở màn hình chính.`);
    expect(hits.map((h) => h.label)).toContain(term);
  });

  it.each([
    ["xem file inbox-sections.ts", "inbox-sections.ts"],
    ["trong apps/app/src", "apps/"],
    ["gọi /api/issues", "/api/"],
    ["hàm groupInboxRows", "groupInboxRows"],
    ["cột created_at", "created_at"],
    ["đã sửa (112)", "(112)"],
  ])("bắt mẫu trong %j", (text, match) => {
    const hits = forbiddenTermsIn(text);
    expect(hits.some((h) => h.kind === "pattern" && h.match.includes(match))).toBe(true);
  });

  it.each([
    "Chọn API (LiteLLM) trong Cài đặt AI",
    "Bấm Kiểm thử để kiểm key AI",
    "Xem báo cáo (report) tuần",
    "Giờ T2/T6 hiện đủ",
    "Mở Inbox trên GitHub",
    "Nhập token Jira của bạn",
    "Mở/Đóng nhóm issue trong Backlog",
  ])("không bắt nhầm %j", (text) => {
    expect(forbiddenTermsIn(text)).toEqual([]);
  });

  it("so theo từ: 'port' không khớp 'report', 'test' không khớp 'kiểm thử' hay 'latest'", () => {
    expect(forbiddenTermsIn("Xem report và bản latest")).toEqual([]);
  });

  it("từ nhiều chữ khớp cả khi cách nhiều khoảng trắng", () => {
    expect(forbiddenTermsIn("Mở một pull   request mới").map((h) => h.label)).toContain("pull request");
  });

  it("kết quả nêu từ hoặc mẫu bị bắt", () => {
    expect(describeForbiddenHit(forbiddenTermsIn("đã chạy migration xong")[0]!)).toBe('"migration"');
    const file = forbiddenTermsIn("xem inbox-sections.ts")[0]!;
    expect(describeForbiddenHit(file)).toContain("inbox-sections.ts");
    expect(describeForbiddenHit(file)).toContain(file.label);
  });
});
