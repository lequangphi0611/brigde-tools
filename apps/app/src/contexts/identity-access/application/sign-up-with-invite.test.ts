import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { RecordingEventBus } from "../../../shared/testing/recording-event-bus.ts";
import type { GrantableProject } from "../domain/invite.ts";
import type { GrantableTool } from "../domain/tool-access.ts";
import { CHEAP_SCRYPT_PARAMS, ScryptPasswordHasher } from "../infrastructure/scrypt-password-hasher.ts";
import { CryptoSessionTokens } from "../infrastructure/session-tokens.ts";
import { SqliteInviteRepository } from "../infrastructure/sqlite-invite-repository.ts";
import { SqliteSessionRepository } from "../infrastructure/sqlite-session-repository.ts";
import { SqliteUserAccessRepository } from "../infrastructure/sqlite-user-access-repository.ts";
import { SqliteUserAccountRepository } from "../infrastructure/sqlite-user-account-repository.ts";
import type { GrantableProjectCatalog } from "./grantable-project-catalog.port.ts";
import { CreateInvite, ListInvites, StopInvite } from "./invites.ts";
import { LogIn } from "./log-in.ts";
import { LoginThrottle } from "./login-throttle.ts";
import type { PasswordHasher } from "./password-hasher.port.ts";
import { ResolveSession } from "./resolve-session.ts";
import { SetUserAccess } from "./set-user-access.ts";
import { GetInvitePreview, SignUpWithInvite } from "./sign-up-with-invite.ts";

const T0 = "2026-12-10T01:00:00.000Z";
const P = "mat-khau-dong-nghiep-1";
const catalog: GrantableTool[] = [{ id: "translator", scope: "project" }];
const tr = (...projects: string[]) => ({ tool: "translator", projects });

function build(opts: { hasher?: PasswordHasher } = {}) {
  const db = openAppStorage({ path: ":memory:" });
  const clock = new ControllableClock();
  clock.set(T0);
  const accounts = new SqliteUserAccountRepository(db);
  const sessions = new SqliteSessionRepository(db);
  const access = new SqliteUserAccessRepository(db);
  const invites = new SqliteInviteRepository(db);
  const tokens = new CryptoSessionTokens();
  const unitOfWork = new SqliteUnitOfWork(db);
  const hasher = opts.hasher ?? new ScryptPasswordHasher(CHEAP_SCRYPT_PARAMS);
  const events = new RecordingEventBus();
  accounts.add({ username: "fake-user", usernameKey: "fake-user", role: "admin", passwordHash: "h", createdAt: T0 });
  const state = { projects: [{ id: "org:fake/1", title: "Fake Project", ref: "fake/1" }, { id: "org:fake/2", title: "Hai", ref: "fake/2" }] as GrantableProject[], catalog };
  const projects: GrantableProjectCatalog = { projectsOf: (t) => (t === "translator" ? state.projects : []) };
  let n = 0;
  const inviteDeps = { invites, accounts, tokens: { generate: () => `tok-${++n}` }, projects, unitOfWork, clock, catalog };
  const make = (over: { catalog?: readonly GrantableTool[]; hasher?: PasswordHasher } = {}) =>
    new SignUpWithInvite({ invites, accounts, access, sessions, hasher: over.hasher ?? hasher, tokens, unitOfWork, events, clock, catalog: over.catalog ?? catalog });
  const create = new CreateInvite(inviteDeps);
  const mk = (grants = [tr("org:fake/1")], days: number | null = 7): string => {
    const r = create.create(1, { tools: grants, expiresInDays: days });
    if (!r.ok) throw new Error("setup");
    return r.invite.token;
  };
  const rows = () =>
    ["user_account", "user_tool_grant", "user_project_grant", "invite_signup", "user_session"].map((t) => (db.raw.prepare(`SELECT count(*) n FROM ${t}`).get() as { n: number }).n);
  return { db, events, clock, accounts, sessions, access, invites, tokens, hasher, unitOfWork, projects, state, inviteDeps, signUp: make(), make, mk, rows, stop: new StopInvite(inviteDeps), list: new ListInvites(inviteDeps), create };
}

describe("059 AC-4 SignUpWithInvite: tạo thành công", () => {
  it("member, quyền chép, link nguồn, một phiên, đúng một AccountCreated (103)", async () => {
    const s = build();
    const token = s.mk();
    const r = await s.signUp.signUp(token, "  Dong-Nghiep ", P);
    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(r.user).toEqual({ username: "Dong-Nghiep", role: "member", mustChangePassword: false });
    expect(s.accounts.findById(r.userId)).toMatchObject({ usernameKey: "dong-nghiep", role: "member", mustChangePassword: false, createdAt: T0, lastLoginAt: T0 });
    expect(s.access.grantsOf(r.userId)).toEqual([{ tool: "translator", projects: ["org:fake/1"] }]);
    expect(s.db.raw.prepare("SELECT user_id, invite_id, created_at FROM invite_signup").all()).toEqual([{ user_id: r.userId, invite_id: r.inviteId, created_at: T0 }]);
    expect(s.db.raw.prepare("SELECT count(*) n FROM user_session WHERE user_id = ?").get(r.userId)).toEqual({ n: 1 });
    const user = new ResolveSession({ sessions: s.sessions, accounts: s.accounts, tokens: s.tokens, clock: s.clock }).resolve(r.sessionToken);
    expect(user).toMatchObject({ userId: r.userId, role: "member" });
    expect(r.grants).toEqual([{ tool: "translator", projects: ["org:fake/1"] }]);
    expect(s.events.published).toEqual([{ type: "AccountCreated", userId: r.userId, viewerId: `user:${r.userId}`, role: "member", occurredAt: T0 }]);
  });

  it("103 AC-4: handler AccountCreated ném lỗi → rollback, không có tài khoản", async () => {
    const s = build();
    const token = s.mk();
    const before = s.rows();
    s.events.failWhen = (e) => e.type === "AccountCreated";
    await expect(s.signUp.signUp(token, "dong-nghiep", P)).rejects.toThrow();
    expect(s.rows()).toEqual(before);
  });
});

describe("059 AC-5 SignUpWithInvite: từ chối, không ghi gì", () => {
  let s: ReturnType<typeof build>;
  beforeEach(() => {
    s = build();
  });

  it("link sai/dừng/hết hạn → invite_unavailable với reason", async () => {
    const live = s.mk();
    const stopped = s.mk();
    const expiring = s.mk([tr("org:fake/1")], 1);
    s.stop.stop(2, 1);
    const before = s.rows();
    const unavailable = (reason: string, inviteId: number | null) => ({ ok: false, error: "invite_unavailable", reason, inviteId });
    expect(await s.signUp.signUp("khong-co", "dong-nghiep", P)).toEqual(unavailable("unknown", null));
    expect(await s.signUp.signUp(stopped, "dong-nghiep", P)).toEqual(unavailable("stopped", 2));
    s.clock.set("2026-12-11T01:00:00.000Z");
    expect(await s.signUp.signUp(expiring, "dong-nghiep", P)).toEqual(unavailable("expired", 3));
    expect(s.rows()).toEqual(before);
    expect(live).toBeTruthy();
  });

  it("username / mật khẩu / trùng username", async () => {
    const token = s.mk();
    const before = s.rows();
    expect(await s.signUp.signUp(token, "-sai-", P)).toEqual({ ok: false, error: "invalid_username" });
    expect(await s.signUp.signUp(token, "dong-nghiep", "123456789")).toEqual({ ok: false, error: "password_too_short" });
    expect(await s.signUp.signUp(token, "dong-nghiep-x", "dong-nghiep-x")).toEqual({ ok: false, error: "password_same_as_username" });
    expect(await s.signUp.signUp(token, "FAKE-USER", P)).toEqual({ ok: false, error: "username_taken", inviteId: 1 });
    expect(s.rows()).toEqual(before);
  });

  it("link bị dừng trong lúc băm → invite_unavailable, không ghi", async () => {
    const token = s.mk();
    const hasher: PasswordHasher = {
      hash: async (p) => {
        s.stop.stop(1, 1);
        return `h:${p}`;
      },
      verify: async () => true,
    };
    const slow = s.make({ hasher });
    const before = s.rows();
    expect(await slow.signUp(token, "dong-nghiep", P)).toMatchObject({ ok: false, error: "invite_unavailable", reason: "stopped" });
    expect(s.rows()).toEqual(before);
  });

  it("đồng hồ vượt hạn trong lúc băm → invite_unavailable (expired)", async () => {
    const token = s.mk([tr("org:fake/1")], 1);
    const hasher: PasswordHasher = {
      hash: async (p) => {
        s.clock.set("2026-12-11T01:00:00.000Z");
        return `h:${p}`;
      },
      verify: async () => true,
    };
    const slow = s.make({ hasher });
    const before = s.rows();
    expect(await slow.signUp(token, "dong-nghiep", P)).toMatchObject({ ok: false, reason: "expired" });
    expect(s.rows()).toEqual(before);
  });

  it("hai lần song song cùng username khác hoa thường → một ok, một username_taken", async () => {
    const token = s.mk();
    const [a, b] = await Promise.all([s.signUp.signUp(token, "dong-nghiep", P), s.signUp.signUp(token, "Dong-Nghiep", P)]);
    expect([a.ok, b.ok].sort()).toEqual([false, true]);
    expect([a, b].find((r) => !r.ok)).toMatchObject({ error: "username_taken" });
    expect(s.rows()[0]).toBe(2);
  });

  it("danh mục không còn tool của quyền mẫu → invite_unavailable template_invalid", async () => {
    const token = s.mk();
    const before = s.rows();
    expect(await s.make({ catalog: [] }).signUp(token, "dong-nghiep", P)).toEqual({ ok: false, error: "invite_unavailable", reason: "template_invalid", inviteId: 1 });
    expect(s.rows()).toEqual(before);
  });
});

describe("059 AC-6 quyền là mẫu, không ràng buộc về sau", () => {
  it("chép nguyên project đã thôi theo dõi; dừng/hết hạn không đổi; SetUserAccess không đổi link", async () => {
    const s = build();
    const token = s.mk([tr("org:fake/1", "org:fake/2")]);
    s.state.projects = s.state.projects.filter((p) => p.id !== "org:fake/2");
    const r = await s.signUp.signUp(token, "dong-nghiep", P);
    if (!r.ok) throw new Error("setup");
    expect(s.access.grantsOf(r.userId)).toEqual([{ tool: "translator", projects: ["org:fake/1", "org:fake/2"] }]);
    s.stop.stop(1, 1);
    s.clock.set("2030-01-01T00:00:00.000Z");
    expect(s.access.grantsOf(r.userId)).toEqual([{ tool: "translator", projects: ["org:fake/1", "org:fake/2"] }]);
    const logIn = new LogIn({ accounts: s.accounts, sessions: s.sessions, hasher: s.hasher, tokens: s.tokens, throttle: new LoginThrottle(s.clock), unitOfWork: s.unitOfWork, clock: s.clock });
    expect(await logIn.logIn("dong-nghiep", P, "10.0.0.1")).toMatchObject({ ok: true });
    const grantsBefore = s.invites.findById(1)?.grants;
    new SetUserAccess({ accounts: s.accounts, access: s.access, unitOfWork: s.unitOfWork, clock: s.clock, catalog }).set(r.userId, []);
    expect(s.invites.findById(1)?.grants).toEqual(grantsBefore);
  });
});

describe("059 AC-7 xem trước link và số người đã vào", () => {
  it("chỉ project đang theo dõi; link không dùng được → invite_unavailable", () => {
    const s = build();
    s.state.projects = [{ id: "org:fake/1", title: "Fake Project", ref: "fake/1" }];
    const token = s.mk([tr("org:fake/1")]);
    // Quyền mẫu có thêm project đã thôi theo dõi (seed trực tiếp, thứ tự giữ nguyên).
    s.db.raw.prepare("UPDATE invite_link SET grants = ? WHERE token = ?").run(JSON.stringify([{ tool: "translator", projects: ["org:fake/2", "org:fake/1"] }]), token);
    const stopped = s.mk();
    const expiring = s.mk([tr("org:fake/1")], 1);
    s.stop.stop(2, 1);
    const preview = new GetInvitePreview({ invites: s.invites, projects: s.projects, clock: s.clock, catalog });
    expect(preview.preview(token)).toEqual({ ok: true, tools: [{ tool: "translator", projects: [{ title: "Fake Project", ref: "fake/1" }] }] });
    expect(preview.preview(stopped)).toEqual({ ok: false, error: "invite_unavailable" });
    expect(preview.preview("khong-co")).toEqual({ ok: false, error: "invite_unavailable" });
    s.clock.set("2026-12-11T01:00:00.000Z");
    expect(preview.preview(expiring)).toEqual({ ok: false, error: "invite_unavailable" });
    expect(new GetInvitePreview({ invites: s.invites, projects: s.projects, clock: s.clock, catalog: [] }).preview(token)).toEqual({ ok: false, error: "invite_unavailable" });
  });

  it("tool scope none → không có projects", () => {
    const s = build();
    const cat: GrantableTool[] = [{ id: "translator", scope: "project" }, { id: "x-none", scope: "none" }];
    const create = new CreateInvite({ ...s.inviteDeps, catalog: cat });
    const r = create.create(1, { tools: [{ tool: "x-none" }], expiresInDays: 7 });
    if (!r.ok) throw new Error("setup");
    const preview = new GetInvitePreview({ invites: s.invites, projects: s.projects, clock: s.clock, catalog: cat });
    expect(preview.preview(r.invite.token)).toEqual({ ok: true, tools: [{ tool: "x-none" }] });
  });

  it("ListInvites trả joinedCount", async () => {
    const s = build();
    const t1 = s.mk();
    s.mk();
    await s.signUp.signUp(t1, "nguoi-1", P);
    await s.signUp.signUp(t1, "nguoi-2", P);
    expect(s.list.list().map((v) => [v.invite.token, v.joinedCount])).toEqual([["tok-2", 0], ["tok-1", 2]]);
  });
});
