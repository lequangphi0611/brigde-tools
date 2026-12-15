import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

const reconnectChangeFeed = vi.fn();
vi.mock("../../shared/api/change-feed/index.ts", () => ({ reconnectChangeFeed }));

const { sessionQueryKey, setAnonymous } = await import("./api.ts");

describe("setAnonymous (D-7)", () => {
  it("đặt phiên anonymous và nối lại luồng đẩy (đăng xuất ở UserBlock/ChangePasswordPage dùng hàm này)", () => {
    const client = new QueryClient();
    setAnonymous(client);
    expect(client.getQueryData(sessionQueryKey)).toEqual({ state: "anonymous" });
    expect(reconnectChangeFeed).toHaveBeenCalledTimes(1);
  });
});

describe("104 AC-9 API client GitHub login", () => {
  it("PUT gửi { login } (null = dùng username) với JSON; GET không thân", async () => {
    const { fetchGitHubLogin, putGitHubLogin } = await import("./api.ts");
    const view = { login: "dong-nghiep", source: "username", status: { state: "not_found", checkedAt: "t" } };
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(view), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      expect(await putGitHubLogin(null)).toEqual({ ok: true, data: view });
      await putGitHubLogin("dn-github");
      expect(await fetchGitHubLogin()).toEqual({ ok: true, data: view });
      const calls = fetchMock.mock.calls as unknown as Array<[string, RequestInit]>;
      expect(calls.map(([url, init]) => [url, init.method, init.body])).toEqual([
        ["/api/account/github-login", "PUT", JSON.stringify({ login: null })],
        ["/api/account/github-login", "PUT", JSON.stringify({ login: "dn-github" })],
        ["/api/account/github-login", "GET", undefined],
      ]);
      expect(calls[0]![1].headers).toMatchObject({ "content-type": "application/json" });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("400 invalid_github_login trả code để form hiện lỗi cú pháp", async () => {
    const { putGitHubLogin } = await import("./api.ts");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "invalid_github_login" }), { status: 400 })));
    try {
      expect(await putGitHubLogin("a b")).toMatchObject({ ok: false, status: 400, code: "invalid_github_login" });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
