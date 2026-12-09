import { describe, expect, it } from "vitest";
import { createServerGitHubLogin } from "./server-github-login.ts";

describe("createServerGitHubLogin (029 D-6)", () => {
  it("trả login của checkAccess", async () => {
    expect(await createServerGitHubLogin({ checkAccess: async () => ({ login: "octo-cat" }) }).currentLogin()).toBe("octo-cat");
  });
  it("lỗi → null; quá hạn → null", async () => {
    expect(await createServerGitHubLogin({ checkAccess: async () => Promise.reject(new Error("x")) }).currentLogin()).toBeNull();
    expect(await createServerGitHubLogin({ checkAccess: () => new Promise(() => {}) }, 20).currentLogin()).toBeNull();
  });
});
