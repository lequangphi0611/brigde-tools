import { describe, expect, it } from "vitest";
import { parseProjectUrl } from "./parse-project-url.ts";

const HOST = "ghes.example";
const org = (owner: string, number: number) => ({ ok: true, ref: { owner, ownerType: "org", number } });

describe("parseProjectUrl (013b AC-1)", () => {
  it("nhận URL org và user, views, dấu / cuối, query, fragment, khoảng trắng, chữ hoa scheme/host", () => {
    expect(parseProjectUrl("https://ghes.example/orgs/acme/projects/5", HOST)).toEqual(org("acme", 5));
    expect(parseProjectUrl("  HTTPS://GHES.example/users/taro/projects/12/views/3?filterQuery=x#y  ", HOST)).toEqual({
      ok: true,
      ref: { owner: "taro", ownerType: "user", number: 12 },
    });
    expect(parseProjectUrl("https://ghes.example/orgs/acme/projects/5/", HOST)).toEqual(org("acme", 5));
    expect(parseProjectUrl("http://ghes.example/orgs/acme/projects/5", HOST)).toEqual(org("acme", 5));
  });

  it("host có cổng phải khớp cổng", () => {
    expect(parseProjectUrl("https://ghes.example:8443/orgs/a/projects/1", "ghes.example:8443")).toEqual(org("a", 1));
    expect(parseProjectUrl("https://ghes.example/orgs/a/projects/1", "ghes.example:8443")).toEqual({ ok: false, reason: "wrong_host" });
  });

  it("host khác -> wrong_host", () => {
    expect(parseProjectUrl("https://github.com/orgs/acme/projects/5", HOST)).toEqual({ ok: false, reason: "wrong_host" });
  });

  it.each([
    "https://ghes.example/acme/web/issues/1",
    "https://ghes.example/orgs/acme/projects",
    "https://ghes.example/acme/web/projects/2",
    "https://ghes.example/orgs/acme/projects/5/views",
    "https://ghes.example/orgs/acme/projects/5/settings",
    "https://ghes.example/orgs/acme/projects/5/views/x",
    "https://ghes.example/",
  ])("not_project_url: %s", (text) => {
    expect(parseProjectUrl(text, HOST)).toEqual({ ok: false, reason: "not_project_url" });
  });

  it.each([
    "",
    "abc",
    "ftp://ghes.example/orgs/a/projects/1",
    "https://ghes.example/orgs/a/projects/0",
    "https://ghes.example/orgs/a/projects/2147483648",
    "https://ghes.example/orgs/a b/projects/1",
    "https://ghes.example/orgs/a/projects/01",
    "https://ghes.example/orgs/a/projects/x",
  ])("invalid_url: %j", (text) => {
    expect(parseProjectUrl(text, HOST)).toEqual({ ok: false, reason: "invalid_url" });
  });

  it("số lớn nhất của Int32 được nhận", () => {
    expect(parseProjectUrl("https://ghes.example/orgs/a/projects/2147483647", HOST)).toEqual(org("a", 2_147_483_647));
  });
});
