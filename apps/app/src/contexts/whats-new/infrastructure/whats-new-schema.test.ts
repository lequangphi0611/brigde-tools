import { describe, expect, it } from "vitest";
import { parseWhatsNewBatch, parseWhatsNewDraft } from "./whats-new-schema.ts";

/** Danh sách tool hợp lệ truyền vào như dữ liệu (test không import `server/`). */
const TOOLS = ["app", "translator", "worklog-assistant"];
const TEXT = "Giờ bạn ghim được issue lên đầu Inbox bằng nút ghim ở mỗi dòng.";
const entry = (over: Record<string, unknown> = {}) => ({ tool: "translator", audience: "everyone", kind: "feature", text: TEXT, ...over });
const draft = (value: unknown) => parseWhatsNewDraft(JSON.stringify(value), TOOLS);

const problemsOf = (r: { ok: boolean; problems?: readonly string[] }): readonly string[] => {
  expect(r.ok).toBe(false);
  return r.problems ?? [];
};

describe("parseWhatsNewDraft: có ghi chú (122, AC-1)", () => {
  it("một mục hợp lệ giữ nguyên bốn thuộc tính", () => {
    const r = draft({ entries: [entry()] });
    expect(r).toEqual({ ok: true, value: { entries: [{ tool: "translator", audience: "everyone", kind: "feature", text: TEXT }] } });
  });

  it("BOM ở đầu nội dung được bỏ qua", () => {
    expect(parseWhatsNewDraft(`\uFEFF${JSON.stringify({ entries: [entry()] })}`, TOOLS).ok).toBe(true);
  });

  it("3 mục ok; tool app + audience admin + kind fix ok", () => {
    expect(draft({ entries: [entry(), entry(), entry()] }).ok).toBe(true);
    expect(draft({ entries: [entry({ tool: "app", audience: "admin", kind: "fix" })] }).ok).toBe(true);
  });
});

describe("parseWhatsNewDraft: không có note (122, AC-2)", () => {
  it("giữ nguyên lý do", () => {
    const reason = "Chỉ thêm kiểm tự động cho ghi chú, người dùng không thấy gì khác.";
    expect(draft({ noNote: reason })).toEqual({ ok: true, value: { noNote: reason } });
  });

  it("lý do có từ kỹ thuật vẫn ok", () => {
    expect(draft({ noNote: "Chỉ thêm migration cho bảng mới." }).ok).toBe(true);
    expect(draft({ noNote: "Chỉ refactor phần nền, không đổi gì." }).ok).toBe(true);
  });

  it.each([
    ["rỗng", { noNote: "" }],
    ["khoảng trắng đầu", { noNote: "  có khoảng trắng đầu" }],
    ["301 ký tự", { noNote: "a".repeat(301) }],
    ["xuống dòng", { noNote: "Lý do dòng một\nlý do dòng hai" }],
    ["object rỗng", {}],
    ["cả entries lẫn noNote", { entries: [entry()], noNote: "Lý do đủ dài để hợp lệ." }],
  ])("%s → lỗi, không ném", (_name, value) => {
    expect(problemsOf(draft(value)).length).toBeGreaterThan(0);
  });
});

describe("parseWhatsNewDraft: mục sai (122, AC-3)", () => {
  it.each([
    ["entries rỗng", { entries: [] }, "entries"],
    ["4 mục", { entries: [entry(), entry(), entry(), entry()] }, "entries"],
    ["tool admin", { entries: [entry({ tool: "admin" })] }, "entries[0].tool"],
    ["tool prompt-coach", { entries: [entry({ tool: "prompt-coach" })] }, "entries[0].tool"],
    ["audience member", { entries: [entry({ audience: "member" })] }, "entries[0].audience"],
    ["kind chore", { entries: [entry({ kind: "chore" })] }, "entries[0].kind"],
    ["thiếu text", { entries: [{ tool: "translator", audience: "everyone", kind: "feature" }] }, "entries[0].text"],
    ["text 9 ký tự", { entries: [entry({ text: "a".repeat(9) })] }, "entries[0].text"],
    ["text 201 ký tự", { entries: [entry({ text: "a".repeat(201) })] }, "entries[0].text"],
    ["text có xuống dòng", { entries: [entry({ text: "Dòng một đủ dài\nDòng hai" })] }, "entries[0].text"],
    ["text có khoảng trắng đầu", { entries: [entry({ text: ` ${TEXT}` })] }, "entries[0].text"],
    ["text có khoảng trắng cuối", { entries: [entry({ text: `${TEXT} ` })] }, "entries[0].text"],
    ["text có backtick", { entries: [entry({ text: "Giờ bạn bấm `Ghim` ở mỗi dòng" })] }, "entries[0].text"],
    ["text có <", { entries: [entry({ text: "Giờ bạn thấy <b> ở mỗi dòng" })] }, "entries[0].text"],
    ["text có >", { entries: [entry({ text: "Giờ bạn bấm Mở > Ghim ở mỗi dòng" })] }, "entries[0].text"],
    ["mục có trường thừa link", { entries: [entry({ link: "/inbox" })] }, "entries[0]"],
    ["mục thứ hai sai", { entries: [entry(), entry({ text: "ngắn" })] }, "entries[1].text"],
  ])("%s → lỗi nêu %j", (_name, value, path) => {
    const problems = problemsOf(draft(value));
    expect(problems.some((p) => p.startsWith(`${path}:`))).toBe(true);
  });

  it("trường thừa nêu tên trường", () => {
    expect(problemsOf(draft({ entries: [entry({ link: "/inbox" })] }))).toContain('entries[0]: trường thừa "link"');
  });

  it("tool sai rất dài: thông báo cắt giá trị còn khoảng 40 ký tự", () => {
    const long = `tool-${"x".repeat(200)}`;
    const msg = problemsOf(draft({ entries: [entry({ tool: long })] })).find((p) => p.startsWith("entries[0].tool:"));
    expect(msg).toBeDefined();
    expect(msg).not.toContain(long);
    expect(msg).toContain(`"${long.slice(0, 40)}…"`);
    expect(msg).toContain("hợp lệ: app, translator, worklog-assistant");
  });

  it("tool sai ngắn: nêu nguyên giá trị", () => {
    expect(problemsOf(draft({ entries: [entry({ tool: "admin" })] }))).toContain(
      'entries[0].tool: tool "admin" không hợp lệ (hợp lệ: app, translator, worklog-assistant)',
    );
  });

  it.each([["chuỗi", "x"], ["số", 1], ["null", null], ["mảng", []]])("mục là %s → lỗi tiếng Việt 'phải là object'", (_name, value) => {
    expect(problemsOf(draft({ entries: [value] }))).toEqual(["entries[0]: phải là object"]);
  });

  it("nội dung không phải JSON → invalid_json", () => {
    expect(parseWhatsNewDraft("{ entries: ", TOOLS)).toEqual({ ok: false, problems: ["invalid_json"] });
  });

  it.each([["mảng", []], ["chuỗi", "x"], ["null", null]])("gốc là %s → lỗi", (_name, value) => {
    expect(problemsOf(draft(value)).length).toBeGreaterThan(0);
  });

  it("thông báo lỗi không lặp lại toàn bộ nội dung file", () => {
    const long = `Giờ app chạy migration ${"rất nhanh và gọn gàng ".repeat(10)}`;
    const content = JSON.stringify({ entries: [entry({ text: long })] });
    for (const p of problemsOf(parseWhatsNewDraft(content, TOOLS))) {
      expect(p).not.toContain(content);
      expect(p).not.toContain(long);
    }
  });

  it("từ cấm trong text: vấn đề nêu vị trí mục và từ (AC-5)", () => {
    const problems = problemsOf(draft({ entries: [entry(), entry({ text: "Giờ app chạy migration nhanh hơn" })] }));
    expect(problems).toContain('entries[1].text: từ cấm "migration"');
  });
});

describe("parseWhatsNewBatch (122, AC-4)", () => {
  const batch = (over: Record<string, unknown> = {}) => ({
    id: "2026-12-30-release-notes",
    date: "2026-12-30",
    publish: true,
    stories: ["130", "120a"],
    entries: [entry(), entry({ tool: "app", audience: "admin", kind: "fix" })],
    ...over,
  });
  const parse = (value: unknown) => parseWhatsNewBatch(JSON.stringify(value), TOOLS);

  it("đợt hợp lệ", () => {
    const r = parse(batch());
    expect(r.ok).toBe(true);
    expect(r.ok && r.value.stories).toEqual(["130", "120a"]);
  });

  it("publish false với entries rỗng ok; publish true với 6 mục ok; BOM ok", () => {
    expect(parse(batch({ publish: false, entries: [] })).ok).toBe(true);
    expect(parse(batch({ entries: Array.from({ length: 6 }, () => entry()) })).ok).toBe(true);
    expect(parseWhatsNewBatch(`\uFEFF${JSON.stringify(batch())}`, TOOLS).ok).toBe(true);
  });

  it.each([
    ["publish true và entries rỗng", batch({ entries: [] }), "entries"],
    ["7 mục", batch({ entries: Array.from({ length: 7 }, () => entry()) }), "entries"],
    ["stories rỗng", batch({ stories: [] }), "stories"],
    ["stories trùng", batch({ stories: ["130", "130"] }), "stories[1]"],
    ["story 13", batch({ stories: ["13"] }), "stories[0]"],
    ["story abc", batch({ stories: ["abc"] }), "stories[0]"],
    ["id lệch date", batch({ id: "2026-12-31-x" }), "id"],
    ["id có chữ hoa", batch({ id: "2026-12-30-Release" }), "id"],
    ["id có dấu cách", batch({ id: "2026-12-30-release notes" }), "id"],
    ["id dài 61 ký tự", batch({ id: `2026-12-30-${"a".repeat(50)}` }), "id"],
    ["date 2026-02-30", batch({ id: "2026-02-30-x", date: "2026-02-30" }), "date"],
    ["publish là chuỗi", batch({ publish: "true" }), "publish"],
    ["trường thừa", batch({ version: 1 }), "(gốc)"],
    ["mục có từ cấm", batch({ entries: [entry(), entry({ text: "Giờ trang Inbox dùng React mới" })] }), "entries[1].text"],
    ["mục có tool sai", batch({ entries: [entry({ tool: "admin" })] }), "entries[0].tool"],
  ])("%s → lỗi nêu %j", (_name, value, path) => {
    const problems = problemsOf(parse(value));
    expect(problems.some((p) => p.startsWith(`${path}:`))).toBe(true);
  });

  it("JSON hỏng → invalid_json", () => {
    expect(parseWhatsNewBatch("not json", TOOLS)).toEqual({ ok: false, problems: ["invalid_json"] });
  });
});
