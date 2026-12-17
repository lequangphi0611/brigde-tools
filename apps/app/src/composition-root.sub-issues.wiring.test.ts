import { describe, expect, it } from "vitest";
import { buildDeps } from "./composition-root.ts";
import { createApp } from "./server/app.ts";
import { SqliteUserAccessRepository } from "./contexts/identity-access/infrastructure/sqlite-user-access-repository.ts";
import { SqliteUserAccountRepository } from "./contexts/identity-access/infrastructure/sqlite-user-account-repository.ts";
import { DEFAULT_SESSION_TOKEN, withSessionCookie } from "./test-harness/identity.ts";

// 054a: dòng `issueSubIssues` trong buildQueries (dùng chung nhánh thật và nhánh fake) + route GET /api/issues/:id/sub-issues.
// Bỏ dòng lắp → route ném lỗi (500) thay vì trả quan hệ đã quan sát.

const issue = (nodeId: string, number: number, extra: object = {}) => ({
  nodeId, repo: "o/r", number, url: `https://ghes/o/r/issues/${number}`, title: `t${number}`, body: `b${number}`, assignees: [], updatedAt: "2026-12-17T00:00:00Z", ...extra,
});

describe("054a nối dây read model quan hệ cha/con", () => {
  it("poll ghi quan hệ; route đọc qua deps.queries.issueSubIssues (in_app, off_board), id lạ → 404", async () => {
    const deps = buildDeps("fake");
    const app = withSessionCookie(createApp(deps), deps.identity.cookieName, DEFAULT_SESSION_TOKEN);
    deps.harness!.github.seedBoard({ owner: "fake", ownerType: "org", number: 1 }, {
      title: "P1",
      statusOptions: ["Todo", "Done"],
      issues: [issue("I_A", 1, { status: "Todo", subIssues: ["I_B", "I_X"] }), issue("I_B", 2, { status: "Done" }), issue("I_X", 3, { onBoard: false, state: "CLOSED" })],
    });
    await deps.harness!.pollCycle.run();

    const res = await app.request("/api/issues/I_A/sub-issues");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ issueId: "I_A", parent: null, subIssues: { total: 2, hidden: 0, inaccessible: 0 } });
    expect(body.subIssues.items).toMatchObject([
      { kind: "in_app", id: "I_B", number: 2 },
      { kind: "off_board", repo: "o/r", number: 3, closed: true },
    ]);
    expect((await (await app.request("/api/issues/I_B/sub-issues")).json()).parent).toMatchObject({ kind: "in_app", id: "I_A" });
    const missing = await app.request("/api/issues/khong-co/sub-issues");
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "issue_not_found" });

    // Route nhận phạm vi project của người xem: member chỉ có org:fake/2 → issue ngoài phạm vi trả như "không tồn tại".
    const m = new SqliteUserAccountRepository(deps.storage).add({ username: "m-054a", usernameKey: "m-054a", role: "member", passwordHash: "h", createdAt: "2026-12-17T00:00:00.000Z" }).id;
    new SqliteUserAccessRepository(deps.storage).replaceGrants(m, [{ tool: "translator", projects: ["org:fake/2"] }], "2026-12-17T00:00:00.000Z");
    const session = await (await app.request("/__test__/identity/sessions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: "m-054a" }) })).json();
    const member = withSessionCookie(createApp(deps), session.cookieName, session.token);
    expect((await member.request("/api/issues/I_A/sub-issues")).status).toBe(404);
    deps.storage.close();
  });
});
