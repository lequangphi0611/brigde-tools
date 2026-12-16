import { describe, expect, it } from "vitest";
import { checkDue, effectiveGitHubLogin, githubLoginStatus, parseGitHubLoginInput, type GitHubLoginCheck } from "./github-login.ts";

describe("104 AC-1 nhập GitHub login và login hiệu lực", () => {
  const parse = (input: string) => parseGitHubLoginInput(input, "dong-nghiep");

  it("bỏ khoảng trắng và một @ đầu", () => {
    expect(parse("  @dn-github ")).toEqual({ ok: true, githubLogin: "dn-github" });
    expect(parse("ab_cd")).toEqual({ ok: true, githubLogin: "ab_cd" });
    expect(parse("@@ab")).toEqual({ ok: false, error: "invalid_github_login" });
  });

  it("rỗng hoặc trùng username (không phân biệt hoa thường) → null", () => {
    for (const input of ["", "   ", "@", "DONG-NGHIEP", "@dong-nghiep", " Dong-Nghiep "]) expect(parse(input), input).toEqual({ ok: true, githubLogin: null });
  });

  it("sai cú pháp → invalid_github_login", () => {
    for (const input of ["a b", "-abc", "abc-", "a--b", "a/b", "x".repeat(40), "_ab", "ab_"]) expect(parse(input), input).toEqual({ ok: false, error: "invalid_github_login" });
    expect(parse("x".repeat(39))).toEqual({ ok: true, githubLogin: "x".repeat(39) });
  });

  it("login hiệu lực = login tự đặt, không thì username", () => {
    expect(effectiveGitHubLogin({ username: "dong-nghiep", githubLogin: null })).toBe("dong-nghiep");
    expect(effectiveGitHubLogin({ username: "dong-nghiep", githubLogin: "dn-github" })).toBe("dn-github");
  });
});

describe("104 AC-2 trạng thái và cần tra lại", () => {
  const account = { username: "Abc", githubLogin: null };
  const T = "2026-12-01T03:00:00.000Z";
  const at = (ms: number) => new Date(new Date(T).getTime() + ms).toISOString();
  const MIN = 60_000;
  const HOUR = 60 * MIN;
  const check = (patch: Partial<GitHubLoginCheck>): GitHubLoginCheck => ({ userId: 1, loginKey: "abc", result: "matched", githubLogin: "Abc", reason: null, checkedAt: T, ...patch });

  it("không có kết quả → unchecked, cần tra", () => {
    expect(githubLoginStatus(account, null)).toBe("unchecked");
    expect(checkDue(account, null, T)).toBe(true);
  });

  it("matched còn hiệu lực 24 giờ", () => {
    const c = check({});
    expect(githubLoginStatus(account, c)).toBe("matched");
    expect(checkDue(account, c, at(23 * HOUR + 59 * MIN))).toBe(false);
    expect(checkDue(account, c, at(24 * HOUR))).toBe(true);
  });

  it("kết quả của login khác → unchecked, cần tra", () => {
    const c = check({ loginKey: "khac" });
    expect(githubLoginStatus(account, c)).toBe("unchecked");
    expect(checkDue(account, c, T)).toBe(true);
    expect(githubLoginStatus({ username: "Abc", githubLogin: "khac" }, c)).toBe("matched");
  });

  it("not_found 24 giờ; unchecked 10 phút", () => {
    const nf = check({ result: "not_found", githubLogin: null });
    expect(githubLoginStatus(account, nf)).toBe("not_found");
    expect(checkDue(account, nf, at(HOUR))).toBe(false);
    expect(checkDue(account, nf, at(24 * HOUR))).toBe(true);
    const un = check({ result: "unchecked", githubLogin: null, reason: "network" });
    expect(githubLoginStatus(account, un)).toBe("unchecked");
    expect(checkDue(account, un, at(9 * MIN + 59_000))).toBe(false);
    expect(checkDue(account, un, at(10 * MIN))).toBe(true);
  });

  it("đồng hồ lùi (now < checkedAt) → không tra", () => {
    expect(checkDue(account, check({}), at(-HOUR))).toBe(false);
    expect(checkDue(account, check({ result: "unchecked" }), at(-25 * HOUR))).toBe(false);
  });
});
