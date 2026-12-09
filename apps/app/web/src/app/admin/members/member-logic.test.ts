import { describe, expect, it } from "vitest";
import type { GrantableToolDto } from "../invites/api.ts";
import type { MemberAccessDto, MemberDto } from "./api.ts";
import {
  accessBody, accessLines, accessToSelection, activeSourceInvite, lastLoginLabel, memberStatusLabel, pickerProjects, rowActions, rowErrorText, sessionsLabel, sourceLabel, usernameErrorText,
} from "./member-logic.ts";

const granted: MemberAccessDto = {
  kind: "granted",
  tools: [{ tool: "translator", projects: [{ id: "org:fake/1", title: "Fake Project", ref: "fake/1", tracked: true }, { id: "org:old/9", title: null, ref: "old/9", tracked: false }] }],
};
const member = (over: Partial<MemberDto> = {}): MemberDto => ({
  id: 2, username: "bob", role: "member", status: "active", lockedAt: null, mustChangePassword: false, createdAt: "2026-12-01T00:00:00.000Z",
  lastLoginAt: null, activeSessions: 0, isSelf: false, source: null, access: granted, ...over,
});

describe("033 AC-14 logic thuần màn Thành viên", () => {
  it("nhãn trạng thái, lần đăng nhập cuối, số phiên", () => {
    expect(["active", "locked", "password_change_required"].map((s) => memberStatusLabel(s as MemberDto["status"]))).toEqual(["Đang hoạt động", "Đã khoá", "Chờ đổi mật khẩu"]);
    expect(lastLoginLabel(null)).toBe("Chưa đăng nhập");
    expect(lastLoginLabel("2026-12-10T02:00:00.000Z")).toMatch(/^Đăng nhập lần cuối \d/);
    expect(sessionsLabel(0)).toBe("Không có phiên nào");
    expect(sessionsLabel(2)).toBe("2 phiên đang mở");
  });

  it("nhãn link nguồn", () => {
    expect(sourceLabel(null)).toBe("Không qua link mời");
    const src = { inviteId: 3, createdAt: "2026-12-10T05:00:00.000Z", createdBy: "fake-user", status: "active" as const };
    expect(sourceLabel(src)).toMatch(/^Vào qua Link mời #3 · tạo \d\d\/\d\d bởi fake-user · Đang mời$/);
    expect(sourceLabel({ ...src, status: "stopped", createdBy: null })).toMatch(/bởi \? · Đã dừng$/);
    expect(sourceLabel({ ...src, status: "expired" })).toMatch(/Hết hạn$/);
  });

  it("dòng quyền", () => {
    const name = (id: string) => (id === "translator" ? "Issue Translator" : id);
    expect(accessLines({ kind: "full" }, name)).toEqual(["Mọi quyền"]);
    expect(accessLines({ kind: "granted", tools: [] }, name)).toEqual(["Chưa được cấp tool nào"]);
    expect(accessLines(granted, name)).toEqual(["Issue Translator · Fake Project, old/9 (đã thôi theo dõi)"]);
  });

  it("thao tác của hàng", () => {
    expect(rowActions(member())).toEqual({ editAccess: true, lock: true, unlock: false, resetPassword: true, editUsername: true });
    expect(rowActions(member({ status: "locked" }))).toEqual({ editAccess: true, lock: false, unlock: true, resetPassword: true, editUsername: true });
    const onlyName = { editAccess: false, lock: false, unlock: false, resetPassword: false, editUsername: true };
    expect(rowActions(member({ role: "admin", isSelf: true }))).toEqual(onlyName);
    expect(rowActions(member({ role: "admin" }))).toEqual(onlyName);
    expect(rowActions(member({ isSelf: true }))).toEqual(onlyName);
  });

  it("link nguồn đang mời → nhắc khi khoá", () => {
    expect(activeSourceInvite(member())).toBeNull();
    expect(activeSourceInvite(member({ source: { inviteId: 7, createdAt: "x", createdBy: null, status: "active" } }))).toBe(7);
    expect(activeSourceInvite(member({ source: { inviteId: 7, createdAt: "x", createdBy: null, status: "stopped" } }))).toBeNull();
  });

  it("access ↔ lựa chọn; project đã thôi theo dõi giữ được; bỏ hết → tools []", () => {
    expect(accessToSelection(granted)).toEqual({ translator: ["org:fake/1", "org:old/9"] });
    expect(accessToSelection({ kind: "full" })).toEqual({});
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
    expect(rowErrorText(0, "network")).toBe("Không thực hiện được, hãy thử lại.");
    expect(usernameErrorText("username_taken", 409)).toEqual({ message: "Username này đã có người dùng.", hint: "Danh sách đã được tải lại. Chọn username khác." });
    expect(usernameErrorText("invalid_username", 400).message).toMatch(/^Username không hợp lệ/);
  });
});
