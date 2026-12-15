import { describe, expect, it } from "vitest";
import type { GrantableToolDto } from "../invites/api.ts";
import type { MemberAccessDto, MemberDto } from "./api.ts";
import {
  accessBody, accessLines, accessToSelection, activeSourceInvite, lastLoginCell, memberMenu, memberStatusLabel, pickerProjects, rowErrorText, sessionsCell, sourceCell, usernameErrorText,
} from "./member-logic.ts";

const granted: MemberAccessDto = {
  kind: "granted",
  tools: [{ tool: "translator", projects: [{ id: "org:fake/1", title: "Fake Project", ref: "fake/1", tracked: true }, { id: "org:old/9", title: null, ref: "old/9", tracked: false }] }],
};
const member = (over: Partial<MemberDto> = {}): MemberDto => ({
  id: 2, username: "bob", role: "member", status: "active", lockedAt: null, mustChangePassword: false, createdAt: "2026-12-01T00:00:00.000Z",
  lastLoginAt: null, activeSessions: 0, isSelf: false, source: null, access: granted, ...over,
});

describe("033/063 logic thuần màn Thành viên", () => {
  it("nhãn trạng thái", () => {
    expect(["active", "locked", "password_change_required"].map((s) => memberStatusLabel(s as MemberDto["status"]))).toEqual(["Đang hoạt động", "Đã khoá", "Chờ đổi mật khẩu"]);
  });

  it("063 AC-3 nhãn ô: vào qua, đăng nhập cuối, phiên", () => {
    expect(sourceCell(null)).toEqual({ main: "Không qua link mời", detail: null });
    const src = { inviteId: 3, createdAt: "2026-12-10T05:00:00.000Z", createdBy: "fake-user", status: "active" as const };
    const active = sourceCell(src);
    expect(active.main).toBe("Link mời #3 · Đang mời");
    expect(active.detail).toMatch(/^tạo \d\d\/\d\d bởi fake-user$/);
    expect(sourceCell({ ...src, status: "stopped" }).main).toBe("Link mời #3 · Đã dừng");
    expect(sourceCell({ ...src, status: "expired" }).main).toBe("Link mời #3 · Hết hạn");
    expect(sourceCell({ ...src, createdBy: null }).detail).toMatch(/bởi \?$/);
    expect(lastLoginCell(null)).toBe("Chưa đăng nhập");
    expect(lastLoginCell("2026-12-10T02:00:00.000Z")).toMatch(/\d{2}:\d{2}/);
    expect(sessionsCell(0)).toBeNull();
    expect(sessionsCell(2)).toBe("2 phiên đang mở");
  });

  it("dòng quyền", () => {
    const name = (id: string) => (id === "translator" ? "Issue Translator" : id);
    expect(accessLines({ kind: "full" }, name)).toEqual(["Mọi quyền"]);
    expect(accessLines({ kind: "granted", tools: [] }, name)).toEqual(["Chưa được cấp tool nào"]);
    expect(accessLines(granted, name)).toEqual(["Issue Translator · Fake Project, old/9 (đã thôi theo dõi)"]);
  });

  it("088 AC-6 dòng quyền: tool không project in đúng tên tool, không \" · \"", () => {
    const name = (id: string) => (id === "translator" ? "Issue Translator" : id === "worklog-assistant" ? "Worklog Assistant" : id);
    const both: MemberAccessDto = { kind: "granted", tools: [...(granted.kind === "granted" ? granted.tools : []), { tool: "worklog-assistant", projects: [] }] };
    expect(accessLines(both, name)).toEqual(["Issue Translator · Fake Project, old/9 (đã thôi theo dõi)", "Worklog Assistant"]);
  });

  it("088 AC-6 access ↔ lựa chọn với tool không theo project", () => {
    const catalog: GrantableToolDto[] = [
      { tool: "translator", scope: "project", projects: [{ id: "org:fake/1", title: "Fake Project", ref: "fake/1" }] },
      { tool: "worklog-assistant", scope: "none", projects: [] },
    ];
    const both: MemberAccessDto = { kind: "granted", tools: [{ tool: "translator", projects: [] }, { tool: "worklog-assistant", projects: [] }] };
    expect(accessToSelection(both, catalog)).toEqual({ translator: [], "worklog-assistant": true });
    expect(accessToSelection(granted, catalog)).toEqual({ translator: ["org:fake/1", "org:old/9"] });
    expect(accessToSelection({ kind: "full" }, catalog)).toEqual({});
    expect(accessBody({ translator: ["org:fake/1"], "worklog-assistant": true })).toEqual({
      tools: [{ tool: "translator", projects: ["org:fake/1"] }, { tool: "worklog-assistant" }],
    });
    expect(accessBody({ "worklog-assistant": true, translator: [] })).toEqual({ tools: [{ tool: "worklog-assistant" }] });
  });

  it("063 AC-1 + 062 AC-12 mục menu theo hàng", () => {
    const common = [["edit-access", "edit-username"], ["promote"], ["reset-password", "lock"]];
    expect(memberMenu(member())).toEqual(common);
    expect(memberMenu(member({ status: "password_change_required" }))).toEqual(common);
    expect(memberMenu(member({ status: "locked" }))).toEqual([["edit-access", "edit-username"], ["promote"], ["reset-password", "unlock"]]);
    expect(memberMenu(member({ role: "admin", isSelf: true }))).toEqual([["edit-username", "self-account"]]);
    expect(memberMenu(member({ role: "admin" }))).toEqual([["edit-username"], ["demote"], ["reset-password", "lock"]]);
    expect(memberMenu(member({ role: "admin", status: "locked" }))).toEqual([["edit-username"], ["demote"], ["reset-password", "unlock"]]);
    expect(memberMenu(member({ isSelf: true }))).toEqual([["edit-username", "self-account"]]);
  });

  it("link nguồn đang mời → nhắc khi khoá", () => {
    expect(activeSourceInvite(member())).toBeNull();
    expect(activeSourceInvite(member({ source: { inviteId: 7, createdAt: "x", createdBy: null, status: "active" } }))).toBe(7);
    expect(activeSourceInvite(member({ source: { inviteId: 7, createdAt: "x", createdBy: null, status: "stopped" } }))).toBeNull();
  });

  it("access ↔ lựa chọn; project đã thôi theo dõi giữ được; bỏ hết → tools []", () => {
    expect(accessToSelection(granted, [])).toEqual({ translator: ["org:fake/1", "org:old/9"] });
    expect(accessToSelection({ kind: "full" }, [])).toEqual({});
    expect(accessBody({ translator: ["org:fake/2"] })).toEqual({ tools: [{ tool: "translator", projects: ["org:fake/2"] }] });
    expect(accessBody({ translator: [] })).toEqual({ tools: [] });
    expect(accessBody({})).toEqual({ tools: [] });
    const tool: GrantableToolDto = { tool: "translator", scope: "project", projects: [{ id: "org:fake/1", title: "Fake Project", ref: "fake/1" }, { id: "org:fake/2", title: null, ref: "fake/2" }] };
    expect(pickerProjects(tool, granted)).toEqual([
      { id: "org:fake/1", label: "Fake Project", ref: "fake/1" },
      { id: "org:fake/2", label: "fake/2", ref: "fake/2" },
      { id: "org:old/9", label: "old/9 (đã thôi theo dõi)", ref: "old/9" },
    ]);
  });

  it("lỗi tại hàng và lỗi username", () => {
    expect(rowErrorText(404, "member_not_found")).toBe("Không tìm thấy tài khoản này nữa. Danh sách đã được tải lại.");
    expect(rowErrorText(409, "target_is_admin")).toBe("Không làm được thao tác này với tài khoản này. Danh sách đã được tải lại.");
    expect(rowErrorText(409, "last_admin")).toBe("Phải còn ít nhất một admin chưa bị khoá. Danh sách đã được tải lại.");
    expect(rowErrorText(0, "network")).toBe("Không thực hiện được, hãy thử lại.");
    expect(usernameErrorText("username_taken", 409)).toEqual({ message: "Username này đã có người dùng.", hint: "Danh sách đã được tải lại. Chọn username khác." });
    expect(usernameErrorText("invalid_username", 400).message).toMatch(/^Username không hợp lệ/);
  });
});
