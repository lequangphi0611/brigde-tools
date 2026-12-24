import { describe, expect, it } from "vitest";
import { linkParts } from "./link-parts.ts";

const links = (title: string) => linkParts(title).flatMap((p) => (p.link ? [p.text] : []));
const whole = (title: string) => linkParts(title).map((p) => p.text).join("");

describe("linkParts (146 AC-12)", () => {
  it.each([
    ["Xem https://example.com/a?b=1, rồi http://host-noi-bo:8080/x.", ["https://example.com/a?b=1", "http://host-noi-bo:8080/x"]],
    ["HTTPS://A.B/C", ["HTTPS://A.B/C"]],
    ["(xem https://a.b)", ["https://a.b"]],
    ["https://a.b/wiki/X_(y)", ["https://a.b/wiki/X_(y)"]],
    ["(https://a.b/x_(y)).", ["https://a.b/x_(y)"]],
    ["[https://a.b/c]!?", ["https://a.b/c"]],
    ["https://a.b/?q[0]=1", ["https://a.b/?q[0]=1"]],
    ["資料はhttps://a.b/xを見てください", ["https://a.b/x"]],
    ['<https://a.b> "https://c.d"', ["https://a.b", "https://c.d"]],
  ])("%s", (title, expected) => {
    expect(links(title)).toEqual(expected);
    expect(whole(title)).toBe(title);
  });

  it.each(["javascript:alert(1)", "ftp://a.b", "file:///c:/x", "www.a.b", "https://", "https://.", "https:///x", "https://user@host/x", "https://u:p@a.b", "không có gì", ""])("%j là chữ thường", (title) => {
    expect(links(title)).toEqual([]);
    expect(whole(title)).toBe(title);
  });

  it("không có link thì là một đoạn duy nhất", () => {
    expect(linkParts("Họp")).toEqual([{ text: "Họp", link: false }]);
  });
});
