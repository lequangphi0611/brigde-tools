import { describe, expect, it } from "vitest";
import { MAX_INSTRUCTION_LENGTH, normalizeInstruction, parseInstruction } from "./instruction.ts";

/**
 * Bảng ca chuẩn hoá instruction (094 AC-7). Web (`normalizeInstruction` phía web, AC-12) dùng ĐÚNG bảng này (chép nguyên văn): cùng đầu vào →
 * cùng đầu ra. Sửa một bên thì sửa cả hai.
 */
const INSTRUCTION_NORMALIZATION_CASES: ReadonlyArray<readonly [string, string]> = [
  ["", ""],
  ["   ", ""],
  ["\n\n  \t\n", ""],
  ["  a  ", "a"],
  ["a\r\nb", "a\nb"],
  ["a\rb", "a\nb"],
  ["a\r\n\r\nb", "a\n\nb"],
  ["\r\n  x\r\n", "x"],
  ["a\n\n\nb", "a\n\n\nb"],
  ["a\n\tb  c", "a\n\tb  c"],
  ["  \t  thụt lề\n    dòng sau  ", "thụt lề\n    dòng sau"],
  ["Họp", "Họp"],
  [" x ", "x"],
  ["a\u0007b", "a\u0007b"],
  ["😀 b", "😀 b"],
  ["  Comment: [{ticket}] mô tả ngắn\n\nHọp: log vào ticket họp, làm tròn 15 phút  \n", "Comment: [{ticket}] mô tả ngắn\n\nHọp: log vào ticket họp, làm tròn 15 phút"],
];

describe("094 normalizeInstruction (D-2, AC-7)", () => {
  it.each(INSTRUCTION_NORMALIZATION_CASES)("%j → %j", (raw, expected) => {
    expect(normalizeInstruction(raw)).toBe(expected);
  });
});

describe("094 parseInstruction (D-2, AC-7)", () => {
  it("rỗng hợp lệ; tab và xuống dòng hợp lệ; giá trị trả về đã chuẩn hoá", () => {
    expect(parseInstruction("")).toEqual({ ok: true, value: "" });
    expect(parseInstruction("  \r\n")).toEqual({ ok: true, value: "" });
    expect(parseInstruction(" a\tb\r\nc ")).toEqual({ ok: true, value: "a\tb\nc" });
  });

  it.each(["\u0000", "\u0008", "\u000B", "\u000C", "\u001F", "\u007F"])("ký tự điều khiển %j ở giữa → invalid_text", (ch) => {
    expect(parseInstruction(`a${ch}b`)).toEqual({ ok: false, code: "invalid_text" });
  });

  it("invalid_text đứng trước too_long", () => {
    expect(parseInstruction(`${"a".repeat(MAX_INSTRUCTION_LENGTH + 10)}\u0001`)).toEqual({ ok: false, code: "invalid_text" });
  });

  it("4000 / 4001 code point → hợp lệ / too_long; ký tự ngoài BMP đếm 1; khoảng trắng hai đầu không tính", () => {
    expect(MAX_INSTRUCTION_LENGTH).toBe(4000);
    expect(parseInstruction("a".repeat(4000))).toMatchObject({ ok: true });
    expect(parseInstruction("a".repeat(4001))).toEqual({ ok: false, code: "too_long" });
    expect(parseInstruction("😀".repeat(4000))).toMatchObject({ ok: true });
    expect(parseInstruction("😀".repeat(4001))).toEqual({ ok: false, code: "too_long" });
    expect(parseInstruction(`  \n${"a".repeat(4000)}\n  `)).toMatchObject({ ok: true });
    expect(parseInstruction("ọ".repeat(4000))).toMatchObject({ ok: true });
  });
});
