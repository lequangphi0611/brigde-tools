import { describe, expect, it } from "vitest";
import {
  type WhatsNewBatch,
  batchDateProblems,
  batchIdProblems,
  batchProblems,
  entryTextProblems,
  hasNote,
  isCalendarDate,
  isStoryNumber,
  noNoteReasonProblems,
  storyNumberOfDir,
} from "./whats-new.ts";

const OK_TEXT = "Giờ bạn ghim được issue lên đầu Inbox bằng nút ghim ở mỗi dòng.";

describe("entryTextProblems (122, AC-3 phần text)", () => {
  it("câu hợp lệ không có vấn đề", () => {
    expect(entryTextProblems(OK_TEXT)).toEqual([]);
    expect(entryTextProblems("a".repeat(10))).toEqual([]);
    expect(entryTextProblems("a".repeat(200))).toEqual([]);
  });

  it("đếm theo ký tự, không theo đơn vị UTF-16", () => {
    expect(entryTextProblems("ồ".repeat(10))).toEqual([]);
    expect(entryTextProblems("😀".repeat(10))).toEqual([]);
  });

  it.each([
    ["9 ký tự", "a".repeat(9), "ngắn hơn 10"],
    ["201 ký tự", "a".repeat(201), "dài hơn 200"],
    ["xuống dòng", "Dòng một đủ dài\nDòng hai", "một dòng"],
    ["\\r", "Dòng một đủ dài\rDòng hai", "một dòng"],
    ["tab", "Dòng một\tđủ dài rồi", "một dòng"],
    ["khoảng trắng đầu", " Giờ bạn ghim được issue.", "khoảng trắng"],
    ["khoảng trắng cuối", "Giờ bạn ghim được issue. ", "khoảng trắng"],
    ["backtick", "Giờ bạn bấm `Ghim` ở mỗi dòng", '"`"'],
    ["<", "Giờ bạn thấy <b>Ghim</b> ở mỗi dòng", '"<"'],
    [">", "Giờ bạn bấm Mở > Ghim ở mỗi dòng", '">"'],
    ["từ cấm", "Giờ app chạy migration nhanh hơn", 'từ cấm "migration"'],
  ])("%s → có vấn đề", (_name, text, part) => {
    const problems = entryTextProblems(text);
    expect(problems.join(" | ")).toContain(part);
  });

  it("vấn đề không lặp lại cả câu", () => {
    const text = `${"Giờ bạn ghim được issue lên đầu Inbox ".repeat(6)}rồi`;
    for (const p of entryTextProblems(text)) expect(p).not.toContain(text);
  });
});

describe("noNoteReasonProblems (122, AC-2)", () => {
  it("lý do hợp lệ, kể cả có từ kỹ thuật", () => {
    expect(noNoteReasonProblems("Chỉ thêm kiểm tự động cho ghi chú, người dùng không thấy gì khác.")).toEqual([]);
    expect(noNoteReasonProblems("Chỉ refactor và thêm migration, không đổi màn hình.")).toEqual([]);
    expect(noNoteReasonProblems("a".repeat(300))).toEqual([]);
  });

  it.each([
    ["rỗng", ""],
    ["khoảng trắng đầu", "  có khoảng trắng đầu"],
    ["301 ký tự", "a".repeat(301)],
    ["xuống dòng", "Lý do dòng một\nlý do dòng hai"],
  ])("%s → có vấn đề", (_name, reason) => {
    expect(noNoteReasonProblems(reason).length).toBeGreaterThan(0);
  });
});

describe("số story, ngày, id đợt (122, AC-4 phần id/date)", () => {
  it("isStoryNumber", () => {
    for (const ok of ["130", "120a", "054b"]) expect(isStoryNumber(ok)).toBe(true);
    for (const bad of ["13", "abc", "1300", "120A", "120ab", ""]) expect(isStoryNumber(bad)).toBe(false);
  });

  it("storyNumberOfDir", () => {
    expect(storyNumberOfDir("122-whats-new-format")).toBe("122");
    expect(storyNumberOfDir("120a-revoke")).toBe("120a");
    expect(storyNumberOfDir("README.md")).toBeNull();
    expect(storyNumberOfDir("12-x")).toBeNull();
    expect(storyNumberOfDir("_template.md")).toBeNull();
  });

  it("isCalendarDate", () => {
    for (const ok of ["2026-12-30", "2024-02-29", "2000-02-29", "2026-01-31"]) expect(isCalendarDate(ok)).toBe(true);
    for (const bad of ["2026-02-30", "2026-02-29", "1900-02-29", "2026-13-01", "2026-00-10", "2026-04-31", "2026-1-01", "30-12-2026", ""]) {
      expect(isCalendarDate(bad)).toBe(false);
    }
    expect(batchDateProblems("2026-02-30").length).toBe(1);
    expect(batchDateProblems("2026-12-30")).toEqual([]);
  });

  it("batchIdProblems", () => {
    expect(batchIdProblems("2026-12-30-release-notes")).toEqual([]);
    expect(batchIdProblems("2026-12-30-A").length).toBeGreaterThan(0);
    expect(batchIdProblems("2026-12-30-co cach").length).toBeGreaterThan(0);
    expect(batchIdProblems("2026-12-30-").length).toBeGreaterThan(0);
    expect(batchIdProblems("release-notes").length).toBeGreaterThan(0);
    const id60 = `2026-12-30-${"a".repeat(49)}`;
    expect(id60).toHaveLength(60);
    expect(batchIdProblems(id60)).toEqual([]);
    expect(batchIdProblems(`${id60}b`).join(" ")).toContain("dài hơn 60");
  });
});

describe("batchProblems (122, AC-4 chéo trường)", () => {
  const entry = { tool: "translator", audience: "everyone", kind: "feature", text: OK_TEXT } as const;
  const base: WhatsNewBatch = { id: "2026-12-30-release-notes", date: "2026-12-30", publish: true, stories: ["130", "120a"], entries: [entry] };

  it("đợt hợp lệ", () => {
    expect(batchProblems(base)).toEqual([]);
    expect(batchProblems({ ...base, publish: false, entries: [] })).toEqual([]);
  });

  it("id không khớp date", () => {
    expect(batchProblems({ ...base, id: "2026-12-31-x" })).toEqual(['id: 10 ký tự đầu phải bằng date "2026-12-30"']);
  });

  it("story sai dạng / trùng", () => {
    expect(batchProblems({ ...base, stories: ["13"] })[0]).toMatch(/^stories\[0\]: /);
    expect(batchProblems({ ...base, stories: ["abc"] })[0]).toMatch(/^stories\[0\]: /);
    expect(batchProblems({ ...base, stories: ["130", "130"] })).toEqual(['stories[1]: story "130" bị trùng']);
  });

  it("đợt phát hành không có mục", () => {
    expect(batchProblems({ ...base, entries: [] })).toEqual(["entries: đợt phát hành cần ít nhất 1 mục"]);
  });
});

describe("hasNote", () => {
  it("phân biệt hai dạng nháp", () => {
    expect(hasNote({ entries: [] })).toBe(true);
    expect(hasNote({ noNote: "Lý do đủ dài để hợp lệ" })).toBe(false);
  });
});
