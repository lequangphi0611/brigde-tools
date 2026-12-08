/** Chính sách mật khẩu (029, D-3). Hàm thuần: chuẩn hoá NFC, đếm theo code point, giữ khoảng trắng. */
export type PasswordPolicyError = "password_too_short" | "password_too_long" | "password_same_as_username";

export type PasswordPolicyResult = { readonly ok: true; readonly password: string } | { readonly ok: false; readonly error: PasswordPolicyError };

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

/** Dạng chuẩn của mật khẩu (NFC); mọi băm và so sánh dùng dạng này. */
export function normalizePassword(password: string): string {
  return password.normalize("NFC");
}

export function checkPasswordPolicy(password: string, username: string): PasswordPolicyResult {
  const normalized = normalizePassword(password);
  const length = [...normalized].length;
  if (length < PASSWORD_MIN_LENGTH) return { ok: false, error: "password_too_short" };
  if (length > PASSWORD_MAX_LENGTH) return { ok: false, error: "password_too_long" };
  if (normalized.toLowerCase() === username.trim().toLowerCase()) return { ok: false, error: "password_same_as_username" };
  return { ok: true, password: normalized };
}
