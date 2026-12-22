import { describe, expect, it } from "vitest";
import { buildDeps } from "./composition-root.ts";
import { SqliteUserAccessRepository } from "./contexts/identity-access/infrastructure/sqlite-user-access-repository.ts";
import { SqliteUserAccountRepository } from "./contexts/identity-access/infrastructure/sqlite-user-account-repository.ts";
import { SqliteTrackingRepository } from "./tools/translator/contexts/tracking/infrastructure/sqlite-tracking-repository.ts";

// 120b AC-11 (nhánh fake): deps.inspectCloseRule / deps.changeCloseRule lắp với người xem đọc từ Identity (adapter 120a) và GitHub giả.

const T = "2026-12-01T00:00:00.000Z";
const P1 = "org:fake/1";
const P2 = "org:fake/2";

describe("120b AC-11 nhánh fake: sửa quy tắc đóng (dòng lắp của nhánh fake)", () => {
  it("người thêm sửa được khi chỉ mình xem; member khác được cấp (kể cả đang khoá) → shared_with_others; admin sửa được; inspect đọc field từ GitHub giả", async () => {
    const deps = buildDeps("fake");
    const db = deps.storage;
    const accounts = new SqliteUserAccountRepository(db);
    const access = new SqliteUserAccessRepository(db);
    const tracking = new SqliteTrackingRepository(db);
    const m = accounts.add({ username: "m-fake", usernameKey: "m-fake", role: "member", passwordHash: "h", createdAt: T }).id;
    const other = accounts.add({ username: "m-khac", usernameKey: "m-khac", role: "member", passwordHash: "h", createdAt: T }).id;
    tracking.insertProject({ id: P2, owner: "fake", ownerType: "org", number: 2, statusField: "Status", closedStatuses: ["Done"], source: "app", addedBy: { userId: m, at: T } });
    deps.harness!.github.seedBoard({ owner: "fake", ownerType: "org", number: 2 }, { title: "Bảng thứ hai", issues: [], statusOptions: ["Todo", "Done", "Verified"] });
    access.replaceGrants(m, [{ tool: "translator", projects: [P2] }], T);
    access.replaceGrants(other, [{ tool: "translator", projects: [P1] }], T);
    const seq = tracking.getProject(P2)!.seq;
    const mine = { userId: m, scope: { kind: "only", projectIds: new Set([P2]) } } as const;

    expect(await deps.inspectCloseRule(seq, mine)).toMatchObject({ kind: "ok", seq, fields: [{ name: "Status", options: ["Todo", "Done", "Verified"] }] });
    expect(deps.changeCloseRule(seq, { statusField: "Status", closedStatuses: ["Done", "Verified"] }, mine)).toMatchObject({ kind: "changed", changed: true });
    expect(tracking.getProject(P2)).toMatchObject({ closedStatuses: ["Done", "Verified"] });

    access.replaceGrants(other, [{ tool: "translator", projects: [P1, P2] }], T);
    accounts.lock(other, T);
    expect(await deps.inspectCloseRule(seq, mine)).toEqual({ kind: "denied", reason: "shared_with_others", seq });
    expect(deps.changeCloseRule(seq, { statusField: null, closedStatuses: [] }, mine)).toEqual({ kind: "denied", reason: "shared_with_others", seq });
    expect(deps.changeCloseRule(seq, { statusField: null, closedStatuses: [] }, { userId: 1, scope: { kind: "all" } })).toMatchObject({ kind: "changed", changed: true });
    expect(tracking.getProject(P2)).toMatchObject({ closedStatuses: [] });
    deps.storage.close();
  });
});
