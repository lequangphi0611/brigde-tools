import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { FixedTemporaryPasswords } from "../infrastructure/fixed-temporary-passwords.ts";
import { CHEAP_SCRYPT_PARAMS, ScryptPasswordHasher } from "../infrastructure/scrypt-password-hasher.ts";
import { SqliteSessionRepository } from "../infrastructure/sqlite-session-repository.ts";
import { SqliteUserAccessRepository } from "../infrastructure/sqlite-user-access-repository.ts";
import { SqliteUserAccountRepository } from "../infrastructure/sqlite-user-account-repository.ts";
import type { PasswordHasher } from "./password-hasher.port.ts";
import { ChangeRole } from "./change-role.ts";
import { ChangeUsername } from "./change-username.ts";
import { LockAccount } from "./lock-account.ts";
import { ResetMemberPassword } from "./reset-member-password.ts";
import { ResetPassword } from "./reset-password.ts";

const TEMP = "abcd-efgh-jkmn-pqrs";

/** `hash` dừng tới khi test cho chạy tiếp: mô phỏng "băm trước, ghi sau" của một yêu cầu khác kết nối. */
class GatedHasher implements PasswordHasher {
  gate: Promise<void> = Promise.resolve();
  private readonly inner = new ScryptPasswordHasher(CHEAP_SCRYPT_PARAMS);
  async hash(p: string) {
    const h = await this.inner.hash(p);
    await this.gate;
    return h;
  }
  verify(p: string, h: string) {
    return this.inner.verify(p, h);
  }
}

function connection(file: string, hasher: PasswordHasher) {
  const db: Database = openAppStorage({ path: file });
  const clock = new ControllableClock();
  clock.set("2026-12-10T01:00:00.000Z");
  const accounts = new SqliteUserAccountRepository(db);
  const sessions = new SqliteSessionRepository(db);
  const unitOfWork = new SqliteUnitOfWork(db);
  const access = new SqliteUserAccessRepository(db);
  const resetPassword = new ResetPassword({ accounts, sessions, hasher, temporaryPasswords: new FixedTemporaryPasswords([TEMP]), unitOfWork, clock });
  return {
    db,
    accounts,
    sessions,
    lock: new LockAccount({ accounts, sessions, unitOfWork, clock }),
    reset: new ResetMemberPassword({ accounts, resetPassword }),
    changeRole: new ChangeRole({ accounts, access, unitOfWork, clock }),
    rename: new ChangeUsername({ accounts, unitOfWork }),
  };
}

describe("033 AC-11 đồng thời (SQLite file, hai kết nối)", () => {
  let dir: string;
  let file: string;
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "bt-033-"));
    file = path.join(dir, "app.db");
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("hai yêu cầu đổi username của hai member sang cùng tên: đúng một thành công", async () => {
    const a = connection(file, new GatedHasher());
    const b = connection(file, new GatedHasher());
    a.accounts.add({ username: "admin", usernameKey: "admin", role: "admin", passwordHash: "h", createdAt: "t" });
    const m = a.accounts.add({ username: "m1", usernameKey: "m1", role: "member", passwordHash: "h", createdAt: "t" });
    const n = a.accounts.add({ username: "n1", usernameKey: "n1", role: "member", passwordHash: "h", createdAt: "t" });
    const results = [a.rename.change(1, m.id, "same-name"), b.rename.change(1, n.id, "SAME-NAME")];
    expect(results.map((r) => (r.ok ? "ok" : r.error)).sort()).toEqual(["ok", "username_taken"]);
    a.db.close();
    b.db.close();
  });

  it("khoá và đặt lại mật khẩu cùng một member xen kẽ: cuối cùng khoá, buộc đổi, không phiên", async () => {
    const orders = ["lock-first", "reset-first", "lock-during-hash"] as const;
    for (const order of orders) {
      const hasherB = new GatedHasher();
      const a = connection(path.join(dir, `${order}.db`), new GatedHasher());
      const b = connection(path.join(dir, `${order}.db`), hasherB);
      a.accounts.add({ username: "admin", usernameKey: "admin", role: "admin", passwordHash: "h", createdAt: "t" });
      const m = a.accounts.add({ username: "m1", usernameKey: "m1", role: "member", passwordHash: "h", createdAt: "t" });
      a.sessions.add({ tokenHash: "s1", userId: m.id, createdAt: "2026-12-01T00:00:00.000Z", expiresAt: "2027-01-01T00:00:00.000Z" });
      if (order === "lock-first") {
        a.lock.lock(1, m.id);
        await b.reset.reset(1, m.id);
      } else if (order === "reset-first") {
        await b.reset.reset(1, m.id);
        a.lock.lock(1, m.id);
      } else {
        let release!: () => void;
        hasherB.gate = new Promise<void>((r) => (release = r));
        const pending = b.reset.reset(1, m.id);
        await new Promise((r) => setTimeout(r, 30));
        a.lock.lock(1, m.id);
        release();
        await pending;
      }
      expect(a.accounts.findById(m.id)).toMatchObject({ mustChangePassword: true });
      expect(a.accounts.findById(m.id)?.lockedAt).not.toBeNull();
      expect((a.db.raw.prepare("SELECT count(*) n FROM user_session").get() as { n: number }).n).toBe(0);
      a.db.close();
      b.db.close();
    }
  });

  it("UNIQUE lọt qua bước kiểm (đua) được dịch thành username_taken, không ném ra ngoài", () => {
    const a = connection(file, new GatedHasher());
    a.accounts.add({ username: "admin", usernameKey: "admin", role: "admin", passwordHash: "h", createdAt: "t" });
    const m = a.accounts.add({ username: "m1", usernameKey: "m1", role: "member", passwordHash: "h", createdAt: "t" });
    a.accounts.add({ username: "n1", usernameKey: "n1", role: "member", passwordHash: "h", createdAt: "t" });
    // Repo giả: bước kiểm không thấy hàng trùng (như khi hàng được chèn sau bước kiểm), còn ghi thì chạm UNIQUE thật.
    const racing = Object.create(a.accounts) as SqliteUserAccountRepository;
    racing.findByUsernameKey = () => null;
    const rename = new ChangeUsername({ accounts: racing, unitOfWork: new SqliteUnitOfWork(a.db) });
    expect(rename.change(1, m.id, "N1")).toEqual({ ok: false, error: "username_taken" });
    expect(a.accounts.findById(m.id)?.username).toBe("m1");
    a.db.close();
  });
});

describe("062 AC-8 không bao giờ còn 0 admin chưa khoá (SQLite file, hai kết nối)", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "bt-062-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const setup = (name: string, hasherB: PasswordHasher = new GatedHasher()) => {
    const file = path.join(dir, `${name}.db`);
    const x = connection(file, new GatedHasher());
    const y = connection(file, hasherB);
    const a = x.accounts.add({ username: "admin-a", usernameKey: "admin-a", role: "admin", passwordHash: "h", createdAt: "t" });
    const b = x.accounts.add({ username: "admin-b", usernameKey: "admin-b", role: "admin", passwordHash: "h", createdAt: "t" });
    const m = x.accounts.add({ username: "m1", usernameKey: "m1", role: "member", passwordHash: "h", createdAt: "t" });
    return { x, y, a, b, m, close: () => (x.db.close(), y.db.close()) };
  };
  type Conn = ReturnType<typeof connection>;
  const ops: Record<string, (c: Conn, actor: number, target: number) => { ok: boolean; error?: string }> = {
    demote: (c, actor, target) => c.changeRole.change(actor, target, "member"),
    lock: (c, actor, target) => c.lock.lock(actor, target),
  };

  for (const [first, second] of [["demote", "demote"], ["lock", "lock"], ["demote", "lock"], ["lock", "demote"]] as const) {
    for (const order of ["a-first", "b-first"] as const) {
      it(`${first}/${second} (${order}): đúng một thành công, cái kia actor_not_admin, còn 1 admin chưa khoá`, () => {
        const t = setup(`${first}-${second}-${order}`);
        // A thực hiện `first` lên B, B thực hiện `second` lên A; cả hai đã qua "cổng" khi còn là admin.
        const runA = () => ops[first]!(t.x, t.a.id, t.b.id);
        const runB = () => ops[second]!(t.y, t.b.id, t.a.id);
        const results = order === "a-first" ? [runA(), runB()] : [runB(), runA()];
        expect(results.filter((r) => r.ok)).toHaveLength(1);
        expect(results.filter((r) => !r.ok).map((r) => r.error)).toEqual(["actor_not_admin"]);
        expect(t.x.accounts.countUnlockedAdmins()).toBe(1);
        t.close();
      });
    }
  }

  it("B nâng M trong khi A hạ B trước khi B ghi → M vẫn là member", () => {
    const t = setup("promote");
    expect(t.x.changeRole.change(t.a.id, t.b.id, "member")).toMatchObject({ ok: true });
    expect(t.y.changeRole.change(t.b.id, t.m.id, "admin")).toEqual({ ok: false, error: "actor_not_admin" });
    expect(t.x.accounts.findById(t.m.id)?.role).toBe("member");
    t.close();
  });

  it("B đặt lại mật khẩu A (băm xong, chưa ghi) trong khi A hạ B → mật khẩu A không đổi, B nhận actor_not_admin", async () => {
    const hasherB = new GatedHasher();
    const t = setup("reset", hasherB);
    let release!: () => void;
    hasherB.gate = new Promise<void>((r) => (release = r));
    const before = t.x.accounts.findById(t.a.id);
    const pending = t.y.reset.reset(t.b.id, t.a.id);
    await new Promise((r) => setTimeout(r, 30));
    expect(t.x.changeRole.change(t.a.id, t.b.id, "member")).toMatchObject({ ok: true });
    release();
    expect(await pending).toEqual({ ok: false, error: "actor_not_admin" });
    expect(t.x.accounts.findById(t.a.id)).toEqual(before);
    t.close();
  });
});
