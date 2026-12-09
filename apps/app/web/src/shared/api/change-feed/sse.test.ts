import { describe, expect, it } from "vitest";
import { createSseParser, parseChangeTopics, type SseEvent } from "./sse.ts";

function parse(chunks: string[]): SseEvent[] {
  const out: SseEvent[] = [];
  const p = createSseParser((e) => out.push(e));
  for (const c of chunks) p.push(c);
  return out;
}

describe("createSseParser", () => {
  it("bỏ retry/comment, đọc event change", () => {
    expect(parse(["retry: 2000\n\n: hello\n\n: ping\n\nevent: change\ndata: {\"topics\":[\"a\"]}\n\n"])).toEqual([{ event: "change", data: '{"topics":["a"]}' }]);
  });

  it("message bị cắt ở ranh giới đoạn bất kỳ, CRLF", () => {
    const text = "event: change\r\ndata: {\"topics\":[\"x\"]}\r\n\r\nevent: change\ndata: 2\n\n";
    for (let i = 1; i < text.length; i++) {
      expect(parse([text.slice(0, i), text.slice(i)])).toEqual([
        { event: "change", data: '{"topics":["x"]}' },
        { event: "change", data: "2" },
      ]);
    }
  });

  it("nhiều dòng data nối bằng xuống dòng; thiếu event là message", () => {
    expect(parse(["data: a\ndata: b\n\n"])).toEqual([{ event: "message", data: "a\nb" }]);
  });
});

describe("parseChangeTopics", () => {
  it("đọc topics; sai dạng → []", () => {
    expect(parseChangeTopics('{"topics":["a","b"]}')).toEqual(["a", "b"]);
    expect(parseChangeTopics('{"topics":["a",1]}')).toEqual(["a"]);
    expect(parseChangeTopics("nope")).toEqual([]);
    expect(parseChangeTopics("null")).toEqual([]);
    expect(parseChangeTopics("{}")).toEqual([]);
  });
});
