import { describe, expect, it } from "vitest";
import { checkPaste, pasteRoom, splitPaste } from "./paste-lines.ts";

const titles = (text: string) => splitPaste(text)?.map((l) => l.title);

describe("splitPaste (146 AC-21)", () => {
  it("tách theo mọi kiểu xuống dòng, bỏ dòng trống và khoảng trắng hai đầu, giữ số dòng gốc", () => {
    expect(splitPaste("  Gọi khách  \r\n\r\nGửi báo giá\r \tĐặt lịch \n")).toEqual([
      { line: 1, title: "Gọi khách" },
      { line: 3, title: "Gửi báo giá" },
      { line: 4, title: "Đặt lịch" },
    ]);
    expect(titles("a\u2028b\nc")).toEqual(["a b", "c"]);
  });

  it("tối đa một dòng có chữ thì không hỏi", () => {
    expect(splitPaste("Một dòng")).toBeNull();
    expect(splitPaste("Một dòng\r\n")).toBeNull();
    expect(splitPaste("\n  \nMột dòng\n\n")).toBeNull();
    expect(splitPaste(" \n \n")).toBeNull();
  });
});

describe("checkPaste (146 AC-22)", () => {
  const lines = (text: string) => splitPaste(text)!;

  it("dòng quá dài: số dòng đếm cả dòng trống, độ dài đếm theo code point", () => {
    expect(checkPaste(lines(`một\n\n${"𠮷".repeat(245)}\nbốn`), 200)).toEqual({ kind: "too_long", line: 3, length: 245 });
    expect(checkPaste(lines(`một\n${"a".repeat(200)}`), 200).kind).toBe("ok");
  });

  it("không đủ chỗ: chỉ đếm dòng có chữ", () => {
    expect(checkPaste(lines("a\n\nb\nc"), 2)).toEqual({ kind: "no_room", room: 2, count: 3 });
    expect(checkPaste(lines("a\n\nb"), 2)).toEqual({ kind: "ok", titles: ["a", "b"] });
    expect(checkPaste(lines("a\nb"), 0)).toEqual({ kind: "no_room", room: 0, count: 2 });
  });

  it("số còn chỗ không âm (sticky vượt 200 được sau hoàn tác)", () => {
    expect(pasteRoom(198)).toBe(2);
    expect(pasteRoom(203)).toBe(0);
  });
});
