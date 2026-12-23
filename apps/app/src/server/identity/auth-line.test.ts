import { describe, expect, it } from "vitest";
import { authLine } from "./auth-line.ts";

describe("029 AC-17 dòng [auth]", () => {
  it("đúng mẫu D-12", () => {
    expect(authLine.setup(1)).toBe("[auth] SETUP user=1");
    expect(authLine.login(2)).toBe("[auth] LOGIN user=2");
    expect(authLine.loginFail("invalid_credentials", "10.0.0.5")).toBe("[auth] LOGIN_FAIL reason=invalid_credentials from=10.0.0.5");
    expect(authLine.loginFail("too_many_attempts", "::1")).toBe("[auth] LOGIN_FAIL reason=too_many_attempts from=::1");
    expect(authLine.logout(2)).toBe("[auth] LOGOUT user=2");
    expect(authLine.passwordChanged(2, 3)).toBe("[auth] PASSWORD_CHANGED user=2 revoked=3");
    expect(authLine.passwordFail(2, "wrong_current_password")).toBe("[auth] PASSWORD_FAIL user=2 reason=wrong_current_password");
  });
  it("060 must_change, forced, PASSWORD_RESET", () => {
    expect(authLine.login(2, true)).toBe("[auth] LOGIN user=2 must_change=1");
    expect(authLine.login(2, false)).toBe("[auth] LOGIN user=2");
    expect(authLine.passwordChanged(2, 3, true)).toBe("[auth] PASSWORD_CHANGED user=2 revoked=3 forced=1");
    expect(authLine.passwordChanged(2, 3, false)).toBe("[auth] PASSWORD_CHANGED user=2 revoked=3");
    expect(authLine.passwordReset(2, 1)).toBe("[auth] PASSWORD_RESET user=2 by=harness revoked=1");
  });
  it("058 INVITE_*", () => {
    expect(authLine.inviteCreated(3, 1, ["translator"], 1, "2026-12-17T01:00:00.000Z")).toBe("[auth] INVITE_CREATED invite=3 by=1 tools=translator projects=1 expires=2026-12-17T01:00:00.000Z");
    expect(authLine.inviteCreated(4, 1, ["translator"], 2, null)).toBe("[auth] INVITE_CREATED invite=4 by=1 tools=translator projects=2 expires=never");
    expect(authLine.inviteStopped(3, 1)).toBe("[auth] INVITE_STOPPED invite=3 by=1");
  });
  it("059 INVITE_SIGNUP*", () => {
    expect(authLine.inviteSignup(5, 3, ["translator"], 1, "10.0.0.5")).toBe("[auth] INVITE_SIGNUP user=5 invite=3 tools=translator projects=1 from=10.0.0.5");
    expect(authLine.inviteSignupFail("stopped", 3, "10.0.0.5")).toBe("[auth] INVITE_SIGNUP_FAIL reason=stopped invite=3 from=10.0.0.5");
    expect(authLine.inviteSignupFail("too_many_attempts", null, "10.0.0.5")).toBe("[auth] INVITE_SIGNUP_FAIL reason=too_many_attempts invite=- from=10.0.0.5");
  });
  it("033 dòng của màn Thành viên: chỉ id", () => {
    expect(authLine.memberAccessSet(5, 1, ["translator"], 2)).toBe("[auth] MEMBER_ACCESS_SET user=5 by=1 tools=translator projects=2");
    expect(authLine.memberAccessSet(5, 1, [], 0)).toBe("[auth] MEMBER_ACCESS_SET user=5 by=1 tools=- projects=0");
    expect(authLine.accountLocked(5, 1, 2)).toBe("[auth] ACCOUNT_LOCKED user=5 by=1 revoked=2");
    expect(authLine.accountUnlocked(5, 1)).toBe("[auth] ACCOUNT_UNLOCKED user=5 by=1");
    expect(authLine.passwordResetBy(5, 1, 2)).toBe("[auth] PASSWORD_RESET user=5 by=1 revoked=2");
    expect(authLine.usernameChanged(5, 1)).toBe("[auth] USERNAME_CHANGED user=5 by=1");
    expect(authLine.roleChanged(5, 1, "member", "admin")).toBe("[auth] ROLE_CHANGED user=5 by=1 from=member to=admin");
    expect(authLine.loginFail("account_locked", "10.0.0.5")).toBe("[auth] LOGIN_FAIL reason=account_locked from=10.0.0.5");
  });
  it("STATE: chưa có tài khoản kèm gợi ý /setup; có thì đếm", () => {
    expect(authLine.state(0, 4317)).toMatch(/^\[auth\] STATE setup_required .*http:\/\/localhost:4317\/setup/);
    expect(authLine.state(3, 4317)).toBe("[auth] STATE ready accounts=3");
  });
});

describe("131 dòng [auth] cấp thêm quyền", () => {
  it("chỉ id người, tool, số board mới", () => {
    expect(authLine.memberAccessAdded(7, 1, "translator", 2)).toBe("[auth] MEMBER_ACCESS_ADDED user=7 by=1 tool=translator projects=2");
  });
});
