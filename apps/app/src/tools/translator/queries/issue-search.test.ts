import { describe, expect, it } from "vitest";
import { matchIssueSearch, normalizeSearchText, parseIssueSearch, type IssueSearchRow } from "./issue-search.ts";

const row = (number: number | null, titles: string[] = [], repo: string | null = "acme/web"): IssueSearchRow => ({ repo, number, titles });
const hit = (q: string, r: IssueSearchRow) => {
  const s = parseIssueSearch(q);
  return s ? matchIssueSearch(s, r) : null;
};
const matches = (q: string, r: IssueSearchRow) => hit(q, r)?.matched === true;

describe("010 AC-1 parseIssueSearch / matchIssueSearch", () => {
  it("rỗng và khoảng trắng → null", () => {
    expect(parseIssueSearch("")).toBeNull();
    expect(parseIssueSearch("   ")).toBeNull();
  });

  it("#12 và ＃１２ → số 12 ở mọi repo, không khớp 120 hay title chứa 12", () => {
    for (const q of ["#12", "＃１２"]) {
      expect(parseIssueSearch(q)).toEqual({ kind: "number", number: 12 });
      expect(matches(q, row(12, ["x"], "acme/web"))).toBe(true);
      expect(matches(q, row(12, ["x"], "acme/api"))).toBe(true);
      expect(matches(q, row(120, ["x"]))).toBe(false);
      expect(matches(q, row(40, ["12月の障害"]))).toBe(false);
    }
  });

  it("repo#số: chỉ đúng repo, không phân biệt hoa thường", () => {
    for (const q of ["acme/web#12", "ACME/Web#12"]) {
      expect(matches(q, row(12, [], "acme/web"))).toBe(true);
      expect(matches(q, row(12, [], "acme/api"))).toBe(false);
      expect(matches(q, row(13, [], "acme/web"))).toBe(false);
      expect(matches(q, row(12, [], null))).toBe(false);
    }
  });

  it("12 → số (byNumber true) hoặc chuỗi con title (byNumber false)", () => {
    expect(hit("12", row(12, ["x"]))).toEqual({ matched: true, byNumber: true });
    expect(hit("12", row(40, ["12月の障害"]))).toEqual({ matched: true, byNumber: false });
    expect(matches("12", row(120, ["別の課題"]))).toBe(false);
  });

  it("title Nhật: half-width khớp, hiragana không khớp kana", () => {
    const r = row(1, ["ログイン画面が崩れる"]);
    expect(matches("ログイン", r)).toBe(true);
    expect(matches("ﾛｸﾞｲﾝ", r)).toBe(true);
    expect(matches("ろぐいん", r)).toBe(false);
  });

  it("Latin full-width và hoa thường", () => {
    const r = row(1, ["APIの認証エラー"]);
    expect(matches("ＡＰＩ", r)).toBe(true);
    expect(matches("api", r)).toBe(true);
  });

  it("title Việt: không bỏ dấu, NFD khớp NFC", () => {
    const r = row(1, ["ログイン画面が崩れる", "Màn hình đăng nhập bị vỡ"]);
    expect(matches("ĐĂNG NHẬP", r)).toBe(true);
    expect(matches("đăng nhập", r)).toBe(true);
    expect(matches("dang nhap", r)).toBe(false);
    expect(matches("đăng nhập".normalize("NFD"), r)).toBe(true);
  });

  it("nhiều mảnh: AND, mảnh có thể khớp hai ngôn ngữ", () => {
    const r = row(1, ["ログイン画面が崩れる", "Màn hình đăng nhập bị vỡ"]);
    expect(matches("ログイン vỡ", r)).toBe(true);
    expect(matches("ログイン xyz", r)).toBe(false);
  });

  it("dòng không title và không number không khớp mọi từ khoá", () => {
    const r = row(null, [], null);
    for (const q of ["x", "12", "#12", "acme/web#12", "a b"]) expect(matches(q, r)).toBe(false);
  });

  it("khoảng trắng hai đầu và giữa các mảnh không đổi kết quả", () => {
    const r = row(1, ["ログイン画面が崩れる", "Màn hình đăng nhập bị vỡ"]);
    expect(parseIssueSearch("  ログイン   vỡ ")).toEqual(parseIssueSearch("ログイン vỡ"));
    expect(matches("  ログイン \t  vỡ  ", r)).toBe(true);
    expect(normalizeSearchText("  a   B ")).toBe("a b");
  });
});
