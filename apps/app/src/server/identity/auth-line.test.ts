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
  it("STATE: chưa có tài khoản kèm gợi ý /setup; có thì đếm", () => {
    expect(authLine.state(0, 4317)).toMatch(/^\[auth\] STATE setup_required .*http:\/\/localhost:4317\/setup/);
    expect(authLine.state(3, 4317)).toBe("[auth] STATE ready accounts=3");
  });
});
