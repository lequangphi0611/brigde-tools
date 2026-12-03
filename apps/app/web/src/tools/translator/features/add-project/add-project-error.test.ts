import { describe, expect, it } from "vitest";
import { addErrorCopy, inspectErrorCopy } from "./add-project-error.ts";

const ctx = { host: "ghes.example", login: "fake-user" };

describe("inspectErrorCopy", () => {
  it("wrong_host nêu máy chủ", () => {
    expect(inspectErrorCopy({ code: "wrong_host" }, ctx).title).toContain("ghes.example");
  });
  it("invalid_url gợi ý URL theo host", () => {
    expect(inspectErrorCopy({ code: "invalid_url" }, ctx).hint).toContain("https://ghes.example/orgs/<org>/projects/<số>");
  });
  it("already_tracked: số hiệu, nguồn và link Backlog", () => {
    const c = inspectErrorCopy({ code: "already_tracked", seq: 1, source: "config" }, ctx);
    expect(c.title).toBe("Project này đã được theo dõi (#1).");
    expect(c.hint).toContain("config.json");
    expect(c.backlogSeq).toBe(1);
    expect(inspectErrorCopy({ code: "already_tracked", seq: 4, source: "app" }, ctx).hint).toBe("Project đã được thêm trong app.");
  });
  it("project_not_found: có hoặc chưa biết login", () => {
    expect(inspectErrorCopy({ code: "project_not_found" }, ctx).hint).toContain("(fake-user)");
    expect(inspectErrorCopy({ code: "project_not_found" }, { host: "h", login: null }).hint).toContain("đang dùng");
  });
  it("github_failed dùng githubReasonHint; projects_v2_unsupported ghi đè", () => {
    expect(inspectErrorCopy({ code: "github_failed", reason: "network" }, ctx).hint).toContain("Không kết nối được tới máy chủ GitHub");
    expect(inspectErrorCopy({ code: "github_failed", reason: "not_authenticated" }, ctx).hint).toContain("gh auth login --hostname ghes.example");
    expect(inspectErrorCopy({ code: "github_failed", reason: "projects_v2_unsupported" }, ctx).hint).toContain("Projects v2");
  });
  it("mã lạ → unknown", () => {
    expect(inspectErrorCopy({ code: "unknown" }, ctx).title).toBe("Không kiểm được project.");
  });
});

describe("addErrorCopy", () => {
  it("already_tracked kèm link", () => {
    const c = addErrorCopy({ code: "already_tracked", seq: 3, source: "app" });
    expect(c.hint).toContain("tab khác");
    expect(c.backlogSeq).toBe(3);
  });
  it("URL sai, closed_without_field, unknown", () => {
    expect(addErrorCopy({ code: "wrong_host" }).hint).toContain("bước Project");
    expect(addErrorCopy({ code: "closed_without_field" }).hint).toContain("bước Cột đã đóng");
    expect(addErrorCopy({ code: "unknown" }).hint).toContain("log của app");
  });
});
