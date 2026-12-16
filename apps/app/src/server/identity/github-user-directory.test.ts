import { describe, expect, it } from "vitest";
import { GitHubFailure } from "../../tools/translator/shared/ports/github-gateway.port.ts";
import { createGitHubUserDirectory } from "./github-user-directory.ts";

describe("createGitHubUserDirectory (104 AC-5)", () => {
  it("found / not_found theo findUser", async () => {
    const dir = createGitHubUserDirectory({ findUser: async (login) => (login === "dn" ? { login: "DN" } : null) });
    expect(await dir.find("dn")).toEqual({ kind: "found", login: "DN" });
    expect(await dir.find("x")).toEqual({ kind: "not_found" });
  });

  it("GitHubFailure → unavailable(reason); lỗi khác → process_failed; treo quá giới hạn → timeout", async () => {
    expect(await createGitHubUserDirectory({ findUser: async () => Promise.reject(new GitHubFailure("scope_missing")) }).find("a")).toEqual({ kind: "unavailable", reason: "scope_missing" });
    expect(await createGitHubUserDirectory({ findUser: async () => Promise.reject(new Error("boom")) }).find("a")).toEqual({ kind: "unavailable", reason: "process_failed" });
    expect(await createGitHubUserDirectory({ findUser: () => new Promise(() => {}) }, 20).find("a")).toEqual({ kind: "unavailable", reason: "timeout" });
  });

  it("giới hạn mặc định 5 giây", async () => {
    const { GITHUB_USER_LOOKUP_TIMEOUT_MS } = await import("./github-user-directory.ts");
    expect(GITHUB_USER_LOOKUP_TIMEOUT_MS).toBe(5_000);
  });
});
