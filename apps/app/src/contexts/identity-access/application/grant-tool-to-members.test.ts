import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { SqliteUserAccessRepository } from "../infrastructure/sqlite-user-access-repository.ts";
import { SqliteUserAccountRepository } from "../infrastructure/sqlite-user-account-repository.ts";
import type { GrantableTool } from "../domain/tool-access.ts";
import { GrantToolToMembers } from "./grant-tool-to-members.ts";

const T0 = "2026-12-10T01:00:00.000Z";
const CATALOG: readonly GrantableTool[] = [
  { id: "translator", scope: "project" },
  { id: "worklog-assistant", scope: "none" },
];

function build() {
  const db = openAppStorage({ path: ":memory:" });
  const clock = new ControllableClock();
  clock.set(T0);
  const accounts = new SqliteUserAccountRepository(db);
  const access = new SqliteUserAccessRepository(db);
  const projects = {
    projectsOf: (tool: string) =>
      tool === "translator"
        ? [
            { id: "org:fake/1", title: "Fake Project", ref: "fake/1" },
            { id: "org:fake/2", title: "Bảng thứ hai", ref: "fake/2" },
          ]
        : [],
  };
  const useCase = new GrantToolToMembers({ accounts, access, projects, unitOfWork: new SqliteUnitOfWork(db), clock, catalog: CATALOG });
  const seed = (username: string, role: "admin" | "member") =>
    accounts.add({ username, usernameKey: username.toLowerCase(), role, passwordHash: "h", createdAt: "2026-11-01T00:00:00.000Z" });
  return { db, accounts, access, useCase, seed };
}
type S = ReturnType<typeof build>;

describe("131 GrantToolToMembers", () => {
  let s: S;
  beforeEach(() => {
    s = build();
  });

  it("AC-1 cộng thêm board, quyền cũ giữ nguyên", () => {
    const a = s.seed("admin-a", "admin");
    const m = s.seed("Octo-Cat", "member");
    const n = s.seed("other-user", "member");
    s.access.replaceGrants(m.id, [{ tool: "translator", projects: ["org:fake/1"] }], T0);
    s.access.replaceGrants(n.id, [{ tool: "translator", projects: ["org:fake/1"] }, { tool: "worklog-assistant", projects: null }], T0);
    const r = s.useCase.grant(a.id, { tool: "translator", projects: ["org:fake/2"] }, [m.id, n.id]);
    expect(r).toEqual({
      ok: true,
      grant: { tool: "translator", projects: ["org:fake/2"] },
      results: [
        { userId: m.id, outcome: "granted", projectsAdded: 1 },
        { userId: n.id, outcome: "granted", projectsAdded: 1 },
      ],
    });
    expect(s.access.grantsOf(m.id)).toEqual([{ tool: "translator", projects: ["org:fake/1", "org:fake/2"] }]);
    expect(s.access.grantsOf(n.id)).toEqual([
      { tool: "translator", projects: ["org:fake/1", "org:fake/2"] },
      { tool: "worklog-assistant", projects: [] },
    ]);
  });

  it("AC-2 tool không theo board: người đã có → unchanged; id trùng chỉ tính một lần", () => {
    const a = s.seed("admin-a", "admin");
    const m = s.seed("Octo-Cat", "member");
    const n = s.seed("other-user", "member");
    s.access.replaceGrants(n.id, [{ tool: "worklog-assistant", projects: null }], T0);
    const r = s.useCase.grant(a.id, { tool: "worklog-assistant" }, [m.id, n.id, m.id]);
    expect(r.ok && r.results).toEqual([
      { userId: m.id, outcome: "granted", projectsAdded: 0 },
      { userId: n.id, outcome: "unchanged", projectsAdded: 0 },
    ]);
    expect(s.access.grantsOf(m.id)).toEqual([{ tool: "worklog-assistant", projects: [] }]);
  });

  it("AC-3 bỏ qua admin, tài khoản đang khoá, id không tồn tại; không ghi", () => {
    const a = s.seed("admin-a", "admin");
    const b = s.seed("admin-b", "admin");
    const k = s.seed("Khoa-K", "member");
    s.accounts.lock(k.id, T0);
    const r = s.useCase.grant(a.id, { tool: "worklog-assistant" }, [a.id, b.id, k.id, 999]);
    expect(r.ok && r.results.map((x) => x.outcome)).toEqual(["skipped_admin", "skipped_admin", "skipped_locked", "not_found"]);
    expect(s.db.raw.prepare("SELECT count(*) n FROM user_tool_grant").get()).toEqual({ n: 0 });
  });

  it("người thao tác không phải admin chưa khoá → actor_not_admin", () => {
    const a = s.seed("admin-a", "admin");
    const m = s.seed("Octo-Cat", "member");
    expect(s.useCase.grant(m.id, { tool: "worklog-assistant" }, [m.id])).toEqual({ ok: false, error: "actor_not_admin" });
    s.accounts.lock(a.id, T0);
    expect(s.useCase.grant(a.id, { tool: "worklog-assistant" }, [m.id])).toEqual({ ok: false, error: "actor_not_admin" });
    expect(s.useCase.grant(999, { tool: "worklog-assistant" }, [m.id])).toEqual({ ok: false, error: "actor_not_admin" });
    expect(s.access.grantsOf(m.id)).toEqual([]);
  });

  it("AC-6 lỗi đầu vào không ghi gì", () => {
    const a = s.seed("admin-a", "admin");
    const m = s.seed("Octo-Cat", "member");
    expect(s.useCase.grant(a.id, { tool: "translator" }, [m.id])).toEqual({ ok: false, error: "projects_required" });
    expect(s.useCase.grant(a.id, { tool: "translator", projects: ["org:fake/9"] }, [m.id])).toEqual({ ok: false, error: "project_not_found" });
    expect(s.access.grantsOf(m.id)).toEqual([]);
  });
});
