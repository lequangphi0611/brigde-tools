import { describe, expect, it } from "vitest";
import { WHATS_NEW_FIX_LINE_TEXT, batchReferenceProblems, mergedFixEntry, unreleasedStories, whatsNewGatherPlan } from "./release-rules.ts";
import { type WhatsNewBatch, type WhatsNewEntry, type WhatsNewStoryDraft, entryTextProblems } from "./whats-new.ts";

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

const fix = (tool: string, audience: "everyone" | "admin" = "everyone"): WhatsNewEntry => ({ tool, audience, kind: "fix", text: `Sửa lỗi ở ${tool} cho ${audience}.` });
const feat = (tool: string, audience: "everyone" | "admin" = "everyone", text = `Tính năng mới ở ${tool} cho ${audience}.`): WhatsNewEntry => ({
  tool,
  audience,
  kind: "feature",
  text,
});
const noteOf = (story: string, entries: WhatsNewEntry[]): WhatsNewStoryDraft => ({ story, draft: { entries } });

describe("mergedFixEntry (124, D-1, AC-2): dòng sửa lỗi gộp tất định", () => {
  it("không có mục fix nào → null", () => {
    expect(mergedFixEntry([])).toBeNull();
    expect(mergedFixEntry([feat("translator"), feat("app", "admin")])).toBeNull();
  });

  it("mọi mục fix cùng tool → tool đó; khác tool → app", () => {
    expect(mergedFixEntry([fix("translator"), feat("worklog-assistant"), fix("translator")])?.tool).toBe("translator");
    expect(mergedFixEntry([fix("translator"), fix("worklog-assistant")])?.tool).toBe("app");
    expect(mergedFixEntry([fix("app"), fix("translator")])?.tool).toBe("app");
  });

  it("mọi mục fix là admin → admin; lẫn everyone → everyone (mục feature không tính)", () => {
    expect(mergedFixEntry([fix("translator", "admin"), fix("app", "admin"), feat("app", "everyone")])?.audience).toBe("admin");
    expect(mergedFixEntry([fix("translator", "admin"), fix("translator", "everyone")])?.audience).toBe("everyone");
    expect(mergedFixEntry([fix("translator")])?.audience).toBe("everyone");
  });

  it("kind fix, câu cố định \"Sửa một số lỗi.\" qua entryTextProblems", () => {
    expect(WHATS_NEW_FIX_LINE_TEXT).toBe("Sửa một số lỗi.");
    expect(entryTextProblems(WHATS_NEW_FIX_LINE_TEXT)).toEqual([]);
    expect(mergedFixEntry([fix("translator", "admin")])).toEqual({ tool: "translator", audience: "admin", kind: "fix", text: "Sửa một số lỗi." });
  });
});

describe("whatsNewGatherPlan (124, D-1, AC-1, AC-2, AC-5)", () => {
  const d201 = noteOf("201", [feat("translator", "everyone", "Mục 201.")]);
  const d202 = noteOf("202", [feat("app", "admin", "Mục 202."), fix("translator")]);
  const d203 = noNote("203");
  const d204 = noteOf("204", [feat("worklog-assistant"), fix("worklog-assistant", "admin")]);
  const skipped = batch("2026-12-20-a", false, ["204"]);

  it("stories chưa phát hành theo thứ tự nháp; features kèm story, giữ thứ tự; fixLine chỉ từ story chưa phát hành", () => {
    const plan = whatsNewGatherPlan([d201, d202, d203, d204], [skipped]);
    expect(plan.stories).toEqual(["201", "202"]);
    expect(plan.features).toEqual([
      { story: "201", ...feat("translator", "everyone", "Mục 201.") },
      { story: "202", ...feat("app", "admin", "Mục 202.") },
    ]);
    // Mục fix của 204 (đã thuộc đợt bỏ qua, admin) không tính: chỉ còn fix translator/everyone của 202.
    expect(plan.fixLine).toEqual({ tool: "translator", audience: "everyone", kind: "fix", text: WHATS_NEW_FIX_LINE_TEXT });
  });

  it("không có gì để gom → stories [], features [], fixLine null", () => {
    expect(whatsNewGatherPlan([d203, d204], [skipped])).toEqual({ stories: [], features: [], fixLine: null });
    expect(whatsNewGatherPlan([], [])).toEqual({ stories: [], features: [], fixLine: null });
  });

  it("chỉ có mục fix → features [], fixLine có", () => {
    const plan = whatsNewGatherPlan([noteOf("205", [fix("translator"), fix("worklog-assistant", "admin")])], []);
    expect(plan).toEqual({ stories: ["205"], features: [], fixLine: { tool: "app", audience: "everyone", kind: "fix", text: WHATS_NEW_FIX_LINE_TEXT } });
  });
});
