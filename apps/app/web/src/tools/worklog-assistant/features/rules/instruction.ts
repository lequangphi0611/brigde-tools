/**
 * Instruction của bộ rule phía web (094 D-2, D-7). Cùng luật với server (`contexts/logging-rules/domain/instruction.ts`; web không import
 * server): sau `200` form lấy `normalizeInstruction(instruction đã gửi)` vì response `PUT /rules` giữ hình dạng 093 (không có instruction).
 * Bảng ca đối chiếu chép nguyên văn ở `instruction.test.ts`.
 */

/** Giới hạn instruction: tối đa 4000 code point sau chuẩn hoá (chỉ để hiện bộ đếm; client không chặn Lưu, server kiểm). */
export const MAX_INSTRUCTION_LENGTH = 4000;

/** NFC → `\r\n` và `\r` thành `\n` → trim đầu/cuối. Giữ dòng trống, thụt lề, tab ở giữa. */
export function normalizeInstruction(raw: string): string {
  return raw.normalize("NFC").replace(/\r\n?/g, "\n").trim();
}

export interface InstructionCount {
  /** Số code point của `normalizeInstruction(giá trị ô)` (ký tự ngoài BMP đếm 1). */
  readonly count: number;
  readonly over: boolean;
  /** "N / 4000 ký tự" hoặc "N / 4000 ký tự · quá M". */
  readonly text: string;
}

/** Bộ đếm dưới ô instruction (mục UI 094): quá 4000 chỉ đổi màu + đuôi "quá M", không phải lỗi. */
export function instructionCount(value: string): InstructionCount {
  const count = [...normalizeInstruction(value)].length;
  const over = count > MAX_INSTRUCTION_LENGTH;
  return { count, over, text: over ? `${count} / ${MAX_INSTRUCTION_LENGTH} ký tự · quá ${count - MAX_INSTRUCTION_LENGTH}` : `${count} / ${MAX_INSTRUCTION_LENGTH} ký tự` };
}

/** `rows` của `textarea` instruction: max(6, số dòng + 1), tối đa 20. */
export const instructionRows = (value: string): number => Math.min(20, Math.max(6, value.split("\n").length + 1));
