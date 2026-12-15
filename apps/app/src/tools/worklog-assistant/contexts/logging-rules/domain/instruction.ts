import { charLength } from "./rule-text.ts";

/** Giới hạn instruction (094 D-2, Câu hỏi 3): tối đa 4000 code point sau chuẩn hoá. */
export const MAX_INSTRUCTION_LENGTH = 4000;

export type InstructionError = "invalid_text" | "too_long";

export type InstructionParse = { readonly ok: true; readonly value: string } | { readonly ok: false; readonly code: InstructionError };

/** Ký tự điều khiển không được phép trong instruction: mọi ký tự điều khiển trừ `\t` (U+0009) và `\n` (U+000A). */
const INSTRUCTION_CONTROL_CHAR = /[\u0000-\u0008\u000B-\u001F\u007F]/;

/**
 * Chuẩn hoá instruction (094 D-2): NFC → `\r\n` và `\r` thành `\n` → trim đầu/cuối (khoảng trắng, dòng trống). Giữ nguyên dòng trống,
 * thụt lề, tab ở giữa. Thuần. Web dùng đúng luật này (test đối chiếu cùng bảng ca) để tự chuẩn hoá sau khi lưu.
 */
export function normalizeInstruction(raw: string): string {
  return raw.normalize("NFC").replace(/\r\n?/g, "\n").trim();
}

/** Kiểm + chuẩn hoá instruction (094 D-2): rỗng hợp lệ; còn ký tự điều khiển → `invalid_text` (trước `too_long`); > 4000 code point → `too_long`. */
export function parseInstruction(raw: string): InstructionParse {
  const value = normalizeInstruction(raw);
  if (INSTRUCTION_CONTROL_CHAR.test(value)) return { ok: false, code: "invalid_text" };
  if (charLength(value) > MAX_INSTRUCTION_LENGTH) return { ok: false, code: "too_long" };
  return { ok: true, value };
}
