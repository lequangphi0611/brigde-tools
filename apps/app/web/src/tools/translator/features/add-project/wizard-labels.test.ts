import { describe, expect, it } from "vitest";
import { inaccessibleLine, moreReposLine, ownerTypeLabel, projectRef, projectTitle, repoLines, reposLabel, memberOwnersLine } from "./wizard-labels.ts";

describe("wizard-labels", () => {
  it("projectTitle: title nguyên văn, rỗng/null → owner/number", () => {
    const p = { owner: "fake", ownerType: "org", number: 2 } as const;
    expect(projectTitle({ ...p, title: "<b>Bảng</b>" })).toBe("<b>Bảng</b>");
    expect(projectTitle({ ...p, title: null })).toBe("fake/2");
    expect(projectTitle({ ...p, title: "  " })).toBe("fake/2");
    expect(projectRef(p)).toBe("fake/2");
  });
  it("loại owner", () => {
    expect(ownerTypeLabel("org")).toBe("Tổ chức (org)");
    expect(ownerTypeLabel("user")).toBe("Người dùng (user)");
  });
  it("nhãn Repo ghi rõ mẫu khi board lớn hơn mẫu", () => {
    expect(reposLabel(286, 100)).toBe("Repo (trong 100 item đầu)");
    expect(reposLabel(100, 100)).toBe("Repo");
    expect(reposLabel(3, 3)).toBe("Repo");
  });
  it("repoLines: tối đa 5 dòng rồi 'và k repo khác'", () => {
    const repos = Array.from({ length: 7 }, (_, i) => ({ repo: `a/r${i}`, issues: 7 - i }));
    const r = repoLines(repos);
    expect(r.lines).toHaveLength(5);
    expect(r.lines[0]).toBe("a/r0 · 7 issue");
    expect(r.more).toBe(2);
    expect(moreReposLine(2)).toBe("và 2 repo khác");
    expect(repoLines([]).more).toBe(0);
  });
  it("dòng không có quyền xem", () => {
    expect(inaccessibleLine(3)).toBe("3 item không có quyền xem. App bỏ qua các item này khi quét.");
  });
});

describe("118 memberOwnersLine", () => {
  it("bốn trạng thái của wizard-member-owners", () => {
    expect(memberOwnersLine(["fake"], "ok")).toEqual({ state: "ok", text: "Admin cho phép member thêm board của: fake. Board bạn thêm chỉ bạn và admin xem được." });
    expect(memberOwnersLine([], "ok").state).toBe("empty");
    expect(memberOwnersLine(null, "loading")).toEqual({ state: "loading", text: "Đang tải danh sách owner được phép…" });
    expect(memberOwnersLine(null, "error").state).toBe("error");
  });
});
