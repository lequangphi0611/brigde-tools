import { describe, expect, it } from "vitest";
import { buildIssueToast } from "./build-issue-toast.ts";

const base = { issueId: "I_1", titleVi: "Lỗi đăng nhập", projectTitle: "Fake Project", baseUrl: "http://localhost:4317" };

describe("AC-13 dựng toast", () => {
  it("title dài 250 ký tự -> 200 + …; xuống dòng -> một dòng", () => {
    expect(buildIssueToast({ ...base, titleVi: "a".repeat(250) }).title).toBe("a".repeat(200) + "…");
    expect(buildIssueToast({ ...base, titleVi: "a".repeat(200) }).title).toBe("a".repeat(200));
    expect(buildIssueToast({ ...base, titleVi: "  dòng 1\r\ndòng 2\n\ndòng 3  " }).title).toBe("dòng 1 dòng 2 dòng 3");
  });
  it("cắt theo code point, không cắt đôi cặp surrogate", () => {
    const t = buildIssueToast({ ...base, titleVi: "🙂".repeat(201) }).title;
    expect(Array.from(t)).toHaveLength(201);
    expect(t.endsWith("…")).toBe(true);
  });
  it("body: tên project nguyên văn, dài 150 -> 100 + …, null/khoảng trắng -> Issue mới", () => {
    expect(buildIssueToast({ ...base, projectTitle: "開発ボード" }).body).toBe("Issue mới · 開発ボード");
    expect(buildIssueToast({ ...base, projectTitle: "p".repeat(150) }).body).toBe("Issue mới · " + "p".repeat(100) + "…");
    expect(buildIssueToast({ ...base, projectTitle: "a\nb" }).body).toBe("Issue mới · a b");
    expect(buildIssueToast({ ...base, projectTitle: null }).body).toBe("Issue mới");
    expect(buildIssueToast({ ...base, projectTitle: " \n " }).body).toBe("Issue mới");
  });
  it("openUrl = baseUrl + /issues/ + encodeURIComponent(issueId)", () => {
    expect(buildIssueToast(base).openUrl).toBe("http://localhost:4317/issues/I_1");
    expect(buildIssueToast({ ...base, issueId: "MDU6SXNzdWUx+/=", baseUrl: "http://localhost:9000" }).openUrl).toBe(
      "http://localhost:9000/issues/MDU6SXNzdWUx%2B%2F%3D",
    );
  });
});
