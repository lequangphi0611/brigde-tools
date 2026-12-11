import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CHEAP_SCRYPT_PARAMS, ScryptPasswordHasher } from "../../contexts/identity-access/infrastructure/scrypt-password-hasher.ts";
import { CryptoTemporaryPasswords } from "../../contexts/identity-access/infrastructure/crypto-temporary-passwords.ts";
import { SqliteSessionRepository } from "../../contexts/identity-access/infrastructure/sqlite-session-repository.ts";
import { SqliteUserAccountRepository } from "../../contexts/identity-access/infrastructure/sqlite-user-account-repository.ts";
import { openAppStorage } from "../../shared/infrastructure/sqlite/app-storage.ts";
import { StorageError } from "../../shared/infrastructure/sqlite/storage-error.ts";
import { ControllableClock } from "../../shared/testing/controllable-clock.ts";
import { FakeConfirm } from "../service/testing/fakes.ts";
import { runUser, type RunUserDeps } from "./run-user.ts";
import { buildUserRecovery } from "./user-recovery.ts";
import { openUserDatabase } from "./user-database.ts";

const hasher = new ScryptPasswordHasher(CHEAP_SCRYPT_PARAMS);
const FORMAT = /^[a-hjkmnp-z2-9]{4}(-[a-hjkmnp-z2-9]{4}){3}$/;
const T0 = "2026-12-01T03:00:00.000Z";
const FUTURE = "2027-01-01T00:00:00.000Z";

let root: string;
let dataA: string;
let dbA: string;
let confirm: FakeConfirm;
let lines: string[];

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "user-cli-"));
  dataA = path.join(root, "A");
  mkdirSync(dataA);
  dbA = path.join(dataA, "app.db");
  confirm = new FakeConfirm();
  lines = [];
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function deps(over: Partial<RunUserDeps> = {}, env: Record<string, string> = { APP_DATA_DIR: dataA }): RunUserDeps {
  return {
    installRoot: path.join(root, "install"),
    env,
    platform: process.platform,
    homedir: root,
    tzOffsetMinutes: 0,
    readTextOrNull: (f) => {
      try {
        return readFileSync(f, "utf8");
      } catch {
        return null;
      }
    },
    open: (dbFile) => buildUserRecovery(openUserDatabase(dbFile), { hasher, temporaryPasswords: new CryptoTemporaryPasswords(), clock: new ControllableClock() }),
    confirm,
    out: (l) => lines.push(l),
    ...over,
  };
}
const run = (args: string[], over: Partial<RunUserDeps> = {}) => runUser(args, deps(over));

/** Tạo app.db đã migrate: alice (admin), bob (member, buộc đổi, `bobSessions` phiên còn hạn). */
async function seed(opts: { bobSessions?: number; bob?: boolean } = {}): Promise<void> {
  const db = openAppStorage({ path: dbA });
  const accounts = new SqliteUserAccountRepository(db);
  const sessions = new SqliteSessionRepository(db);
  const alice = accounts.add({ username: "alice", usernameKey: "alice", role: "admin", passwordHash: await hasher.hash("alice-password-1"), createdAt: T0 });
  accounts.recordLogin(alice.id, "2026-12-02T08:05:00.000Z");
  if (opts.bob !== false) {
    const bob = accounts.add({ username: "bob", usernameKey: "bob", role: "member", passwordHash: await hasher.hash("bob-old-password"), createdAt: T0 });
    accounts.resetPassword(bob.id, await hasher.hash("bob-old-password"), T0);
    for (let i = 0; i < (opts.bobSessions ?? 1); i++) sessions.add({ tokenHash: `bob-${i}`, userId: bob.id, createdAt: T0, expiresAt: FUTURE });
  }
  db.close();
}

const snapshot = (): unknown => {
  const raw = new DatabaseSync(dbA, { readOnly: true });
  try {
    return [raw.prepare("SELECT * FROM user_account").all(), raw.prepare("SELECT * FROM user_session").all()];
  } finally {
    raw.close();
  }
};

describe("060 AC-7 phân tích lệnh user", () => {
  it("sai cú pháp → cách dùng (có hai dòng user) + [user] FAIL usage, exit 2, không mở DB", async () => {
    let opened = 0;
    for (const args of [[], ["lst"], ["list", "x"], ["reset-password"], ["reset-password", "a", "b"], ["reset-password", "a", "--yes", "--yes"], ["reset-password", "--force", "a"], ["reset-password", "--yes"]]) {
      lines = [];
      const r = await run(args, { open: () => { opened++; throw new Error("không được mở"); } });
      expect(r.exitCode, args.join(" ")).toBe(2);
      expect(lines.at(-1)).toBe("[user] FAIL usage");
      expect(lines.join("\n")).toMatch(/user list/);
      expect(lines.join("\n")).toMatch(/user reset-password <username> \[--yes\]/);
    }
    expect(opened).toBe(0);
  });

  it("cú pháp đúng, vị trí --yes tuỳ ý", async () => {
    await seed();
    for (const args of [["reset-password", "bob", "--yes"], ["reset-password", "--yes", "bob"]]) {
      lines = [];
      expect((await run(args)).exitCode).toBe(0);
    }
  });
});

describe("060 AC-8 tìm DB (service.json, môi trường)", () => {
  it("service.json env đè môi trường; không service.json dùng môi trường; in [user] db=", async () => {
    await seed();
    const dataB = path.join(root, "B");
    mkdirSync(path.join(root, "install"));
    writeFileSync(
      path.join(root, "install", "service.json"),
      JSON.stringify({ port: 4317, nodePath: "n", taskName: "t", env: { APP_DATA_DIR: dataA }, installedAt: "x" }),
    );
    expect((await runUser(["list"], deps({}, { APP_DATA_DIR: dataB }))).exitCode).toBe(0);
    expect(lines[0]).toBe(`[user] db=${dbA}`);
    lines = [];
    rmSync(path.join(root, "install", "service.json"));
    expect((await run(["list"])).exitCode).toBe(0);
    expect(lines[0]).toBe(`[user] db=${dbA}`);
  });

  it("APP_DATA_DIR tương đối → config_invalid exit 2", async () => {
    const r = await runUser(["list"], deps({}, { APP_DATA_DIR: "tuong/doi" }));
    expect([r.exitCode, lines]).toEqual([2, ["[user] FAIL config_invalid field=APP_DATA_DIR"]]);
  });

  it("thiếu app.db → db_missing, không tạo file", async () => {
    const r = await run(["list"]);
    expect([r.exitCode, lines.at(-1)]).toEqual([2, "[user] FAIL db_missing"]);
    expect(readdirSync(dataA)).toEqual([]);
  });

  it("file rác → db_corrupt", async () => {
    writeFileSync(dbA, "đây không phải sqlite ".repeat(200));
    const r = await run(["list"]);
    expect([r.exitCode, lines.at(-1)]).toEqual([2, "[user] FAIL db_corrupt"]);
  });

  it("user_version 15 → schema_outdated, không đổi; quá mới → schema_too_new", async () => {
    await seed();
    let raw = new DatabaseSync(dbA);
    raw.exec("ALTER TABLE user_account DROP COLUMN must_change_password; PRAGMA user_version = 15");
    raw.close();
    let r = await run(["list"]);
    expect([r.exitCode, lines.at(-1)]).toEqual([2, "[user] FAIL schema_outdated db=15 need=16"]);
    raw = new DatabaseSync(dbA);
    expect(raw.prepare("PRAGMA user_version").get()).toEqual({ user_version: 15 });
    raw.exec("PRAGMA user_version = 99");
    raw.close();
    lines = [];
    r = await run(["list"]);
    expect(r.exitCode).toBe(2);
    expect(lines.at(-1)).toMatch(/^\[user\] FAIL schema_too_new db=99 code=\d+$/);
  });
});

describe("060 AC-9 user list", () => {
  it("hai tài khoản, không lộ hash", async () => {
    await seed();
    const r = await run(["list"]);
    expect(r.exitCode).toBe(0);
    expect(lines).toEqual([
      `[user] db=${dbA}`,
      "[user] OK list accounts=2",
      "  id=1 username=alice role=admin must_change=no locked=no sessions=0 last_login=2026-12-02 08:05 created=2026-12-01 03:00",
      "  id=2 username=bob role=member must_change=yes locked=no sessions=1 last_login=never created=2026-12-01 03:00",
    ]);
    expect(lines.join("\n")).not.toMatch(/scrypt\$|bob-0/);
  });

  it("DB user_version 17 (chưa có locked_at) → locked=no cho mọi tài khoản", async () => {
    await seed();
    const raw = new DatabaseSync(dbA);
    raw.exec("ALTER TABLE user_account DROP COLUMN locked_at; PRAGMA user_version = 17");
    raw.close();
    const r = await run(["list"]);
    expect(r.exitCode).toBe(0);
    const rows = lines.filter((l) => l.includes("username="));
    expect(rows).toHaveLength(2);
    for (const l of rows) expect(l).toContain("locked=no");
  });

  it("033 AC-13 tài khoản đã khoá in locked=yes; schema mới nhất (20) vẫn được chấp nhận", async () => {
    await seed();
    const raw = new DatabaseSync(dbA);
    raw.exec("UPDATE user_account SET locked_at = '2026-12-02T00:00:00.000Z' WHERE username = 'bob'");
    expect(raw.prepare("PRAGMA user_version").get()).toEqual({ user_version: 20 });
    raw.close();
    const r = await run(["list"]);
    expect(r.exitCode).toBe(0);
    expect(lines.filter((l) => l.includes("locked=")).map((l) => /username=(\w+).*locked=(\w+)/.exec(l)!.slice(1))).toEqual([["alice", "no"], ["bob", "yes"]]);
  });

  it("chưa có tài khoản → INFO setup_required", async () => {
    await seed({ bob: false });
    new DatabaseSync(dbA).exec("DELETE FROM user_account");
    const r = await run(["list"]);
    expect(r.exitCode).toBe(0);
    expect(lines.slice(1)).toEqual(["[user] OK list accounts=0", "[user] INFO setup_required url=http://localhost:4317/setup"]);
  });
});

describe("060 AC-10 user reset-password", () => {
  it("n / EOF → CANCEL exit 1, DB không đổi; câu hỏi có username và vai trò", async () => {
    await seed({ bobSessions: 2 });
    const before = snapshot();
    confirm.answers = [false];
    const r = await run(["reset-password", "BOB"]);
    expect(r.exitCode).toBe(1);
    expect(lines.at(-1)).toBe("[user] CANCEL");
    expect(confirm.questions[0]).toContain("bob");
    expect(confirm.questions[0]).toContain("member");
    expect(snapshot()).toEqual(before);
  });

  it("y hoặc --yes → OK, một dòng TEMP_PASSWORD đúng định dạng, đổi hash, cờ bật, thu hồi phiên, không ghi file nào", async () => {
    await seed({ bobSessions: 2 });
    confirm.answers = [true];
    const r = await run(["reset-password", "bob"]);
    expect(r.exitCode).toBe(0);
    expect(lines[1]).toBe("[user] OK reset-password user=2 username=bob revoked=2");
    const temp = lines.filter((l) => l.startsWith("[user] TEMP_PASSWORD "));
    expect(temp).toHaveLength(1);
    const password = temp[0]!.slice("[user] TEMP_PASSWORD ".length);
    expect(password).toMatch(FORMAT);
    expect(lines).toHaveLength(4);

    const raw = new DatabaseSync(dbA, { readOnly: true });
    const bob = raw.prepare("SELECT password_hash, must_change_password FROM user_account WHERE id = 2").get() as { password_hash: string; must_change_password: number };
    expect(await hasher.verify(password, bob.password_hash)).toBe(true);
    expect(bob.must_change_password).toBe(1);
    expect(raw.prepare("SELECT count(*) n FROM user_session WHERE user_id = 2").get()).toEqual({ n: 0 });
    raw.close();

    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
    for (const f of walk(root).filter((p) => /\.(log|json)$/.test(p))) expect(readFileSync(f, "utf8")).not.toContain(password);

    lines = [];
    expect((await run(["reset-password", "bob", "--yes"])).exitCode).toBe(0);
    expect(confirm.questions).toHaveLength(1);
  });

  it("không có tài khoản → user_not_found exit 2, không hỏi", async () => {
    await seed();
    const r = await run(["reset-password", "nobody"]);
    expect([r.exitCode, lines.at(-1), confirm.questions]).toEqual([2, "[user] FAIL user_not_found", []]);
  });
});

describe("060 AC-11 ghi khi app đang mở DB", () => {
  it("app đọc thấy hash mới, cờ, mất phiên ngay sau đó", async () => {
    await seed();
    const app = openAppStorage({ path: dbA });
    const accounts = new SqliteUserAccountRepository(app);
    const sessions = new SqliteSessionRepository(app);
    const oldHash = accounts.findById(2)!.passwordHash;
    expect(sessions.findByTokenHash("bob-0")).not.toBeNull();
    const r = await run(["reset-password", "bob", "--yes"]);
    expect(r.exitCode).toBe(0);
    expect(accounts.findById(2)).toMatchObject({ mustChangePassword: true });
    expect(accounts.findById(2)!.passwordHash).not.toBe(oldHash);
    expect(sessions.findByTokenHash("bob-0")).toBeNull();
    app.close();
  });

  it("kết nối khác giữ giao dịch ghi quá busy_timeout → db_busy exit 1, không đổi gì", { timeout: 20_000 }, async () => {
    await seed();
    const holder = openAppStorage({ path: dbA });
    const before = holder.raw.prepare("SELECT password_hash FROM user_account WHERE id = 2").get();
    holder.raw.exec("BEGIN IMMEDIATE");
    const r = await run(["reset-password", "bob", "--yes"]);
    expect([r.exitCode, lines.at(-1)]).toEqual([1, "[user] FAIL db_busy"]);
    holder.raw.exec("ROLLBACK");
    expect(holder.raw.prepare("SELECT password_hash FROM user_account WHERE id = 2").get()).toEqual(before);
    expect(holder.raw.prepare("SELECT count(*) n FROM user_session WHERE user_id = 2").get()).toEqual({ n: 1 });
    holder.close();
  });
});

describe("060 SQLITE_BUSY bọc trong StorageError", () => {
  it("lúc mở DB → db_busy exit 1", async () => {
    const r = await run(["list"], { open: () => { throw new StorageError("open_failed", "Không mở được DB", { sqliteCode: 5 }); } });
    expect([r.exitCode, lines.at(-1)]).toEqual([1, "[user] FAIL db_busy"]);
  });
});

describe("060 lỗi không lường trước", () => {
  it("một dòng FAIL, không stack, exit 1", async () => {
    const r = await run(["list"], { open: () => { throw new Error("C:\\bí mật"); } });
    expect([r.exitCode, lines.at(-1)]).toEqual([1, "[user] FAIL user unexpected"]);
    expect(lines.join("\n")).not.toContain("bí mật");
  });
});
