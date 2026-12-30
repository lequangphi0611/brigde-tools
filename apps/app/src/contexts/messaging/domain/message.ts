/** Mức tin (223, ADR-0087): `info` nằm trong mục Tin nhắn; `important` còn hiện thanh ngang tới khi người nhận bấm "Đã hiểu". */
export type MessageLevel = "info" | "important";

/** Trần nội dung, đếm theo code point sau khi chuẩn hoá: một emoji thường là một ký tự, không phải hai như `length`. */
export const MAX_BODY_CHARS = 1000;

export type CheckBodyResult = { readonly ok: true; readonly body: string } | { readonly ok: false; readonly error: "body_required" | "body_too_long" };

/** Ký tự điều khiển trừ xuống dòng và tab (không hiện được, và `\0` làm SQLite đọc cụt chuỗi), và nửa ký tự lẻ (lưu xong thành ký tự khác). */
const UNSTORABLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]|\p{Cs}/gu;
/** Chỉ gồm khoảng trắng và ký tự không nhìn thấy (vd U+200B). */
const INVISIBLE = /^[\p{Z}\p{C}]*$/u;

/** Chuẩn hoá và kiểm nội dung: mọi kiểu xuống dòng thành `\n`, bỏ ký tự không lưu được, cắt khoảng trắng hai đầu, rồi mới đếm. Chữ thường, không định dạng. */
export function checkBody(raw: string): CheckBodyResult {
  const body = raw.replace(/\r\n?/g, "\n").replace(UNSTORABLE, "").trim();
  if (INVISIBLE.test(body)) return { ok: false, error: "body_required" };
  if ([...body].length > MAX_BODY_CHARS) return { ok: false, error: "body_too_long" };
  return { ok: true, body };
}
