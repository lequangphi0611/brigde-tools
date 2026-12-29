import { describe, expect, it } from "vitest";
import { mergeSetup, parseSetup, renderSetup, type SetupContent } from "./setup-file.ts";

const content = (o: Partial<SetupContent> = {}): SetupContent => ({ sources: [{ on: true, path: "/r/projects" }], projects: [{ on: false, path: "/viec/app", about: "3 session" }, { on: false, path: "/viec/shop" }], terms: [], ...o });
const parsed = (text: string, platform = "linux") => {
  const r = parseSetup(text, platform);
  if (!r.ok) throw new Error(JSON.stringify(r.problems));
  return r.setup;
};
const problems = (text: string, platform = "linux") => {
  const r = parseSetup(text, platform);
  return r.ok ? [] : r.problems;
};

describe("file cài đặt (203 AC-1, AC-2)", () => {
  it("bản tool viết ra: nguồn đã chọn, không dự án nào được phép", () => {
    const s = parsed(renderSetup(content()));
    expect(s).toMatchObject({ sources: [{ path: "/r/projects" }], allowed: [], terms: [] });
  });

  it("đánh dấu rồi đọc lại; từ phải che ở mục 3; bản Notepad (BOM, CRLF) cũng đọc được", () => {
    const text = `\uFEFF${renderSetup(content()).replace("[ ] /viec/app", "[X] /viec/app").replaceAll("\n", "\r\n")}Công ty Hoa Mai\r\nsơn\r\n`;
    expect(parsed(text)).toMatchObject({ allowed: [["viec", "app"]], terms: ["Công ty Hoa Mai", "sơn"] });
  });

  it("đường dẫn tự thêm, có ngoặc kép, kiểu Windows đều được; không có ngoặc vuông là chọn", () => {
    const s = parsed('== 1. x\n[x] "C:\\Users\\an\\.claude\\projects"\n[ ] C:/Users/khac/.claude/projects\n== 2. x\nD:\\viec\\app\n', "win32");
    expect(s.sources).toHaveLength(1);
    expect(s.allowed).toEqual([["d:", "viec", "app"]]);
    expect(s.allowedLines).toEqual([5]);
  });

  it("dấu lạ thì hỏi lại chứ không đoán; dòng sai báo số dòng, không báo nội dung", () => {
    expect(problems("== 2. x\n[v] /viec/app\n[x]\n[x] app\n[x] /home/an\n[x] /viec/../b")).toEqual([
      { line: 2, kind: "mark" },
      { line: 3, kind: "mark" },
      { line: 4, kind: "project", reason: "not_absolute" },
      { line: 5, kind: "project", reason: "too_broad" },
      { line: 6, kind: "project", reason: "dot_segment" },
    ]);
    expect(problems("/viec/app\n== 3. x\nxy")).toEqual([{ line: 1, kind: "place" }]);
    expect(problems(`== 3. x\n${"xy".repeat(101)}`)).toEqual([{ line: 2, kind: "term" }]);
    expect(problems("== 2. x\n[x] /viec/app", "win32")).toEqual([]);
    expect(problems("== 1. x\n[x] thu-muc")).toMatchObject([{ line: 2, kind: "source" }]);
  });

  it("tìm lại: giữ dấu, giữ từ, giữ thứ lần này không thấy; thứ mới thì chưa chọn", () => {
    const old = renderSetup(content({ projects: [{ on: true, path: "/viec/app" }, { on: true, path: "/viec/cu" }], sources: [{ on: false, path: "/r/projects" }, { on: true, path: "/r2/projects" }], terms: ["hoa mai"] }));
    const s = mergeSetup(old, content());
    expect(s.projects.map((p) => [p.path, p.on])).toEqual([["/viec/app", true], ["/viec/shop", false], ["/viec/cu", true]]);
    expect(s.sources.map((p) => [p.path, p.on])).toEqual([["/r/projects", false], ["/r2/projects", true]]);
    expect(s.terms).toEqual(["hoa mai"]);
    expect(mergeSetup(null, content())).toEqual(content());
  });

  it("không thấy gì thì chỉ cách tự thêm, và file đó vẫn đọc được", () => {
    expect(parsed(renderSetup({ sources: [], projects: [], terms: [], notes: ["Distro X đang tắt"] }))).toMatchObject({ sources: [], allowed: [] });
  });

  it("dự án không đánh dấu được trả riêng, để thắng thư mục cha đã đánh dấu", () => {
    expect(parsed("== 2. x\n[x] /viec\n[ ] /viec/khach\n[ ] /home/an")).toMatchObject({ allowed: [["viec"]], denied: [["viec", "khach"]] });
  });

  it("từ phải che: gõ kiểu nào cũng ra đúng từ, tách theo dấu phẩy", () => {
    expect(parsed('== 3. x\nhoa mai, sao bien\n"Biển Xanh"\n[x] bimat\n- anh Tùng;\n林\nabc # khách cũ').terms).toEqual(["hoa mai", "sao bien", "Biển Xanh", "bimat", "anh Tùng", "林", "abc"]);
  });

  it("từ sẽ không che được thì báo dòng, không im lặng bỏ qua", () => {
    expect(problems("== 3. x\n#hoa mai\nhoa mai (khách)\na\n--")).toEqual([
      { line: 2, kind: "term_note" },
      { line: 3, kind: "term_brackets" },
      { line: 4, kind: "term_unusable" },
      { line: 5, kind: "term_unusable" },
    ]);
  });

  it("tìm lại không tự chọn thư mục chỉ khác hoa thường ở Linux; Windows thì là một; hai dòng trái nhau thì là không chọn", () => {
    const again = (old: string, now: string) => mergeSetup(old, content({ projects: [{ on: false, path: now }] })).projects.map((p) => [p.path, p.on]);
    expect(again("== 2. x\n[x] /home/an/app", "/home/an/App")).toEqual([["/home/an/App", false], ["/home/an/app", true]]);
    expect(again("== 2. x\n[x] d:/viec/app", "D:\\Viec\\App")).toEqual([["D:\\Viec\\App", true]]);
    expect(again("== 2. x\n[ ] /viec/a\n[x] /viec/a", "/viec/a")).toEqual([["/viec/a", false]]);
  });
});
