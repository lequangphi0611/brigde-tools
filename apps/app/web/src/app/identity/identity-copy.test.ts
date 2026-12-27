import { describe, expect, it } from "vitest";
import {
  inviteSignupServerError, loginServerError, minutesLeft, NETWORK_ERROR, passwordChangeServerError, passwordLength, setupServerError, validateLogin, validatePasswordChange, validateSetup,
} from "./identity-copy.ts";

describe("validateSetup", () => {
  it("thứ tự username → độ dài → khớp", () => {
    expect(validateSetup("", "ngan", "x")?.message).toBe("Nhập username GitHub.");
    expect(validateSetup("  ", "mat-khau-admin-1", "mat-khau-admin-1")?.field).toBe("username");
    expect(validateSetup("octo", "ngan", "khac")?.message).toBe("Mật khẩu cần ít nhất 10 ký tự.");
    expect(validateSetup("octo", "x".repeat(129), "x".repeat(129))?.message).toBe("Mật khẩu tối đa 128 ký tự.");
    expect(validateSetup("octo", "mat-khau-admin-1", "mat-khau-admin-2")?.message).toBe("Hai mật khẩu không khớp.");
    expect(validateSetup("octo", "mat-khau-admin-1", "mat-khau-admin-1")).toBeNull();
  });
  it("đếm code point sau NFC", () => {
    expect(passwordLength("é")).toBe(1);
    expect(passwordLength("😀😀")).toBe(2);
  });
});

describe("lỗi từ server", () => {
  it("setup", () => {
    expect(setupServerError("already_set_up").goLogin).toBe(true);
    expect(setupServerError("invalid_username").message).toContain("39 ký tự");
    expect(setupServerError("password_same_as_username").message).toBe("Mật khẩu không được trùng username.");
    expect(setupServerError("network")).toEqual(NETWORK_ERROR);
  });
  it("login: 401 và 429 có số phút làm tròn lên, tối thiểu 1", () => {
    expect(loginServerError("invalid_credentials", null).message).toBe("Sai username hoặc mật khẩu.");
    expect(loginServerError("account_locked", null)).toEqual({ message: "Tài khoản đã bị khoá.", hint: "Liên hệ admin để mở lại.", field: "password" });
    expect(loginServerError("too_many_attempts", 900).message).toBe("Sai quá nhiều lần. Thử lại sau 15 phút.");
    expect(minutesLeft(61)).toBe(2);
    expect(minutesLeft(0)).toBe(1);
    expect(loginServerError("x", null)).toEqual(NETWORK_ERROR);
  });
  it("kiểm login ô trống", () => {
    expect(validateLogin("", "x")?.message).toBe("Nhập username và mật khẩu.");
    expect(validateLogin("u", "")?.field).toBe("password");
    expect(validateLogin("u", "p")).toBeNull();
  });
  it("đổi mật khẩu", () => {
    expect(validatePasswordChange("", "mat-khau-moi-12", "mat-khau-moi-12")?.message).toBe("Nhập mật khẩu hiện tại.");
    expect(validatePasswordChange("a", "ngan", "ngan")?.message).toBe("Mật khẩu mới cần ít nhất 10 ký tự.");
    expect(validatePasswordChange("a", "mat-khau-moi-12", "x")?.message).toBe("Hai mật khẩu mới không khớp.");
    expect(validatePasswordChange("a", "mat-khau-moi-12", "mat-khau-moi-12")).toBeNull();
    expect(passwordChangeServerError("wrong_current_password", null).message).toBe("Mật khẩu hiện tại không đúng.");
    expect(passwordChangeServerError("password_unchanged", null).message).toBe("Mật khẩu mới phải khác mật khẩu hiện tại.");
    expect(passwordChangeServerError("too_many_attempts", 120).message).toBe("Sai quá nhiều lần. Thử lại sau 2 phút.");
  });
});

describe("060 copy buộc đổi mật khẩu", () => {
  it("login-forgot trỏ tới CLI; nhắc lại không khớp dùng chữ riêng", async () => {
    const { FORGOT_PASSWORD_ADMIN_HINT, FORGOT_PASSWORD_COPY, validateForcedChange } = await import("./identity-copy.ts");
    expect(FORGOT_PASSWORD_COPY).toBe("Quên mật khẩu? Nhờ admin cấp mật khẩu tạm.");
    expect(FORGOT_PASSWORD_ADMIN_HINT.command).toContain("user reset-password");
    expect(validateForcedChange("tam", "mat-khau-moi-12", "mat-khau-moi-13")).toEqual({ message: "Mật khẩu nhập lại không khớp.", field: "confirm" });
    expect(validateForcedChange("tam", "ngan", "ngan")?.message).toBe("Mật khẩu mới cần ít nhất 10 ký tự.");
    expect(validateForcedChange("tam", "mat-khau-moi-12", "mat-khau-moi-12")).toBeNull();
  });
});

describe("059 inviteSignupServerError", () => {
  it("map mã lỗi", () => {
    expect(inviteSignupServerError("username_taken", null)).toMatchObject({ message: "Username này đã có tài khoản.", field: "username", goLogin: true });
    expect(inviteSignupServerError("too_many_attempts", 900).message).toBe("Thử quá nhiều lần. Thử lại sau 15 phút.");
    expect(inviteSignupServerError("invalid_username", null).field).toBe("username");
    expect(inviteSignupServerError("password_too_short", null).field).toBe("password");
    expect(inviteSignupServerError("invalid_input", null).message).toBe("Dữ liệu gửi lên không hợp lệ.");
    expect(inviteSignupServerError("network", null)).toEqual(NETWORK_ERROR);
  });
});
