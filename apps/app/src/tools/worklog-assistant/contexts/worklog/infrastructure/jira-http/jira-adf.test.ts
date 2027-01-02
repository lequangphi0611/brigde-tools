import { describe, expect, it } from "vitest";
import { worklogDescriptionOf } from "../../domain/jira-worklog.ts";
import { ADF_MAX_DEPTH, ADF_MAX_NODES, adfDocOf, adfPlainTextOf, isRichAdf, withPlainTextComment } from "./jira-adf.ts";

// ---- 113 D-2, AC-8: ADF → chữ ----
const doc = (...content: unknown[]) => ({ type: "doc", version: 1, content });
const p = (...content: unknown[]) => ({ type: "paragraph", content });
const t = (text: string, marks?: unknown[]) => (marks ? { type: "text", text, marks } : { type: "text", text });
const br = { type: "hardBreak" };
const li = (...content: unknown[]) => ({ type: "listItem", content });
const bullet = (...items: unknown[]) => ({ type: "bulletList", content: items });
const ordered = (attrs: unknown, ...items: unknown[]) => ({ type: "orderedList", ...(attrs === undefined ? {} : { attrs }), content: items });

describe("adfPlainTextOf (113 D-2, AC-8)", () => {
  it.each([
    ["chuỗi", "Sửa form"],
    ["null", null],
    ["undefined", undefined],
    ["số", 42],
    ["mảng", [p(t("a"))]],
    ["object không phải doc", p(t("a"))],
    ["doc không có content", { type: "doc", version: 1 }],
    ["doc content không phải mảng", { type: "doc", content: "a" }],
  ])("gốc %s → null", (_name, raw) => {
    expect(adfPlainTextOf(raw)).toBeNull();
  });

  it("doc rỗng → chuỗi rỗng", () => {
    expect(adfPlainTextOf(doc())).toBe("");
    expect(adfPlainTextOf(doc(p()))).toBe("");
  });

  it("paragraph + hardBreak; hai paragraph nối \\n; mark (strong, link) giữ chữ", () => {
    expect(adfPlainTextOf(doc(p(t("Sửa form "), t("đăng nhập", [{ type: "strong" }]), br, t("sao-mai/web#12"))))).toBe("Sửa form đăng nhập\nsao-mai/web#12");
    expect(adfPlainTextOf(doc(p(t("a")), p(t("b"))))).toBe("a\nb");
    expect(adfPlainTextOf(doc(p(t("xem "), t("PR", [{ type: "link", attrs: { href: "https://x.test/1" } }]))))).toBe("xem PR");
  });

  it("paragraph rỗng giữa hai paragraph bị bỏ", () => {
    expect(adfPlainTextOf(doc(p(t("a")), p(), p(t("b"))))).toBe("a\nb");
  });

  it("heading, blockquote, codeBlock, panel, expand", () => {
    expect(adfPlainTextOf(doc({ type: "heading", attrs: { level: 2 }, content: [t("Tiêu đề")] }, p(t("thân"))))).toBe("Tiêu đề\nthân");
    expect(adfPlainTextOf(doc({ type: "blockquote", content: [p(t("q1")), p(t("q2"))] }))).toBe("q1\nq2");
    expect(adfPlainTextOf(doc({ type: "codeBlock", attrs: { language: "ts" }, content: [t("const a = 1;\nconst b = 2;")] }))).toBe("const a = 1;\nconst b = 2;");
    expect(adfPlainTextOf(doc({ type: "panel", attrs: { panelType: "info" }, content: [p(t("lưu ý"))] }, { type: "expand", attrs: { title: "x" }, content: [p(t("chi tiết"))] }))).toBe("lưu ý\nchi tiết");
  });

  it("mention (attrs.text), emoji (attrs.text rồi shortName), inlineCard (attrs.url), status (attrs.text)", () => {
    expect(
      adfPlainTextOf(
        doc(p(t("Họp với "), { type: "mention", attrs: { id: "712020:x", text: "@Lan" } }, t(" về "), { type: "inlineCard", attrs: { url: "https://jira.e2e.test/browse/SM-3" } })),
      ),
    ).toBe("Họp với @Lan về https://jira.e2e.test/browse/SM-3");
    expect(adfPlainTextOf(doc(p({ type: "emoji", attrs: { shortName: ":smile:", text: "😄" } }, { type: "emoji", attrs: { shortName: ":tada:" } }, { type: "emoji", attrs: { text: "", shortName: ":ok:" } })))).toBe("😄:tada::ok:");
    expect(adfPlainTextOf(doc(p({ type: "status", attrs: { text: "DONE", color: "green" } })))).toBe("DONE");
  });

  it("date, media, mediaInline, rule bị bỏ", () => {
    expect(adfPlainTextOf(doc(p(t("hạn "), { type: "date", attrs: { timestamp: "1765411200000" } }, t(" xong"))))).toBe("hạn  xong");
    expect(adfPlainTextOf(doc(p(t("a")), { type: "rule" }, { type: "mediaSingle", content: [{ type: "media", attrs: { id: "m", type: "file" } }] }, p(t("b"))))).toBe("a\nb");
    expect(adfPlainTextOf(doc(p(t("x"), { type: "mediaInline", attrs: { id: "m" } })))).toBe("x");
  });

  it("bulletList '- '; orderedList '1. ', '2. '; attrs.order = 3 → '3. ', '4. '", () => {
    expect(adfPlainTextOf(doc(bullet(li(p(t("Chốt scope"))), li(p(t("Chia việc"))))))).toBe("- Chốt scope\n- Chia việc");
    expect(adfPlainTextOf(doc(ordered(undefined, li(p(t("một"))), li(p(t("hai"))))))).toBe("1. một\n2. hai");
    expect(adfPlainTextOf(doc(ordered({ order: 3 }, li(p(t("ba"))), li(p(t("bốn"))))))).toBe("3. ba\n4. bốn");
    expect(adfPlainTextOf(doc(ordered({ order: 0 }, li(p(t("không"))))))).toBe("0. không");
    for (const order of [-1, 1.5, "3", null]) expect(adfPlainTextOf(doc(ordered({ order }, li(p(t("a"))))))).toBe("1. a");
  });

  it("danh sách lồng: mục con là dòng kế tiếp có tiền tố của nó", () => {
    expect(adfPlainTextOf(doc(bullet(li(p(t("cha")), ordered(undefined, li(p(t("con 1"))), li(p(t("con 2"))))), li(p(t("kế"))))))).toBe("- cha\n1. con 1\n2. con 2\n- kế");
  });

  it("table: mỗi ô một dòng", () => {
    const cell = (type: string, text: string) => ({ type, content: [p(t(text))] });
    const table = { type: "table", content: [{ type: "tableRow", content: [cell("tableHeader", "A"), cell("tableHeader", "B")] }, { type: "tableRow", content: [cell("tableCell", "1"), cell("tableCell", "2")] }] };
    expect(adfPlainTextOf(doc(table))).toBe("A\nB\n1\n2");
  });

  it("node lạ có content → chữ của con; node lạ không content / phần tử không phải object → bỏ; attrs không phải chuỗi → bỏ", () => {
    expect(adfPlainTextOf(doc(p(t("a"), { type: "unknownInline", content: [t("b")] }, t("c"))))).toBe("abc");
    expect(adfPlainTextOf(doc({ type: "futureBlock", content: [t("x"), br, t("y")] }))).toBe("x\ny");
    expect(adfPlainTextOf(doc(p(t("a"), { type: "placeholder", attrs: { text: "gõ" } }, "chuỗi", 7, null, [t("z")], t("b"))))).toBe("ab");
    expect(adfPlainTextOf(doc(p({ type: "mention", attrs: { text: 7 } }, { type: "emoji", attrs: { text: null, shortName: {} } }, { type: "inlineCard", attrs: "x" }, { type: "status" }, t("ok"))))).toBe("ok");
    expect(adfPlainTextOf(doc(p({ type: "text", text: 5 }, t("ok"))))).toBe("ok");
  });

  it(`sâu 40 cấp hay 6000 node → không ném, trả chữ gom được trong trần (${ADF_MAX_DEPTH} cấp, ${ADF_MAX_NODES} node)`, () => {
    let deep: unknown = p(t("đáy"));
    for (let i = 0; i < 40; i++) deep = { type: "blockquote", content: [p(t(`L${40 - i}`)), deep] };
    const deepText = adfPlainTextOf(doc(deep));
    expect(typeof deepText).toBe("string");
    expect(deepText).toContain("L1");
    expect(deepText).not.toContain("đáy");

    const many = doc(...Array.from({ length: 6000 }, (_, i) => p(t(`d${i}`))));
    const manyText = adfPlainTextOf(many) ?? "";
    expect(manyText.startsWith("d0\nd1\n")).toBe(true);
    const lines = manyText.split("\n");
    expect(lines.length).toBeLessThan(6000);
    expect(lines.length).toBeGreaterThan(2000);
  });

  it.each([
    "Sửa form đăng nhập",
    "Dòng 1\nDòng 2 sao-mai/web#20",
    "a\n\nb",
    "dòng 1\n\n\ndòng 4 テスト 🙂",
    'Họp "daily" <b>QA</b>',
    `${"x".repeat(999)}y`,
  ])("khứ hồi: worklogDescriptionOf(adfPlainTextOf(adfDocOf(%j))) === s", (raw) => {
    const s = worklogDescriptionOf(raw);
    expect(s).not.toBeNull();
    expect(worklogDescriptionOf(adfPlainTextOf(adfDocOf(s!)))).toBe(s);
  });
});

describe("withPlainTextComment (113 D-2)", () => {
  it("thay comment ADF bằng chữ; comment vắng / sai dạng → null; không phải object → giữ nguyên", () => {
    expect(withPlainTextComment({ id: "1", comment: adfDocOf("a\nb") })).toEqual({ id: "1", comment: "a\nb" });
    expect(withPlainTextComment({ id: "1", comment: "chuỗi" })).toEqual({ id: "1", comment: null });
    expect(withPlainTextComment({ id: "1" })).toEqual({ id: "1", comment: null });
    expect(withPlainTextComment("x")).toBe("x");
    expect(withPlainTextComment(null)).toBeNull();
  });
});

describe("207 isRichAdf: mô tả có thứ mà chữ thuần không giữ", () => {
  const doc = (...content: unknown[]) => ({ type: "doc", version: 1, content });
  const p = (...content: unknown[]) => ({ type: "paragraph", content });
  const text = (t: string, extra: object = {}) => ({ type: "text", text: t, ...extra });

  it("chữ tool tự ghi, nhiều đoạn chữ trơn, thuộc tính Jira tự thêm, chuỗi Server, không có comment → false", () => {
    const plain = [adfDocOf("Sửa form\n\nđăng nhập"), adfDocOf(""), doc(p(text("a")), p()), doc({ type: "paragraph" }), doc({ ...p({ ...text("a"), marks: [] }, { type: "hardBreak", attrs: { text: "\n" } }), attrs: { localId: "x1" } }), "h1. *a*", null, undefined];
    for (const c of plain) expect(isRichAdf(c), JSON.stringify(c)).toBe(false);
  });

  it.each([
    ["ảnh", doc(p(text("a")), { type: "mediaSingle", content: [{ type: "media", attrs: { id: "1" } }] })],
    ["thẻ link", doc(p(text("a")), { type: "blockCard", attrs: { url: "https://x.invalid" } })],
    ["link trên chữ", doc(p(text("a", { marks: [{ type: "link", attrs: { href: "https://x.invalid" } }] })))],
    ["chữ đậm", doc(p(text("a", { marks: [{ type: "strong" }] })))],
    ["ngày", doc(p(text("a"), { type: "date", attrs: { timestamp: "1" } }))],
    ["danh sách", doc({ type: "bulletList", content: [{ type: "listItem", content: [p(text("a"))] }] })],
    ["căn lề", doc({ ...p(text("a")), attrs: { textAlign: "center" } })],
    ["khối lạ", doc({ type: "extension" })],
    ["không phải doc", { type: "paragraph", content: [] }],
  ])("%s → true", (_what, raw) => {
    expect(isRichAdf(raw)).toBe(true);
  });
});
