import { describe, expect, it } from "vitest";
import { WHATS_NEW_COVERAGE_START, WHATS_NEW_EXEMPT_STORIES, doneStoriesIn, storiesMissingDraft } from "./draft-coverage.ts";
import { isStoryNumber } from "./whats-new.ts";

describe("doneStoriesIn (128, AC-1)", () => {
  it("đọc ô đầu dạng `<số story> ✅`, theo thứ tự, bỏ trùng; bỏ qua ô khác, câu văn, khối code rào", () => {
    const md = [
      "# Roadmap",
      "",
      "| # | Story | Trạng thái |",
      "|---|---|---|",
      "| 143 ✅ | Sửa CI | xong |",
      "| 120a ✅ | Tách | xong |",
      "  |129✅|Thụt đầu, không khoảng trắng|",
      "| 012 ✅ | Lần một |",
      "| 131 | Chưa xong |",
      "| ~~016~~ | Bỏ |",
      "| R1 ✅ | Mốc |",
      "| – | Gạch |",
      "| 130 | Có ✅ ở ô khác |",
      "✅ **Đạt 2026-11-27**",
      "```",
      "| 999 ✅ | trong khối code |",
      "```",
      "| 012 ✅ | Lần hai |",
    ].join("\n");

    const done = doneStoriesIn(md);

    expect(done).toEqual(["143", "120a", "129", "012"]);
    for (const s of ["131", "016", "R1", "130", "999"]) expect(done).not.toContain(s);
  });

  it("chấp nhận khối code rào có ngôn ngữ và CRLF", () => {
    expect(doneStoriesIn("```md\r\n| 998 ✅ |\r\n```\r\n| 150 ✅ | x |\r\n")).toEqual(["150"]);
  });

  it("markdown rỗng → []", () => {
    expect(doneStoriesIn("")).toEqual([]);
  });
});

describe("storiesMissingDraft (128, AC-4 phần thuần)", () => {
  it("story ✅ ngoài tập miễn mà không có file nháp; sắp tăng dần theo chuỗi, bỏ trùng", () => {
    const missing = storiesMissingDraft(["210", "200", "001", "205", "207b", "205", "201"], new Set(["200", "201"]), ["001"]);
    expect(missing).toEqual(["205", "207b", "210"]);
  });

  it("story miễn có nháp cũng không sao; không story ✅ → []", () => {
    expect(storiesMissingDraft(["001"], new Set(["001"]), ["001"])).toEqual([]);
    expect(storiesMissingDraft([], new Set(), WHATS_NEW_EXEMPT_STORIES)).toEqual([]);
  });

  it("so chuỗi chính xác: nháp của 120 không phủ 120a", () => {
    expect(storiesMissingDraft(["120a"], new Set(["120"]), [])).toEqual(["120a"]);
  });
});

describe("tập miễn đóng băng (128, AC-8, D-1)", () => {
  it("đúng 96 số story, không trùng, đúng dạng", () => {
    expect(WHATS_NEW_EXEMPT_STORIES).toHaveLength(96);
    expect(new Set(WHATS_NEW_EXEMPT_STORIES).size).toBe(96);
    expect(WHATS_NEW_EXEMPT_STORIES.filter((s) => !isStoryNumber(s))).toEqual([]);
  });

  it("phần 3 chữ số của mọi số < WHATS_NEW_COVERAGE_START (122)", () => {
    expect(WHATS_NEW_COVERAGE_START).toBe(122);
    expect(WHATS_NEW_EXEMPT_STORIES.filter((s) => Number(s.slice(0, 3)) >= WHATS_NEW_COVERAGE_START)).toEqual([]);
  });

  it('có "001", "121", "120a"; không có "122", "143"', () => {
    for (const s of ["001", "121", "120a"]) expect(WHATS_NEW_EXEMPT_STORIES).toContain(s);
    for (const s of ["122", "143"]) expect(WHATS_NEW_EXEMPT_STORIES).not.toContain(s);
  });
});
