import { describe, expect, it } from "vitest";
import { batchReferenceProblems, unreleasedStories } from "./release-rules.ts";
import type { WhatsNewBatch, WhatsNewEntry, WhatsNewStoryDraft } from "./whats-new.ts";

const entry: WhatsNewEntry = { tool: "translator", audience: "everyone", kind: "feature", text: "Giờ bạn ghim được issue lên đầu Inbox." };
const note = (story: string): WhatsNewStoryDraft => ({ story, draft: { entries: [entry] } });
const noNote = (story: string): WhatsNewStoryDraft => ({ story, draft: { noNote: "Chỉ đổi phần nền, người dùng không thấy gì." } });
const batch = (id: string, publish: boolean, stories: string[]): WhatsNewBatch => ({ id, date: id.slice(0, 10), publish, stories, entries: publish ? [entry] : [] });

const drafts = [note("130"), note("131"), noNote("132"), note("133")];
const A = batch("2026-12-30-a", true, ["130"]);
const B = batch("2026-12-31-b", false, ["131"]);

describe("unreleasedStories (122, AC-6)", () => {
  it("nháp có ghi chú chưa thuộc đợt nào (đợt bỏ qua cũng tính là đã xử lý)", () => {
    expect(unreleasedStories(drafts, [A, B])).toEqual(["133"]);
  });

  it("không có đợt nào: mọi nháp có ghi chú, theo thứ tự nháp", () => {
    expect(unreleasedStories(drafts, [])).toEqual(["130", "131", "133"]);
  });

  it("không có nháp nào", () => {
    expect(unreleasedStories([], [A, B])).toEqual([]);
  });
});

describe("batchReferenceProblems (122, AC-7)", () => {
  it("mọi tham chiếu đúng → rỗng", () => {
    expect(batchReferenceProblems(drafts, [A, B])).toEqual([]);
    expect(batchReferenceProblems([], [])).toEqual([]);
  });

  it("đợt gom story không có nháp", () => {
    const problems = batchReferenceProblems(drafts, [batch("2026-12-30-c", true, ["140"])]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ story: "140", batchIds: ["2026-12-30-c"] });
    expect(problems[0]?.message).toContain("2026-12-30-c");
    expect(problems[0]?.message).toContain('"140"');
    expect(problems[0]?.message).toContain("không có nháp");
  });

  it("đợt gom nháp không có note", () => {
    const problems = batchReferenceProblems(drafts, [batch("2026-12-30-c", true, ["132"])]);
    expect(problems).toHaveLength(1);
    expect(problems[0]?.message).toContain("2026-12-30-c");
    expect(problems[0]?.message).toContain('"132"');
    expect(problems[0]?.message).toContain("không có ghi chú để gom");
  });

  it("story nằm trong hai đợt", () => {
    const A2 = batch("2026-12-30-a", true, ["130"]);
    const B2 = batch("2026-12-31-b", false, ["130"]);
    const problems = batchReferenceProblems(drafts, [A2, B2]);
    expect(problems).toHaveLength(1);
    expect(problems[0]?.message).toContain('"130"');
    expect(problems[0]?.message).toContain("2026-12-30-a");
    expect(problems[0]?.message).toContain("2026-12-31-b");
    expect(problems[0]?.batchIds).toEqual(["2026-12-30-a", "2026-12-31-b"]);
  });

  it("hai nháp cùng số story (số mơ hồ)", () => {
    const problems = batchReferenceProblems([note("130"), noNote("130")], []);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ story: "130", batchIds: [] });
    expect(problems[0]?.message).toContain('"130"');
  });
});
