import { describe, expect, it } from "vitest";
import { LineSplitter, type SplitLine } from "./line-splitter.ts";

const enc = new TextEncoder();
function split(text: string, chunk: number, max?: number): { lines: SplitLine[]; tail: SplitLine | null } {
  const s = new LineSplitter(max);
  const bytes = enc.encode(text);
  const lines: SplitLine[] = [];
  for (let i = 0; i < bytes.length; i += chunk) lines.push(...s.push(bytes.subarray(i, i + chunk)));
  return { lines, tail: s.tail() };
}
const texts = (l: readonly SplitLine[]) => l.map((x) => (x.kind === "line" ? x.text : "<dài>"));

describe("cắt dòng (200 AC-7)", () => {
  it.each([1, 2, 3, 7, 1000])("mọi cỡ khối (%i) cho cùng kết quả, tiếng Việt và emoji không vỡ", (chunk) => {
    const { lines, tail } = split("một đường\n\n🙂 hai\r\nba", chunk);
    expect(texts(lines)).toEqual(["một đường", "", "🙂 hai\r"]);
    expect(tail).toEqual({ kind: "line", text: "ba", endOffset: enc.encode("một đường\n\n🙂 hai\r\nba").length });
  });

  it("endOffset là vị trí byte ngay sau dấu xuống dòng", () => {
    for (const chunk of [1, 4, 100]) expect(split("ab\ncđ\n", chunk).lines.map((l) => l.endOffset)).toEqual([3, 7]);
  });

  it("file kết thúc trọn dòng, hoặc rỗng, không có phần đuôi", () => {
    expect(split("a\n", 10).tail).toBeNull();
    expect(split("", 10).tail).toBeNull();
  });

  it.each([1, 3, 100])("dòng quá trần bị bỏ, dòng sau vẫn đúng (khối %i)", (chunk) => {
    const { lines, tail } = split("0123456789\nok\n0123456789", chunk, 5);
    expect(texts(lines)).toEqual(["<dài>", "ok"]);
    expect(tail?.kind).toBe("too_long");
    expect(lines.map((l) => l.endOffset)).toEqual([11, 14]);
  });

  it("không giữ tham chiếu tới bộ đệm mà người gọi dùng lại", () => {
    const s = new LineSplitter();
    const buffer = enc.encode("abc");
    expect([...s.push(buffer)]).toEqual([]);
    buffer.fill(120);
    expect([...s.push(enc.encode("d\n"))]).toEqual([{ kind: "line", text: "abcd", endOffset: 5 }]);
  });
});
