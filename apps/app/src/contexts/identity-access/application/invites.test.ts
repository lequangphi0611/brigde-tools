import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import type { GrantableProject } from "../domain/invite.ts";
import type { GrantableTool } from "../domain/tool-access.ts";
import { SqliteInviteRepository } from "../infrastructure/sqlite-invite-repository.ts";
import { SqliteUserAccountRepository } from "../infrastructure/sqlite-user-account-repository.ts";
import type { GrantableProjectCatalog } from "./grantable-project-catalog.port.ts";
import { CreateInvite, ListGrantableTools, ListInvites, StopInvite } from "./invites.ts";

const catalog: GrantableTool[] = [{ id: "translator", scope: "project" }];
const T0 = "2026-12-10T01:00:00.000Z";

function build() {
  const db = openAppStorage({ path: ":memory:" });
  const clock = new ControllableClock();
  clock.set(T0);
  const accounts = new SqliteUserAccountRepository(db);
  accounts.add({ username: "admin-a", usernameKey: "admin-a", role: "admin", passwordHash: "h", createdAt: T0 });
  const invites = new SqliteInviteRepository(db);
  let n = 0;
  const state = { projects: [{ id: "org:fake/1", title: "Fake Project", ref: "fake/1" }] as GrantableProject[] };
  const projects: GrantableProjectCatalog = { projectsOf: (tool) => (tool === "translator" ? state.projects : []) };
  const deps = { invites, accounts, tokens: { generate: () => `tok-${++n}` }, projects, unitOfWork: new SqliteUnitOfWork(db), clock, catalog };
  return { deps, db, clock, invites, state, create: new CreateInvite(deps), stop: new StopInvite(deps), list: new ListInvites(deps), tools: new ListGrantableTools(deps) };
}

const tr = (projects?: string[]) => ({ tool: "translator", ...(projects ? { projects } : {}) });
const count = (s: ReturnType<typeof build>) => s.invites.list().length;

describe("058 AC-4 CreateInvite", () => {
  let s: ReturnType<typeof build>;
  beforeEach(() => {
    s = build();
  });

  it("tạo link 7 ngày và không hạn", () => {
    const r = s.create.create(1, { tools: [tr(["org:fake/1"])], expiresInDays: 7 });
    expect(r).toMatchObject({ ok: true, invite: { token: "tok-1", createdBy: 1, createdAt: T0, expiresAt: "2026-12-17T01:00:00.000Z", stoppedAt: null } });
    const r2 = s.create.create(1, { tools: [tr(["org:fake/1"])], expiresInDays: null });
    expect(r2).toMatchObject({ ok: true, invite: { expiresAt: null } });
    expect(count(s)).toBe(2);
  });

  it("token trùng: sinh lại một lần; trùng lần hai thì ném", () => {
    s.create.create(1, { tools: [tr(["org:fake/1"])], expiresInDays: 7 });
    const seq = ["tok-1", "tok-fresh"];
    const dup = new CreateInvite({ ...s.deps, tokens: { generate: () => seq.shift() ?? "tok-1" } });
    expect(dup.create(1, { tools: [tr(["org:fake/1"])], expiresInDays: 7 })).toMatchObject({ ok: true, invite: { token: "tok-fresh" } });
    const always = new CreateInvite({ ...s.deps, tokens: { generate: () => "tok-1" } });
    expect(() => always.create(1, { tools: [tr(["org:fake/1"])], expiresInDays: 7 })).toThrow(/UNIQUE/);
  });

  it("lỗi → đúng mã, không ghi", () => {
    const err = (tools: ReturnType<typeof tr>[], days: number | null = 7) => s.create.create(1, { tools, expiresInDays: days });
    expect(err([])).toEqual({ ok: false, error: "invite_needs_tool" });
    expect(err([tr([])])).toEqual({ ok: false, error: "invite_needs_project" });
    expect(err([tr(["org:fake/9"])])).toEqual({ ok: false, error: "project_not_found" });
    expect(err([{ tool: "admin" }])).toEqual({ ok: false, error: "tool_not_grantable" });
    expect(err([tr()])).toEqual({ ok: false, error: "projects_required" });
    expect(err([tr(["org:fake/1"])], 0)).toEqual({ ok: false, error: "invalid_expiry" });
    expect(count(s)).toBe(0);
  });
});

describe("058 AC-5 StopInvite", () => {
  it("dừng link active; không dừng được link đã dừng, hết hạn; không có", () => {
    const s = build();
    const mk = (days: number | null) => {
      const r = s.create.create(1, { tools: [tr(["org:fake/1"])], expiresInDays: days });
      if (!r.ok) throw new Error("setup");
      return r.invite.id;
    };
    const l1 = mk(7);
    const l2 = mk(7);
    const l3 = mk(1);
    s.clock.set(T0);
    expect(s.stop.stop(l2, 1)).toMatchObject({ ok: true });
    s.clock.set("2026-12-12T01:00:00.000Z");
    expect(s.stop.stop(l1, 1)).toMatchObject({ ok: true, invite: { stoppedAt: "2026-12-12T01:00:00.000Z", stoppedBy: 1 } });
    expect(s.invites.findById(l1)).toMatchObject({ stoppedAt: "2026-12-12T01:00:00.000Z", stoppedBy: 1 });
    expect(s.stop.stop(l2, 1)).toEqual({ ok: false, error: "invite_not_active" });
    expect(s.invites.findById(l2)?.stoppedAt).toBe(T0);
    expect(s.stop.stop(l3, 1)).toEqual({ ok: false, error: "invite_not_active" });
    expect(s.invites.findById(l3)?.stoppedAt).toBeNull();
    expect(s.stop.stop(999, 1)).toEqual({ ok: false, error: "invite_not_found" });
  });
});

describe("058 AC-6 ListInvites và ListGrantableTools", () => {
  it("mới nhất trước, status, project theo danh mục hiện hành", () => {
    const s = build();
    s.state.projects = [
      { id: "org:fake/1", title: "Fake Project", ref: "fake/1" },
      { id: "org:fake/2", title: "Hai", ref: "fake/2" },
    ];
    s.create.create(1, { tools: [tr(["org:fake/1"])], expiresInDays: 7 });
    s.clock.set("2026-12-10T01:01:00.000Z");
    s.create.create(1, { tools: [tr(["org:fake/2"])], expiresInDays: 7 });
    s.clock.set("2026-12-10T01:02:00.000Z");
    s.create.create(1, { tools: [tr(["org:fake/1"])], expiresInDays: 1 });
    s.state.projects = [{ id: "org:fake/1", title: "Fake Project", ref: "fake/1" }];
    s.clock.set("2026-12-11T01:02:00.000Z");
    const views = s.list.list();
    expect(views.map((v) => v.invite.token)).toEqual(["tok-3", "tok-2", "tok-1"]);
    expect(views.map((v) => v.status)).toEqual(["expired", "active", "active"]);
    expect(views[0]?.createdByName).toBe("admin-a");
    expect(views[2]?.tools).toEqual([{ tool: "translator", projects: [{ id: "org:fake/1", title: "Fake Project", ref: "fake/1", tracked: true }] }]);
    expect(views[1]?.tools).toEqual([{ tool: "translator", projects: [{ id: "org:fake/2", title: null, ref: "fake/2", tracked: false }] }]);
  });

  it("ListGrantableTools", () => {
    const s = build();
    expect(s.tools.list()).toEqual([{ tool: "translator", scope: "project", projects: [{ id: "org:fake/1", title: "Fake Project", ref: "fake/1" }] }]);
    s.state.projects = [];
    expect(s.tools.list()).toEqual([{ tool: "translator", scope: "project", projects: [] }]);
  });
});
