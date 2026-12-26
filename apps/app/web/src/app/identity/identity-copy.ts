/** Copy của form đăng nhập/thiết lập/đổi mật khẩu (spec 029, mục UI) và hàm kiểm ở web. Logic thuần, có test. */

export interface FormError {
  readonly message: string;
  /** Dòng phụ `t-meta`. */
  readonly hint?: string;
  /** Chỉ chọn một ô để focus. */
  readonly field?: "username" | "password" | "confirm" | "current";
  /** 409 ở /setup: hiện link "Đi tới đăng nhập". */
  readonly goLogin?: boolean;
}

export const NETWORK_ERROR: FormError = { message: "Không kết nối được app.", hint: "Kiểm tra app còn đang chạy rồi thử lại." };

export const USERNAME_RULE = "Username không hợp lệ: chỉ gồm chữ, số, `-`, `_`, tối đa 39 ký tự, không bắt đầu hay kết thúc bằng `-` hoặc `_`, không có `--`.";

/** Số ký tự (code point sau NFC), cùng cách đếm của server. */
export function passwordLength(value: string): number {
  return [...value.normalize("NFC")].length;
}

export function minutesLeft(retryAfterSec: number | null): number {
  return Math.max(1, Math.ceil((retryAfterSec ?? 0) / 60));
}

/** Kiểm ở web trước khi gửi, theo thứ tự username → độ dài → khớp. */
export function validateSetup(username: string, password: string, confirm: string): FormError | null {
  if (username.trim() === "") return { message: "Nhập username GitHub.", field: "username" };
  const len = passwordLength(password);
  if (len < 10) return { message: "Mật khẩu cần ít nhất 10 ký tự.", field: "password" };
  if (len > 128) return { message: "Mật khẩu tối đa 128 ký tự.", field: "password" };
  if (password !== confirm) return { message: "Hai mật khẩu không khớp.", field: "confirm" };
  return null;
}

export function setupServerError(code: string): FormError {
  switch (code) {
    case "invalid_username": return { message: USERNAME_RULE, field: "username" };
    case "password_too_short": return { message: "Mật khẩu cần ít nhất 10 ký tự.", field: "password" };
    case "password_too_long": return { message: "Mật khẩu tối đa 128 ký tự.", field: "password" };
    case "password_same_as_username": return { message: "Mật khẩu không được trùng username.", field: "password" };
    case "already_set_up": return { message: "App đã có admin.", hint: "Có người vừa tạo admin trên máy này.", goLogin: true };
    case "invalid_input": return { message: "Dữ liệu gửi lên không hợp lệ.", hint: "Tải lại trang rồi thử lại." };
    default: return NETWORK_ERROR;
  }
}

export function validateLogin(username: string, password: string): FormError | null {
  return username.trim() === "" || password === "" ? { message: "Nhập username và mật khẩu.", field: username.trim() === "" ? "username" : "password" } : null;
}

export function loginServerError(code: string, retryAfterSec: number | null): FormError {
  switch (code) {
    case "invalid_credentials": return { message: "Sai username hoặc mật khẩu.", field: "password" };
    case "account_locked": return { message: "Tài khoản đã bị khoá.", hint: "Liên hệ admin để mở lại.", field: "password" };
    case "too_many_attempts": return { message: `Sai quá nhiều lần. Thử lại sau ${minutesLeft(retryAfterSec)} phút.`, hint: "Đăng nhập tạm khoá cho username này trên máy này.", field: "password" };
    case "invalid_input": return { message: "Dữ liệu gửi lên không hợp lệ.", hint: "Tải lại trang rồi thử lại." };
    default: return NETWORK_ERROR;
  }
}

export function validatePasswordChange(current: string, next: string, confirm: string): FormError | null {
  if (current === "") return { message: "Nhập mật khẩu hiện tại.", field: "current" };
  const len = passwordLength(next);
  if (len < 10) return { message: "Mật khẩu mới cần ít nhất 10 ký tự.", field: "password" };
  if (len > 128) return { message: "Mật khẩu mới tối đa 128 ký tự.", field: "password" };
  if (next !== confirm) return { message: "Hai mật khẩu mới không khớp.", field: "confirm" };
  return null;
}

export function passwordChangeServerError(code: string, retryAfterSec: number | null): FormError {
  switch (code) {
    case "wrong_current_password": return { message: "Mật khẩu hiện tại không đúng.", field: "current" };
    case "password_too_short": return { message: "Mật khẩu mới cần ít nhất 10 ký tự.", field: "password" };
    case "password_too_long": return { message: "Mật khẩu mới tối đa 128 ký tự.", field: "password" };
    case "password_same_as_username": return { message: "Mật khẩu mới không được trùng username.", field: "password" };
    case "password_unchanged": return { message: "Mật khẩu mới phải khác mật khẩu hiện tại.", field: "password" };
    case "too_many_attempts": return { message: `Sai quá nhiều lần. Thử lại sau ${minutesLeft(retryAfterSec)} phút.`, field: "current" };
    case "invalid_input": return { message: "Dữ liệu gửi lên không hợp lệ.", hint: "Tải lại trang rồi thử lại." };
    default: return NETWORK_ERROR;
  }
}

/** Dòng `login-forgot` (060): trỏ tới CLI khôi phục trên máy chạy app. */
export const FORGOT_PASSWORD_COPY = "Quên mật khẩu? Nhờ admin cấp mật khẩu tạm.";
/** Dòng phụ dành cho admin (190 A11): lệnh nằm riêng để dòng đầu đủ nghĩa với member. */
export const FORGOT_PASSWORD_ADMIN_HINT = { lead: "Admin chạy trên máy cài app: ", command: "bridge-tools.cmd user reset-password <username>" } as const;

/** Lỗi trang buộc đổi mật khẩu: nhắc lại không khớp dùng chữ riêng ("Mật khẩu nhập lại không khớp."). */
export function validateForcedChange(current: string, next: string, confirm: string): FormError | null {
  const invalid = validatePasswordChange(current, next, confirm);
  return invalid?.field === "confirm" ? { message: "Mật khẩu nhập lại không khớp.", field: "confirm" } : invalid;
}

/** Lỗi gửi form tạo tài khoản qua link mời (059). `invite_unavailable` do trang xử lý (chuyển trạng thái), không qua đây. */
export function inviteSignupServerError(code: string, retryAfterSec: number | null): FormError {
  switch (code) {
    case "username_taken": return { message: "Username này đã có tài khoản.", hint: "Nếu đó là bạn, hãy đăng nhập. Nếu không, kiểm tra lại username GitHub.", field: "username", goLogin: true };
    case "too_many_attempts": return { message: `Thử quá nhiều lần. Thử lại sau ${minutesLeft(retryAfterSec)} phút.`, hint: "Việc tạo tài khoản tạm khoá trên máy này." };
    case "invalid_username":
    case "password_too_short":
    case "password_too_long":
    case "password_same_as_username":
    case "invalid_input": return setupServerError(code);
    default: return NETWORK_ERROR;
  }
}
