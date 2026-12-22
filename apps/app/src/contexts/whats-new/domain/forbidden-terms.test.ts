import { describe, expect, it } from "vitest";
import { WHATS_NEW_FORBIDDEN_PATTERNS, WHATS_NEW_FORBIDDEN_TERMS, describeForbiddenHit, forbiddenTermsIn } from "./forbidden-terms.ts";

/** Viết hoa/thường xen kẽ: "migration" → "MiGrAtIoN". */
const mixCase = (s: string): string =>
  [...s].map((ch, i) => (i % 2 === 0 ? ch.toUpperCase() : ch.toLowerCase())).join("");

describe("WHATS_NEW_FORBIDDEN_TERMS (122, D-6)", () => {
  it("gồm đủ danh sách tối thiểu của spec", () => {
    const minimum = [
      "ADR", "bounded context", "context", "migration", "refactor", "schema", "endpoint", "route", "middleware", "commit", "merge",
      "PR", "spec", "story", "e2e", "unit test", "test", "typecheck", "SQLite", "database", "DB", "aggregate",
      "invariant", "domain event", "event", "port", "adapter", "repository", "harness", "composition root", "zod", "Hono", "Vitest",
      "Playwright", "TypeScript", "Vite", "React", "pnpm", "npm", "JSON", "CSS", "frontend", "backend", "deploy", "rollback", "stack trace",
    ];
    expect(WHATS_NEW_FORBIDDEN_TERMS).toEqual(expect.arrayContaining(minimum));
  });

  it("không cấm chữ người dùng đang thấy trên UI", () => {
    const lower = WHATS_NEW_FORBIDDEN_TERMS.map((t) => t.toLowerCase());
    for (const ui of ["api", "ai", "key ai", "litellm", "github", "jira", "inbox", "backlog", "token", "pull request"]) expect(lower).not.toContain(ui);
  });

  it("bỏ 'pull request' khỏi danh sách (chữ UI Backlog, ADR-0059 Ghi nhận); giữ 'PR' là ngoại lệ có chủ ý", () => {
    expect(WHATS_NEW_FORBIDDEN_TERMS).not.toContain("pull request");
    expect(WHATS_NEW_FORBIDDEN_TERMS).toContain("PR");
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
    ["xong phần nền (122)", "(122)"],
    ["thêm nút (054b)", "(054b)"],
    ["gỡ board (120a)", "(120a)"],
    ["story đầu (001)", "(001)"],
    ["sửa lỗi (399)", "(399)"],
    ["bản nhỏ (401a)", "(401a)"],
    ["bản lớn (600)", "(600)"],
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
    "Pull request và draft issue không hiển thị ở đây.",
    "Key bị từ chối (401) khi kiểm thử",
    "Không có quyền (403) với model này",
    "Không tìm thấy API của LiteLLM (404)",
    "LiteLLM đang giới hạn tần suất (429)",
    "Máy chủ AI lỗi (500) hoặc (599)",
    "Đóng nhóm Lỗi_mạng trong Inbox",
  ])("không bắt nhầm %j", (text) => {
    expect(forbiddenTermsIn(text)).toEqual([]);
  });

  it("so theo từ: 'port' không khớp 'report', 'test' không khớp 'kiểm thử' hay 'latest'", () => {
    expect(forbiddenTermsIn("Xem report và bản latest")).toEqual([]);
  });

  it("từ nhiều chữ khớp cả khi cách nhiều khoảng trắng", () => {
    expect(forbiddenTermsIn("Gỡ một unit   test cũ").map((h) => h.label)).toContain("unit test");
  });

  it("ranh giới từ theo Unicode, không theo \\b của JS (chữ có dấu, dấu tổ hợp, `_` không là ranh giới)", () => {
    // \b của JS coi "ể", "ộ" là ranh giới → /\btest\b/ khớp nhầm trong "testể"; /\bport\b/ khớp nhầm trong "portộ".
    expect(/\btest\b/i.test("testể")).toBe(true);
    expect(forbiddenTermsIn("Mở testể và portộ")).toEqual([]);
    // Dấu tổ hợp (NFD: "e" + U+0301) không phải ranh giới.
    expect(forbiddenTermsIn("Mở test\u0301 mới")).toEqual([]);
    expect(forbiddenTermsIn("Mở \u0301test mới")).toEqual([]);
    // `_` không là ranh giới; chữ có dấu cũng không: với \\b, mẫu snake_case bắt nhầm "i_m" trong "Lỗi_mạng".
    expect(/\b[a-z0-9]+_[a-z0-9_]+\b/i.test("Lỗi_mạng")).toBe(true);
    expect(forbiddenTermsIn("Đóng nhóm Lỗi_mạng")).toEqual([]);
    expect(forbiddenTermsIn("Mở test_x").filter((h) => h.kind === "term")).toEqual([]);
    // Chữ có dấu ngay sau vẫn tách được khi có khoảng trắng.
    expect(forbiddenTermsIn("Chạy test ở đây").map((h) => h.label)).toContain("test");
  });

  it("kết quả nêu từ hoặc mẫu bị bắt", () => {
    expect(describeForbiddenHit(forbiddenTermsIn("đã chạy migration xong")[0]!)).toBe('"migration"');
    const file = forbiddenTermsIn("xem inbox-sections.ts")[0]!;
    expect(describeForbiddenHit(file)).toContain("inbox-sections.ts");
    expect(describeForbiddenHit(file)).toContain(file.label);
  });
});
