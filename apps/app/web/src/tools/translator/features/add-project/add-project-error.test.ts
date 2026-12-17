import { describe, expect, it } from "vitest";
import { addErrorCopy, inspectErrorCopy } from "./add-project-error.ts";

const ctx = { host: "ghes.example", login: "fake-user", owners: null };

describe("inspectErrorCopy", () => {
  it("wrong_host nêu máy chủ", () => {
    expect(inspectErrorCopy({ code: "wrong_host" }, ctx, "admin").title).toContain("ghes.example");
  });
  it("invalid_url gợi ý URL theo host", () => {
    expect(inspectErrorCopy({ code: "invalid_url" }, ctx, "admin").hint).toContain("https://ghes.example/orgs/<org>/projects/<số>");
  });
  it("already_tracked: số hiệu, nguồn và link Backlog", () => {
    const c = inspectErrorCopy({ code: "already_tracked", seq: 1, source: "config" }, ctx, "admin");
    expect(c.title).toBe("Project này đã được theo dõi (#1).");
    expect(c.hint).toContain("config.json");
    expect(c.backlogSeq).toBe(1);
    expect(inspectErrorCopy({ code: "already_tracked", seq: 4, source: "app" }, ctx, "admin").hint).toBe("Project đã được thêm trong app.");
  });
  it("project_not_found: có hoặc chưa biết login", () => {
    expect(inspectErrorCopy({ code: "project_not_found" }, ctx, "admin").hint).toContain("(fake-user)");
    expect(inspectErrorCopy({ code: "project_not_found" }, { host: "h", login: null, owners: null }, "admin").hint).toContain("đang dùng");
  });
  it("github_failed dùng githubReasonHint; projects_v2_unsupported ghi đè", () => {
    expect(inspectErrorCopy({ code: "github_failed", reason: "network" }, ctx, "admin").hint).toContain("Không kết nối được tới máy chủ GitHub");
    expect(inspectErrorCopy({ code: "github_failed", reason: "not_authenticated" }, ctx, "admin").hint).toContain("gh auth login --hostname ghes.example");
    expect(inspectErrorCopy({ code: "github_failed", reason: "projects_v2_unsupported" }, ctx, "admin").hint).toContain("Projects v2");
  });
  it("mã lạ → unknown", () => {
    expect(inspectErrorCopy({ code: "unknown" }, ctx, "admin").title).toBe("Không kiểm được project.");
  });
});

describe("addErrorCopy", () => {
  it("already_tracked kèm link", () => {
    const c = addErrorCopy({ code: "already_tracked", seq: 3, source: "app" }, "admin");
    expect(c.hint).toContain("tab khác");
    expect(c.backlogSeq).toBe(3);
  });
  it("URL sai, closed_without_field, unknown", () => {
    expect(addErrorCopy({ code: "wrong_host" }, "admin").hint).toContain("bước Project");
    expect(addErrorCopy({ code: "closed_without_field" }, "admin").hint).toContain("bước Cột đã đóng");
    expect(addErrorCopy({ code: "unknown" }, "admin").hint).toContain("log của app");
  });
});

const ADMIN_CODES = ["invalid_url", "wrong_host", "not_project_url", "already_tracked", "project_not_found", "github_failed", "unknown"] as const;
const GH_REASONS = ["not_authenticated", "scope_missing", "gh_not_found", "network", "timeout", "process_failed", "bad_output", "projects_v2_unsupported", undefined];
const OPS = ["gh ", "`", "pnpm", "GH_HOST", "config.json", "xem log của app"];
const memberCtx = { host: "ghes.example", login: null, owners: ["fake"] };

describe("118 AC-14 inspectErrorCopy theo vai trò", () => {
  it("owner_not_allowed liệt kê owner; rỗng và chưa tải có câu riêng; không link", () => {
    const c = inspectErrorCopy({ code: "owner_not_allowed" }, { ...memberCtx, owners: ["Fake", "acme"] }, "member");
    expect(c.title).toBe("Board này không thuộc owner admin cho phép.");
    expect(c.hint).toBe("Bạn chỉ thêm được board của: Fake, acme. Muốn thêm board của owner khác, nhờ admin thêm owner đó vào danh sách cho phép.");
    expect(c.backlogSeq).toBeNull();
    expect(inspectErrorCopy({ code: "owner_not_allowed" }, { ...memberCtx, owners: [] }, "member").hint).toBe(
      "Admin chưa cho phép member thêm board nào. Nhờ admin nếu cần thêm board này.",
    );
    expect(inspectErrorCopy({ code: "owner_not_allowed" }, { ...memberCtx, owners: null }, "member").hint).toBe("Nhờ admin thêm owner của board này vào danh sách cho phép.");
  });
  it("tracked_not_granted: không số hiệu, không link", () => {
    const c = inspectErrorCopy({ code: "tracked_not_granted" }, memberCtx, "member");
    expect(c.title).toBe("Board này đã được theo dõi trong app.");
    expect(c.hint).toBe("Bạn chưa được cấp quyền xem board này. Nhờ admin cấp quyền xem cho bạn.");
    expect(c.backlogSeq).toBeNull();
  });
  it("member: github_failed mọi reason, project_not_found, wrong_host, invalid_url, unknown không có lệnh vận hành", () => {
    for (const reason of GH_REASONS) {
      const c = inspectErrorCopy({ code: "github_failed", ...(reason !== undefined ? { reason } : {}) }, memberCtx, "member");
      expect(c.title).toBe("App không đọc được project từ GitHub.");
      for (const w of OPS) expect(`${c.title} ${c.hint}`, `${reason} chứa ${w}`).not.toContain(w);
    }
    expect(inspectErrorCopy({ code: "github_failed", reason: "not_authenticated" }, memberCtx, "member").hint).toBe("GitHub CLI trên máy chạy app chưa đăng nhập. Báo admin.");
    for (const code of ["project_not_found", "wrong_host", "invalid_url", "unknown"] as const) {
      const c = inspectErrorCopy({ code }, memberCtx, "member");
      for (const w of OPS) expect(`${c.title} ${c.hint}`, `${code} chứa ${w}`).not.toContain(w);
    }
    expect(inspectErrorCopy({ code: "project_not_found" }, memberCtx, "member").hint).toBe(
      "Project không tồn tại, hoặc tài khoản GitHub của app không có quyền xem project này. Kiểm tra số project trong URL; nếu đúng, báo admin.",
    );
    expect(inspectErrorCopy({ code: "invalid_url" }, memberCtx, "member").hint).toBe("Dán URL đầy đủ của project, dạng https://<máy chủ GitHub>/orgs/<org>/projects/<số>.");
  });
  it("member already_tracked: config không nhắc config.json, giữ số hiệu và link", () => {
    const c = inspectErrorCopy({ code: "already_tracked", seq: 1, source: "config" }, memberCtx, "member");
    expect(c.title).toBe("Project này đã được theo dõi (#1).");
    expect(c.hint).toBe("Project do admin khai báo trong cấu hình của app.");
    expect(c.backlogSeq).toBe(1);
  });
  it("admin giữ đúng chuỗi 013b cho mọi mã cũ (owners không ảnh hưởng)", () => {
    for (const code of ADMIN_CODES) {
      const err = { code, seq: 2, source: "config" as const, reason: "not_authenticated" };
      expect(inspectErrorCopy(err, { ...ctx, owners: ["x"] }, "admin")).toEqual(inspectErrorCopy(err, ctx, "admin"));
    }
    expect(inspectErrorCopy({ code: "unknown" }, ctx, "admin").hint).toBe("Lỗi không rõ. Thử lại; nếu vẫn lỗi, xem log của app.");
    expect(inspectErrorCopy({ code: "github_failed", reason: "not_authenticated" }, ctx, "admin").title).toBe("Không đọc được project từ GitHub.");
    expect(inspectErrorCopy({ code: "wrong_host" }, ctx, "admin").title).toBe("URL không thuộc máy chủ GitHub app đang dùng (ghes.example).");
  });
});

describe("118 AC-14 addErrorCopy", () => {
  it("owner_not_allowed, tracked_not_granted (mọi vai trò)", () => {
    for (const role of ["admin", "member"] as const) {
      expect(addErrorCopy({ code: "owner_not_allowed" }, role)).toEqual({
        title: "Không thêm được project.",
        hint: "Owner của board không còn trong danh sách admin cho phép (danh sách vừa đổi sau lúc kiểm). Nhờ admin thêm lại owner nếu cần.",
        backlogSeq: null,
      });
      expect(addErrorCopy({ code: "tracked_not_granted" }, role).hint).toBe(
        "Board vừa được người khác thêm vào app và bạn chưa được cấp quyền xem. Nhờ admin cấp quyền xem board này cho bạn.",
      );
    }
  });
  it("unknown của member: báo admin", () => {
    expect(addErrorCopy({ code: "unknown" }, "member").hint).toBe("Lỗi không rõ. Thử lại; nếu vẫn lỗi, báo admin.");
  });
});
