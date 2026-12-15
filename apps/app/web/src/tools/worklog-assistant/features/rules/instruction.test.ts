import { describe, expect, it } from "vitest";
import { instructionCount, instructionRows, normalizeInstruction } from "./instruction.ts";

/**
 * Bảng ca chuẩn hoá instruction dùng chung với server (094 AC-7, AC-12): chép NGUYÊN VĂN từ
 * `apps/app/src/tools/worklog-assistant/contexts/logging-rules/domain/instruction.test.ts` (`INSTRUCTION_NORMALIZATION_CASES`).
 * Sửa một bên thì sửa cả bên kia.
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

describe("094 AC-12 normalizeInstruction (cùng bảng ca với server)", () => {
  it.each(INSTRUCTION_NORMALIZATION_CASES)("%j → %j", (raw, expected) => {
    expect(normalizeInstruction(raw)).toBe(expected);
  });
});

describe("094 bộ đếm instruction", () => {
  it("đếm code point sau chuẩn hoá; ký tự ngoài BMP đếm 1; quá 4000 có đuôi quá M", () => {
    expect(instructionCount("")).toEqual({ count: 0, over: false, text: "0 / 4000 ký tự" });
    expect(instructionCount("  😀 b \n")).toEqual({ count: 3, over: false, text: "3 / 4000 ký tự" });
    expect(instructionCount("x".repeat(4000))).toEqual({ count: 4000, over: false, text: "4000 / 4000 ký tự" });
    expect(instructionCount("x".repeat(4001))).toEqual({ count: 4001, over: true, text: "4001 / 4000 ký tự · quá 1" });
    expect(instructionCount("😀".repeat(4002)).text).toBe("4002 / 4000 ký tự · quá 2");
  });

  it("số dòng của ô: tối thiểu 6, số dòng + 1, tối đa 20", () => {
    expect(instructionRows("")).toBe(6);
    expect(instructionRows("a\nb\nc\nd\ne\nf")).toBe(7);
    expect(instructionRows("\n".repeat(40))).toBe(20);
  });
});
