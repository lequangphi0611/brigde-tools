import { describe, expect, it } from "vitest";
import { mentionedLoginKeys } from "./mentions.ts";

describe("105 AC-1 mentionedLoginKeys", () => {
  it("khoá chữ thường, theo thứ tự xuất hiện", () => {
    expect(mentionedLoginKeys("cc @Fake-User と @dn-github")).toEqual(["fake-user", "dn-github"]);
  });

  it("dấu câu kết thúc login", () => {
    for (const text of ["@fake-user.", "(@fake-user)", "@fake-user、", "確認@fake-user確認"]) expect(mentionedLoginKeys(text)).toEqual(["fake-user"]);
  });

  it("email, inline code, code rào (kể cả chưa đóng), code thụt → không", () => {
    for (const text of ["mail a@fake-user.jp", "`@fake-user`", "```\n@fake-user\n```", "~~~\n@fake-user", "    @fake-user", "``x ` @fake-user``"]) {
      expect(mentionedLoginKeys(text)).toEqual([]);
    }
  });

  it("team, login sai cú pháp → không; `_` hợp lệ", () => {
    expect(mentionedLoginKeys("@acme/web-team")).toEqual([]);
    expect(mentionedLoginKeys("@ab_cd")).toEqual(["ab_cd"]);
    expect(mentionedLoginKeys("@-x")).toEqual([]);
    expect(mentionedLoginKeys("@")).toEqual([]);
    expect(mentionedLoginKeys(`@${"a".repeat(40)}`)).toEqual([]);
    expect(mentionedLoginKeys(`@${"a".repeat(39)}`)).toEqual(["a".repeat(39)]);
    expect(mentionedLoginKeys("@a--b")).toEqual([]);
  });

  it("trích dẫn giữ; trùng (khác hoa thường) gộp", () => {
    expect(mentionedLoginKeys("> @fake-user")).toEqual(["fake-user"]);
    expect(mentionedLoginKeys("@fake-user @FAKE-USER")).toEqual(["fake-user"]);
  });

  it("ngoài code block vẫn đếm; code thụt không ngắt đoạn văn; backtick lẻ không nuốt văn bản sau", () => {
    expect(mentionedLoginKeys("```\n@a\n```\n@b")).toEqual(["b"]);
    expect(mentionedLoginKeys("đoạn văn\n    @tanaka")).toEqual(["tanaka"]);
    expect(mentionedLoginKeys("x ` y @tanaka")).toEqual(["tanaka"]);
    expect(mentionedLoginKeys("```\n@a\n~~~\n@b")).toEqual([]);
  });

  it("dòng ``` có backtick phía sau trên cùng dòng là inline code, không mở rào (CommonMark: info string không chứa backtick)", () => {
    expect(mentionedLoginKeys("```@x``` cc\n@fake-user")).toEqual(["fake-user"]);
    expect(mentionedLoginKeys("```npm run build``` で失敗します @tanaka")).toEqual(["tanaka"]);
    expect(mentionedLoginKeys("``` js `x`\n@a")).toEqual(["a"]);
    // Info string không backtick vẫn mở rào; rào ~~~ được phép có backtick trong info string.
    expect(mentionedLoginKeys("```ts\n@a\n```\n@b")).toEqual(["b"]);
    expect(mentionedLoginKeys("~~~ `x`\n@a\n~~~\n@b")).toEqual(["b"]);
  });

  it("bỏ mention trong HTML comment (kể cả nhiều dòng); `<!--` không đóng giữ nguyên", () => {
    expect(mentionedLoginKeys("<!-- @a -->@b")).toEqual(["b"]);
    expect(mentionedLoginKeys("<!--\n記入例: @template-user\n-->\n@fake-user")).toEqual(["fake-user"]);
    expect(mentionedLoginKeys("<!-- @a --> @b <!-- @c -->")).toEqual(["b"]);
    expect(mentionedLoginKeys("```\n<!--\n```\n@a -->")).toEqual(["a"]);
    expect(mentionedLoginKeys("@x <!-- @a")).toEqual(["x", "a"]);
  });
});
