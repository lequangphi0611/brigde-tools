/** Username GitHub tự khai (029, D-2). Hàm thuần: ca sai trả mã, không ném. */
export type ParseUsernameResult =
  | { readonly ok: true; readonly username: string; readonly usernameKey: string }
  | { readonly ok: false; readonly error: "invalid_username" };

const MAX_LENGTH = 39;
const SHAPE = /^[A-Za-z0-9](?:[A-Za-z0-9_-]*[A-Za-z0-9])?$/;

/** Khoá so trùng username (không phân biệt hoa thường) của chuỗi người dùng gõ. */
export function usernameKeyOf(typed: string): string {
  return typed.trim().toLowerCase();
}

export function parseUsername(input: string): ParseUsernameResult {
  const username = input.trim();
  if (username.length < 1 || username.length > MAX_LENGTH || !SHAPE.test(username) || username.includes("--")) {
    return { ok: false, error: "invalid_username" };
  }
  return { ok: true, username, usernameKey: username.toLowerCase() };
}
