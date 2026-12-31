import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadMigrations, migrate, parseMigrationFileNames, runMigrations, type Migration } from "./migrations.ts";
import { openDatabase } from "./open-database.ts";
import { StorageError } from "./storage-error.ts";
import { clearAllTables } from "../../testing/clear-storage.ts";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "ghit-mig-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const m1: Migration = { number: 1, name: "0001-a", sql: "CREATE TABLE a (id INTEGER PRIMARY KEY, v TEXT) STRICT;" };
const m2: Migration = { number: 2, name: "0002-probe", sql: "CREATE TABLE probe (id INTEGER PRIMARY KEY) STRICT;" };
const tableExists = (db: ReturnType<typeof openDatabase>, name: string) =>
  db.raw.prepare("SELECT 1 x FROM sqlite_master WHERE type='table' AND name=?").get(name) !== undefined;

function catchStorage(fn: () => unknown): StorageError {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(StorageError);
    return e as StorageError;
  }
  throw new Error("không ném lỗi");
}

describe("AC-2 chỉ chạy migration chưa áp dụng", () => {
  it("giữ dữ liệu cũ, chạy lại không làm gì", () => {
    const db = openDatabase(path.join(dir, "app.db"));
    expect(runMigrations(db, [m1])).toEqual([1]);
    db.raw.exec("INSERT INTO a (v) VALUES ('giữ')");
    expect(runMigrations(db, [m1, m2])).toEqual([2]);
    expect(db.schemaVersion()).toBe(2);
    expect(db.raw.prepare("SELECT v FROM a").get()).toMatchObject({ v: "giữ" });
    expect(runMigrations(db, [m1, m2])).toEqual([]);
    expect(db.schemaVersion()).toBe(2);
    db.close();
  });
});

describe("AC-3 migration lỗi rollback trọn vẹn", () => {
  it("giữ migration trước, không chạy migration sau", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, [m1]);
    const bad: Migration = {
      number: 2,
      name: "0002-bad",
      sql: "CREATE TABLE probe (id INTEGER); THIS IS NOT SQL;",
    };
    const m3: Migration = { number: 3, name: "0003-c", sql: "CREATE TABLE c (id INTEGER) STRICT;" };
    const err = catchStorage(() => runMigrations(db, [m1, bad, m3]));
    expect(err.reason).toBe("migration_failed");
    expect(err.migration).toBe(2);
    expect(err.sqliteCode).toBeTypeOf("number");
    expect(err.message).not.toMatch(/NOT SQL/);
    expect(db.schemaVersion()).toBe(1);
    expect(tableExists(db, "probe")).toBe(false);
    expect(tableExists(db, "c")).toBe(false);
    expect(db.raw.isTransaction).toBe(false);
    expect(db.raw.prepare("SELECT count(*) n FROM a").get()).toMatchObject({ n: 0 });
  });
});

describe("AC-4 danh sách migration không hợp lệ", () => {
  it("thuần: số trùng, thiếu số, tên sai mẫu", () => {
    for (const names of [
      ["0001-a.sql", "0002-b.sql", "0002-c.sql"],
      ["0001-a.sql", "0003-c.sql"],
      ["0001-a.sql", "2-setting.sql"],
      ["0001-a.sql", "0002_Setting.sql"],
      ["0002-b.sql"],
    ]) {
      expect(catchStorage(() => parseMigrationFileNames(names)).reason).toBe("invalid_migrations");
    }
  });

  it("N2: đuôi .sql không phân biệt hoa thường, sai mẫu thì invalid_migrations", () => {
    for (const names of [["0001-a.SQL"], ["0001-a.sql", "0002-B.Sql"]]) {
      expect(catchStorage(() => parseMigrationFileNames(names)).reason).toBe("invalid_migrations");
    }
  });

  it("bỏ qua file không có đuôi .sql, sắp theo số", () => {
    expect(parseMigrationFileNames(["README.md", "0002-b.sql", "0001-a.sql"]).map((p) => p.number)).toEqual([1, 2]);
  });

  it("thư mục lỗi: từ chối trước khi áp dụng bất cứ gì", () => {
    const mdir = path.join(dir, "m");
    mkdirSync(mdir);
    writeFileSync(path.join(mdir, "0001-a.sql"), m1.sql);
    writeFileSync(path.join(mdir, "0003-c.sql"), "CREATE TABLE c (id INTEGER);");
    writeFileSync(path.join(mdir, "README.md"), "bỏ qua");
    const db = openDatabase(":memory:");
    expect(catchStorage(() => migrate(db, mdir)).reason).toBe("invalid_migrations");
    expect(db.schemaVersion()).toBe(0);
    expect(tableExists(db, "a")).toBe(false);
  });

  it("thư mục hợp lệ có README.md vẫn chạy", () => {
    const mdir = path.join(dir, "m");
    mkdirSync(mdir);
    writeFileSync(path.join(mdir, "0001-a.sql"), m1.sql);
    writeFileSync(path.join(mdir, "README.md"), "x");
    expect(loadMigrations(mdir)).toHaveLength(1);
    const db = openDatabase(":memory:");
    expect(migrate(db, mdir)).toEqual([1]);
  });

  it("runner cũng từ chối danh sách không liên tục", () => {
    const db = openDatabase(":memory:");
    expect(catchStorage(() => runMigrations(db, [m1, { ...m2, number: 3 }])).reason).toBe("invalid_migrations");
    expect(db.schemaVersion()).toBe(0);
  });
});

describe("AC-5 DB mới hơn app (mức runner)", () => {
  it("schema_too_new, không chạy gì", () => {
    const db = openDatabase(":memory:");
    db.raw.exec("PRAGMA user_version = 5");
    expect(catchStorage(() => runMigrations(db, [m1])).reason).toBe("schema_too_new");
    expect(db.schemaVersion()).toBe(5);
    expect(tableExists(db, "a")).toBe(false);
  });
});

describe("N1 lỗi hỏng DB trong lúc migrate", () => {
  it.each([11, 26, 267])("errcode %i → reason corrupt", (errcode) => {
    const fake = {
      schemaVersion: () => 0,
      transaction: () => {
        throw Object.assign(new Error("x"), { errcode, errstr: "malformed" });
      },
    } as unknown as ReturnType<typeof openDatabase>;
    const err = catchStorage(() => runMigrations(fake, [m1]));
    expect(err.reason).toBe("corrupt");
    expect(err.sqliteCode).toBe(errcode);
  });
});

describe("011 AC-14 migration 0007 job_content nhận requested", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("giữ hàng cũ, nhận requested, vẫn từ chối reason lạ, CASCADE còn", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(6));
    expect(db.schemaVersion()).toBe(6);
    const t = "2026-12-01T00:00:00Z";
    db.raw.prepare("INSERT INTO job (id, project_id, issue_id, status, priority, attempts, created_at, updated_at) VALUES (1, 'P', 'I1', 'queued', 1, 0, ?, ?)").run(t, t);
    for (const [c, r] of [["c1", "new_issue"], ["c2", "new_comment"], ["c3", "edited"]] as const) {
      db.raw.prepare("INSERT INTO job_content (job_id, content_id, reason) VALUES (1, ?, ?)").run(c, r);
    }
    expect(runMigrations(db, upTo(7))).toEqual([7]);
    const rows = db.raw.prepare("SELECT content_id, reason FROM job_content ORDER BY rowid").all();
    expect(rows).toEqual([
      { content_id: "c1", reason: "new_issue" },
      { content_id: "c2", reason: "new_comment" },
      { content_id: "c3", reason: "edited" },
    ]);
    db.raw.prepare("INSERT INTO job_content (job_id, content_id, reason) VALUES (1, 'c4', 'requested')").run();
    expect(() => db.raw.prepare("INSERT INTO job_content (job_id, content_id, reason) VALUES (1, 'c5', 'weird')").run()).toThrow();
    expect(db.raw.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    db.raw.prepare("DELETE FROM job WHERE id = 1").run();
    expect(db.raw.prepare("SELECT count(*) n FROM job_content").get()).toEqual({ n: 0 });
  });
});

describe("013a AC-2 migration 0010 giữ dữ liệu cũ", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);
  const t = "2026-12-01T00:00:00Z";

  it("nâng cấp từ 9: seq, source, project_issue từ issue; dữ liệu cũ không đổi", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(9));
    expect(db.schemaVersion()).toBe(9);
    db.raw.prepare("INSERT INTO tracked_project (id, owner, owner_type, number, baselined_at, last_polled_at, title) VALUES ('org:a/1', 'a', 'org', 1, ?, ?, 'Bảng A')").run(t, t);
    db.raw.prepare("INSERT INTO tracked_project (id, owner, owner_type, number) VALUES ('org:a/2', 'a', 'org', 2)").run();
    const ins = "INSERT INTO issue (id, project_id, gh_updated_at, closed, contents_loaded, repo, number, url, assignees, unread_since, last_translated_at, listening) VALUES (?, 'org:a/1', ?, ?, 1, 'o/r', 1, 'u', '[]', ?, ?, ?)";
    db.raw.prepare(ins).run("I1", t, 0, t, null, 0);
    db.raw.prepare(ins).run("I2", t, 1, null, t, null);
    const before = db.raw.prepare("SELECT * FROM issue ORDER BY id").all();

    expect(runMigrations(db, upTo(10))).toEqual([10]);
    expect(db.schemaVersion()).toBe(10);
    expect(db.raw.prepare("SELECT id, seq, source, status_field, closed_statuses, removed_at, baselined_at, title FROM tracked_project ORDER BY seq").all()).toEqual([
      { id: "org:a/1", seq: 1, source: "config", status_field: "Status", closed_statuses: "[]", removed_at: null, baselined_at: t, title: "Bảng A" },
      { id: "org:a/2", seq: 2, source: "config", status_field: "Status", closed_statuses: "[]", removed_at: null, baselined_at: null, title: null },
    ]);
    expect(db.raw.prepare("SELECT project_id, issue_id, closed, on_board FROM project_issue ORDER BY issue_id").all()).toEqual([
      { project_id: "org:a/1", issue_id: "I1", closed: 0, on_board: 1 },
      { project_id: "org:a/1", issue_id: "I2", closed: 1, on_board: 1 },
    ]);
    expect(db.raw.prepare("SELECT * FROM issue ORDER BY id").all()).toEqual(before);
  });

  it("DB rỗng ở 9 cũng lên 10; seq duy nhất", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(9));
    expect(runMigrations(db, upTo(10))).toEqual([10]);
    db.raw.prepare("INSERT INTO tracked_project (id, owner, owner_type, number, seq) VALUES ('org:a/1', 'a', 'org', 1, 1)").run();
    expect(() => db.raw.prepare("INSERT INTO tracked_project (id, owner, owner_type, number, seq) VALUES ('org:a/2', 'a', 'org', 2, 1)").run()).toThrow();
  });
});

describe("023 AC-2 migration 0011 issue_card", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);
  const t = "2026-12-01T00:00:00Z";

  it("nâng cấp từ 10: bảng issue_card rỗng, dữ liệu cũ không đổi", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(10));
    expect(db.schemaVersion()).toBe(10);
    db.raw.prepare("INSERT INTO tracked_project (id, owner, owner_type, number, baselined_at) VALUES ('org:a/1', 'a', 'org', 1, ?)").run(t);
    db.raw.prepare("INSERT INTO issue (id, project_id, gh_updated_at, closed, contents_loaded) VALUES ('I1', 'org:a/1', ?, 0, 0)").run(t);
    db.raw.prepare("INSERT INTO issue (id, project_id, gh_updated_at, closed, contents_loaded, repo, number, url, assignees) VALUES ('I2', 'org:a/1', ?, 0, 1, 'o/r', 1, 'u', '[]')").run(t);
    db.raw.prepare("INSERT INTO project_issue (project_id, issue_id, closed, on_board) VALUES ('org:a/1', 'I1', 0, 1)").run();
    const tables = ["issue", "content", "project_issue", "tracked_project"];
    const before = tables.map((n) => db.raw.prepare(`SELECT * FROM ${n}`).all());
    expect(runMigrations(db, upTo(11))).toEqual([11]);
    expect(db.schemaVersion()).toBe(11);
    expect(db.raw.prepare("SELECT count(*) n FROM issue_card").get()).toEqual({ n: 0 });
    expect(tables.map((n) => db.raw.prepare(`SELECT * FROM ${n}`).all())).toEqual(before);
  });

  it("DB rỗng ở 10 lên 11 không lỗi", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(10));
    expect(runMigrations(db, upTo(11))).toEqual([11]);
  });
});

describe("048 AC-2 migration 0012 viewing_project", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("nâng cấp từ 11: bảng rỗng, dữ liệu cũ không đổi", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(11));
    db.raw.prepare("INSERT INTO tracked_project (id, owner, owner_type, number, seq) VALUES ('org:a/1', 'a', 'org', 1, 1)").run();
    db.raw.prepare("INSERT INTO tracked_project (id, owner, owner_type, number, seq) VALUES ('org:a/2', 'a', 'org', 2, 2)").run();
    const before = db.raw.prepare("SELECT * FROM tracked_project").all();
    expect(runMigrations(db, upTo(12))).toEqual([12]);
    expect(db.schemaVersion()).toBe(12);
    expect(db.raw.prepare("SELECT count(*) n FROM viewing_project").get()).toEqual({ n: 0 });
    expect(db.raw.prepare("SELECT * FROM tracked_project").all()).toEqual(before);
  });
});

describe("029 AC-4 migration 0013 identity-access", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("nâng cấp từ 12: hai bảng rỗng, dữ liệu Tracking và viewing_project cũ không đổi", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(12));
    db.raw.prepare("INSERT INTO tracked_project (id, owner, owner_type, number, seq) VALUES ('org:a/1', 'a', 'org', 1, 1)").run();
    db.raw.prepare("INSERT INTO viewing_project (viewer_id, project_id, selected_at) VALUES ('local', 'org:a/1', '2026-12-01T00:00:00.000Z')").run();
    const before = ["tracked_project", "viewing_project"].map((t) => db.raw.prepare(`SELECT * FROM ${t}`).all());
    expect(runMigrations(db, upTo(13))).toEqual([13]);
    expect(db.schemaVersion()).toBe(13);
    expect(db.raw.prepare("SELECT count(*) n FROM user_account").get()).toEqual({ n: 0 });
    expect(db.raw.prepare("SELECT count(*) n FROM user_session").get()).toEqual({ n: 0 });
    expect(["tracked_project", "viewing_project"].map((t) => db.raw.prepare(`SELECT * FROM ${t}`).all())).toEqual(before);
  });

  it("username_key UNIQUE, role CHECK, không cột nào chứa token", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(13));
    const ins = db.raw.prepare("INSERT INTO user_account (username, username_key, role, password_hash, created_at, password_changed_at) VALUES (?, ?, ?, 'h', 't', 't')");
    ins.run("Octo", "octo", "admin");
    expect(() => ins.run("octo", "octo", "admin")).toThrow(/UNIQUE/);
    expect(() => ins.run("x", "x", "root")).toThrow(/CHECK/);
    const cols = (db.raw.prepare("PRAGMA table_info(user_session)").all() as Array<{ name: string }>).map((c) => c.name);
    expect(cols).toEqual(["token_hash", "user_id", "created_at", "expires_at"]);
  });
});

describe("030 AC-4 migration 0014 tool-project-grants", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("nâng cấp từ 13: hai bảng rỗng, tài khoản và phiên cũ không đổi, user_version = 14", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(13));
    db.raw.prepare("INSERT INTO user_account (username, username_key, role, password_hash, created_at, password_changed_at) VALUES ('Octo', 'octo', 'admin', 'h', 't', 't')").run();
    db.raw.prepare("INSERT INTO user_session (token_hash, user_id, created_at, expires_at) VALUES ('x', 1, 't', 'u')").run();
    const before = ["user_account", "user_session"].map((t) => db.raw.prepare(`SELECT * FROM ${t}`).all());
    expect(runMigrations(db, upTo(14))).toEqual([14]);
    expect(db.schemaVersion()).toBe(14);
    expect(db.raw.prepare("SELECT count(*) n FROM user_tool_grant").get()).toEqual({ n: 0 });
    expect(db.raw.prepare("SELECT count(*) n FROM user_project_grant").get()).toEqual({ n: 0 });
    expect(["user_account", "user_session"].map((t) => db.raw.prepare(`SELECT * FROM ${t}`).all())).toEqual(before);
  });

  it("khoá ngoại: tool grant cần tài khoản; project grant cần tool grant cùng (user_id, tool)", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(14));
    db.raw.prepare("INSERT INTO user_account (username, username_key, role, password_hash, created_at, password_changed_at) VALUES ('M', 'm', 'member', 'h', 't', 't')").run();
    expect(() => db.raw.prepare("INSERT INTO user_tool_grant (user_id, tool, granted_at) VALUES (99, 'translator', 't')").run()).toThrow(/FOREIGN KEY/);
    expect(() => db.raw.prepare("INSERT INTO user_project_grant (user_id, tool, project_id) VALUES (1, 'translator', 'org:a/1')").run()).toThrow(/FOREIGN KEY/);
    db.raw.prepare("INSERT INTO user_tool_grant (user_id, tool, granted_at) VALUES (1, 'translator', 't')").run();
    expect(() => db.raw.prepare("INSERT INTO user_project_grant (user_id, tool, project_id) VALUES (1, 'translator', 'org:a/1')").run()).not.toThrow();
  });
});

describe("058 AC-3 migration 0015 invite-links", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("nâng cấp từ 14: bảng rỗng, dữ liệu cũ không đổi, user_version = 15", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(14));
    db.raw.prepare("INSERT INTO user_account (username, username_key, role, password_hash, created_at, password_changed_at) VALUES ('Octo', 'octo', 'admin', 'h', 't', 't')").run();
    db.raw.prepare("INSERT INTO user_session (token_hash, user_id, created_at, expires_at) VALUES ('x', 1, 't', 'u')").run();
    const tables = ["user_account", "user_session", "user_tool_grant", "user_project_grant"];
    const before = tables.map((t) => db.raw.prepare(`SELECT * FROM ${t}`).all());
    expect(runMigrations(db, upTo(15))).toEqual([15]);
    expect(db.schemaVersion()).toBe(15);
    expect(db.raw.prepare("SELECT count(*) n FROM invite_link").get()).toEqual({ n: 0 });
    expect(tables.map((t) => db.raw.prepare(`SELECT * FROM ${t}`).all())).toEqual(before);
  });
});

describe("060 AC-2 migration 0016 password-reset", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("nâng cấp từ 15: hàng cũ có must_change_password = 0, user_version = 16, CHECK 0/1", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(15));
    db.raw.prepare("INSERT INTO user_account (username, username_key, role, password_hash, created_at, password_changed_at) VALUES ('Octo', 'octo', 'admin', 'h', 't', 't')").run();
    expect(runMigrations(db, upTo(16))).toEqual([16]);
    expect(db.schemaVersion()).toBe(16);
    expect(db.raw.prepare("SELECT must_change_password AS m FROM user_account").get()).toEqual({ m: 0 });
    expect(() => db.raw.prepare("UPDATE user_account SET must_change_password = 2").run()).toThrow(/CHECK/);
  });
});

describe("059 AC-3 migration 0017 invite-signup", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("nâng cấp từ 16 giữ dữ liệu cũ, tạo invite_signup rỗng, user_version = 17, ràng buộc", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(16));
    db.raw.prepare("INSERT INTO user_account (username, username_key, role, password_hash, created_at, password_changed_at) VALUES ('Octo', 'octo', 'admin', 'h', 't', 't')").run();
    db.raw.prepare("INSERT INTO invite_link (token, grants, created_by, created_at) VALUES ('tok', '[]', 1, 't')").run();
    const before = ["user_account", "invite_link"].map((t) => db.raw.prepare(`SELECT * FROM ${t}`).all());
    expect(runMigrations(db, upTo(17))).toEqual([17]);
    expect(db.schemaVersion()).toBe(17);
    expect(db.raw.prepare("SELECT count(*) n FROM invite_signup").get()).toEqual({ n: 0 });
    expect(["user_account", "invite_link"].map((t) => db.raw.prepare(`SELECT * FROM ${t}`).all())).toEqual(before);
    const ins = (u: number, i: number) => db.raw.prepare("INSERT INTO invite_signup (user_id, invite_id, created_at) VALUES (?, ?, 't')").run(u, i);
    expect(() => ins(99, 1)).toThrow(/FOREIGN KEY/);
    expect(() => ins(1, 99)).toThrow(/FOREIGN KEY/);
    ins(1, 1);
    expect(() => ins(1, 1)).toThrow(/PRIMARY KEY|UNIQUE/);
  });
});

describe("033 AC-2 migration 0018 account-lock", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("nâng cấp từ 17 giữ cột cũ, locked_at = NULL, user_version = 18", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(17));
    db.raw.prepare("INSERT INTO user_account (username, username_key, role, password_hash, created_at, password_changed_at) VALUES ('Octo', 'octo', 'admin', 'h', 't', 't')").run();
    db.raw.prepare("INSERT INTO user_account (username, username_key, role, password_hash, created_at, password_changed_at) VALUES ('B', 'b', 'member', 'h', 't', 't')").run();
    const before = db.raw.prepare("SELECT * FROM user_account").all();
    expect(runMigrations(db, upTo(18))).toEqual([18]);
    expect(db.schemaVersion()).toBe(18);
    const after = db.raw.prepare("SELECT * FROM user_account").all() as Array<Record<string, unknown>>;
    expect(after.map((r) => r.locked_at)).toEqual([null, null]);
    expect(after.map(({ locked_at: _l, ...rest }) => rest)).toEqual(before);
  });
});

describe("067 migration 0019 ai-secrets", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("nâng cấp từ 18: tạo ai_key và ai_base_url rỗng, user_version = 19, bảng cũ giữ nguyên", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(18));
    db.raw.prepare("INSERT INTO user_account (username, username_key, role, password_hash, created_at, password_changed_at) VALUES ('Octo', 'octo', 'admin', 'h', 't', 't')").run();
    expect(runMigrations(db, upTo(19))).toEqual([19]);
    expect(db.schemaVersion()).toBe(19);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM ai_key").get()).toEqual({ n: 0 });
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM ai_base_url").get()).toEqual({ n: 0 });
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM user_account").get()).toEqual({ n: 1 });
  });
});

describe("089 migration 0020 worklog-jira-connection", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("tên file 0020-worklog-jira-connection", () => {
    expect(all.find((m) => m.number === 20)?.name).toBe("0020-worklog-jira-connection");
  });

  it("nâng cấp từ 19: tạo worklog_jira_link và worklog_jira_pat rỗng, user_version = 20, dữ liệu 0019 và bảng cũ giữ nguyên", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(19));
    db.raw.prepare("INSERT INTO user_account (username, username_key, role, password_hash, created_at, password_changed_at) VALUES ('Octo', 'octo', 'admin', 'h', 't', 't')").run();
    db.raw.prepare("INSERT INTO ai_key (owner, sealed_token, token_hint, model, auth_header, created_at, updated_at) VALUES ('user:1', 'v1:a:b:c:d', 'sk-…WXYZ', 'm', 'bearer', 't', 't')").run();
    db.raw.prepare("INSERT INTO ai_base_url (id, sealed_url, updated_at) VALUES (1, 'v1:e:f:g:h', 't')").run();
    db.raw.prepare("INSERT INTO setting (key, value) VALUES ('worklog.jiraBaseUrl', 'https://jira.example.test')").run();
    const before = ["user_account", "ai_key", "ai_base_url", "setting"].map((t) => db.raw.prepare(`SELECT * FROM ${t}`).all());
    expect(runMigrations(db, upTo(20))).toEqual([20]);
    expect(db.schemaVersion()).toBe(20);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM worklog_jira_link").get()).toEqual({ n: 0 });
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM worklog_jira_pat").get()).toEqual({ n: 0 });
    expect(["user_account", "ai_key", "ai_base_url", "setting"].map((t) => db.raw.prepare(`SELECT * FROM ${t}`).all())).toEqual(before);
  });
});

describe("091 migration 0021 worklog-day-off (AC-17)", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("tên file 0021-worklog-day-off", () => {
    expect(all.find((m) => m.number === 21)?.name).toBe("0021-worklog-day-off");
  });

  it("nâng cấp từ 20: tạo worklog_day_off rỗng, user_version = 21, dữ liệu 0020 giữ nguyên; khoá (user_id, day), user_id > 0", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(20));
    db.raw.prepare("INSERT INTO worklog_jira_link (user_id, jira_key, jira_name, display_name, linked_at, refreshed_at) VALUES (7, 'JIRAUSER1', 'n', NULL, 't', 't')").run();
    db.raw.prepare("INSERT INTO worklog_jira_pat (user_id, sealed_token, token_hint, jira_base_url, created_at, updated_at) VALUES (7, 'v1:a:b:c:d', '…WXYZ', 'https://jira.example.test', 't', 't')").run();
    const before = ["worklog_jira_link", "worklog_jira_pat"].map((t) => db.raw.prepare(`SELECT * FROM ${t}`).all());
    expect(runMigrations(db, upTo(21))).toEqual([21]);
    expect(db.schemaVersion()).toBe(21);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM worklog_day_off").get()).toEqual({ n: 0 });
    expect(["worklog_jira_link", "worklog_jira_pat"].map((t) => db.raw.prepare(`SELECT * FROM ${t}`).all())).toEqual(before);
    const insert = db.raw.prepare("INSERT INTO worklog_day_off (user_id, day, created_at) VALUES (?, ?, 't')");
    insert.run(7, "2026-12-03");
    expect(() => insert.run(7, "2026-12-03")).toThrow();
    expect(() => insert.run(0, "2026-12-04")).toThrow();
    insert.run(8, "2026-12-03");
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM worklog_day_off").get()).toEqual({ n: 2 });
    db.close();
  });
});

describe("092 migration 0022 worklog-reminder-time (AC-15)", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("tên file 0022-worklog-reminder-time", () => {
    expect(all.find((m) => m.number === 22)?.name).toBe("0022-worklog-reminder-time");
  });

  it("nâng cấp từ 21: tạo worklog_reminder_time rỗng, user_version = 22, dữ liệu 0020–0021 giữ nguyên; khoá (user_id, time), user_id > 0", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(21));
    db.raw.prepare("INSERT INTO worklog_jira_link (user_id, jira_key, jira_name, display_name, linked_at, refreshed_at) VALUES (7, 'JIRAUSER1', 'n', NULL, 't', 't')").run();
    db.raw.prepare("INSERT INTO worklog_day_off (user_id, day, created_at) VALUES (7, '2026-12-03', 't')").run();
    const before = ["worklog_jira_link", "worklog_day_off"].map((t) => db.raw.prepare(`SELECT * FROM ${t}`).all());
    expect(runMigrations(db, upTo(22))).toEqual([22]);
    expect(db.schemaVersion()).toBe(22);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM worklog_reminder_time").get()).toEqual({ n: 0 });
    expect(["worklog_jira_link", "worklog_day_off"].map((t) => db.raw.prepare(`SELECT * FROM ${t}`).all())).toEqual(before);
    const insert = db.raw.prepare("INSERT INTO worklog_reminder_time (user_id, time, created_at) VALUES (?, ?, 't')");
    insert.run(7, "09:00");
    expect(() => insert.run(7, "09:00")).toThrow();
    expect(() => insert.run(0, "10:00")).toThrow();
    insert.run(8, "09:00");
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM worklog_reminder_time").get()).toEqual({ n: 2 });
    db.close();
  });
});

describe("093 migration 0023 logging-rule-set (AC-12)", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("tên file 0023-logging-rule-set", () => {
    expect(all.find((m) => m.number === 23)?.name).toBe("0023-logging-rule-set");
  });

  it("nâng cấp từ 22: tạo hai bảng rỗng, user_version = 23, dữ liệu 0020–0022 giữ nguyên; một bộ mỗi người, ID không dùng lại, phiên bản (bộ, số) duy nhất, số > 0, bộ phải tồn tại", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(22));
    db.raw.prepare("INSERT INTO worklog_day_off (user_id, day, created_at) VALUES (7, '2026-12-03', 't')").run();
    db.raw.prepare("INSERT INTO worklog_reminder_time (user_id, time, created_at) VALUES (7, '09:00', 't')").run();
    const before = ["worklog_day_off", "worklog_reminder_time"].map((t) => db.raw.prepare(`SELECT * FROM ${t}`).all());
    expect(runMigrations(db, upTo(23))).toEqual([23]);
    expect(db.schemaVersion()).toBe(23);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM logging_rule_set").get()).toEqual({ n: 0 });
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM logging_rule_set_version").get()).toEqual({ n: 0 });
    expect(["worklog_day_off", "worklog_reminder_time"].map((t) => db.raw.prepare(`SELECT * FROM ${t}`).all())).toEqual(before);

    const insertSet = db.raw.prepare("INSERT INTO logging_rule_set (owner_user_id, created_at) VALUES (?, 't')");
    const first = Number(insertSet.run(7).lastInsertRowid);
    expect(() => insertSet.run(7)).toThrow();
    expect(() => insertSet.run(0)).toThrow();
    const insertVersion = db.raw.prepare("INSERT INTO logging_rule_set_version (rule_set_id, version, content, saved_at) VALUES (?, ?, '{\"rows\":[]}', 't')");
    insertVersion.run(first, 1);
    expect(() => insertVersion.run(first, 1)).toThrow();
    expect(() => insertVersion.run(first, 0)).toThrow();
    expect(() => insertVersion.run(first + 100, 1)).toThrow();
    db.raw.prepare("DELETE FROM logging_rule_set_version").run();
    db.raw.prepare("DELETE FROM logging_rule_set").run();
    expect(Number(insertSet.run(7).lastInsertRowid)).toBe(first + 1);
    db.close();
  });
});

describe("094 migration 0024 logging-rule-sets-multi (AC-10)", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);
  const content093 = '{"rows":[{"project":"Core API","kind":"A","defaultLogTicket":null,"workTypeTickets":[],"signals":{"jiraPrefixes":["CORE"],"repos":[],"keywords":[]},"referencePatterns":["CORE-{số}"]}]}';

  it("tên file 0024-logging-rule-sets-multi; 0023 không đổi", () => {
    expect(all.find((m) => m.number === 24)?.name).toBe("0024-logging-rule-sets-multi");
    expect(all.find((m) => m.number === 23)?.sql).toContain("CREATE UNIQUE INDEX logging_rule_set_one_per_owner");
  });

  it("nâng cấp từ 23 có dữ liệu 093: bộ cũ name 'Bộ rule 1', active 1, deleted_at NULL; phiên bản giữ nguyên; user_version = 24", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(23));
    const insertSet = db.raw.prepare("INSERT INTO logging_rule_set (owner_user_id, created_at) VALUES (?, 't')");
    const mai = Number(insertSet.run(7).lastInsertRowid);
    const an = Number(insertSet.run(8).lastInsertRowid);
    db.raw.prepare("INSERT INTO logging_rule_set_version (rule_set_id, version, content, saved_at) VALUES (?, 1, ?, 't1')").run(mai, content093);
    const versionsBefore = db.raw.prepare("SELECT * FROM logging_rule_set_version").all();
    expect(runMigrations(db, upTo(24))).toEqual([24]);
    expect(db.schemaVersion()).toBe(24);
    expect(db.raw.prepare("SELECT id, owner_user_id, name, active, deleted_at FROM logging_rule_set ORDER BY id").all()).toEqual([
      { id: mai, owner_user_id: 7, name: "Bộ rule 1", active: 1, deleted_at: null },
      { id: an, owner_user_id: 8, name: "Bộ rule 1", active: 1, deleted_at: null },
    ]);
    expect(db.raw.prepare("SELECT * FROM logging_rule_set_version").all()).toEqual(versionsBefore);
    db.close();
  });

  it("index một-bộ-mỗi-người đã bỏ; index bộ-đang-dùng chặn hai bộ active của cùng người; bộ đã xoá không active; ID không dùng lại", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(24));
    const indexes = db.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'logging_rule_set' AND sql IS NOT NULL ORDER BY name").all();
    expect(indexes).toEqual([{ name: "logging_rule_set_one_active" }]);
    const insert = db.raw.prepare("INSERT INTO logging_rule_set (owner_user_id, name, active, created_at, deleted_at) VALUES (?, ?, ?, 't', ?)");
    const a = Number(insert.run(7, "A", 1, null).lastInsertRowid);
    insert.run(7, "B", 0, null);
    insert.run(8, "A", 1, null);
    expect(() => insert.run(7, "C", 1, null)).toThrow();
    expect(() => insert.run(7, "D", 0, "t")).not.toThrow();
    expect(() => insert.run(7, "E", 1, "t")).toThrow();
    expect(() => insert.run(7, "F", 2, null)).toThrow();
    db.raw.prepare("DELETE FROM logging_rule_set WHERE id > ?").run(a);
    const next = Number(insert.run(9, "X", 0, null).lastInsertRowid);
    expect(next).toBeGreaterThan(a + 3);
    db.close();
  });
});

describe("095 migration 0025 worklog-draft-chat (AC-14)", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("tên file 0025-worklog-draft-chat; 0024 không đổi", () => {
    expect(all.find((m) => m.number === 25)?.name).toBe("0025-worklog-draft-chat");
    expect(all.find((m) => m.number === 24)?.sql).toContain("CREATE UNIQUE INDEX logging_rule_set_one_active");
  });

  it("nâng cấp từ 24: bốn bảng mới rỗng, user_version = 25, dữ liệu cũ giữ nguyên", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(24));
    db.raw.prepare("INSERT INTO worklog_day_off (user_id, day, created_at) VALUES (7, '2026-12-03', 't')").run();
    db.raw.prepare("INSERT INTO logging_rule_set (owner_user_id, name, active, created_at) VALUES (7, 'A', 1, 't')").run();
    const before = ["worklog_day_off", "logging_rule_set"].map((t) => db.raw.prepare(`SELECT * FROM ${t}`).all());
    expect(runMigrations(db, upTo(25))).toEqual([25]);
    expect(db.schemaVersion()).toBe(25);
    for (const t of ["worklog_draft_day", "worklog_draft_entry", "worklog_chat_thread", "worklog_chat_message"]) {
      expect(tableExists(db, t)).toBe(true);
      expect(db.raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get()).toEqual({ n: 0 });
    }
    expect(["worklog_day_off", "logging_rule_set"].map((t) => db.raw.prepare(`SELECT * FROM ${t}`).all())).toEqual(before);
    db.close();
  });

  it("một luồng mở mỗi người; xoá luồng xoá tin (cascade); CHECK vai trò, nguồn ticket, thời lượng, phiên bản", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(25));
    const thread = db.raw.prepare("INSERT INTO worklog_chat_thread (owner_user_id, created_at, closed_at) VALUES (?, 't', ?)");
    const open = Number(thread.run(7, null).lastInsertRowid);
    expect(() => thread.run(7, null)).toThrow();
    expect(() => thread.run(7, "t")).not.toThrow();
    const message = db.raw.prepare("INSERT INTO worklog_chat_message (thread_id, role, text, payload, created_at) VALUES (?, ?, 'x', NULL, 't')");
    message.run(open, "user");
    message.run(open, "assistant");
    expect(() => message.run(open, "system")).toThrow();
    expect(() => message.run(open + 100, "user")).toThrow();
    db.raw.prepare("DELETE FROM worklog_chat_thread WHERE id = ?").run(open);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM worklog_chat_message").get()).toEqual({ n: 0 });

    const entry = db.raw.prepare(
      "INSERT INTO worklog_draft_entry (owner_user_id, date, position, log_ticket, work_ref, duration_minutes, description, ticket_source, ai_origin, created_at, updated_at) VALUES (7, '2026-12-11', 0, NULL, NULL, ?, 'd', ?, NULL, 't', 't')",
    );
    entry.run(null, null);
    entry.run(1440, "outside");
    expect(() => entry.run(0, null)).toThrow();
    expect(() => entry.run(1441, null)).toThrow();
    expect(() => entry.run(60, "ai")).toThrow();
    const day = db.raw.prepare("INSERT INTO worklog_draft_day (owner_user_id, date, version, updated_at) VALUES (7, ?, ?, 't')");
    day.run("2026-12-11", 1);
    expect(() => day.run("2026-12-11", 2)).toThrow();
    expect(() => day.run("2026-12-10", 0)).toThrow();
    db.close();
  });
});

describe("096 migration 0026 worklog-log-batch (AC-12)", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("tên file 0026-worklog-log-batch; 0025 không đổi", () => {
    expect(all.find((m) => m.number === 26)?.name).toBe("0026-worklog-log-batch");
    expect(all.find((m) => m.number === 25)?.sql).toContain("CREATE TABLE worklog_draft_entry");
  });

  it("nâng cấp từ 25: hai bảng mới rỗng, user_version = 26, nháp cũ giữ nguyên", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(25));
    db.raw.prepare("INSERT INTO worklog_draft_day (owner_user_id, date, version, updated_at) VALUES (7, '2026-12-11', 3, 't')").run();
    const before = db.raw.prepare("SELECT * FROM worklog_draft_day").all();
    expect(runMigrations(db, upTo(26))).toEqual([26]);
    expect(db.schemaVersion()).toBe(26);
    for (const t of ["worklog_log_batch", "worklog_logged_entry"]) {
      expect(tableExists(db, t)).toBe(true);
      expect(db.raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get()).toEqual({ n: 0 });
    }
    expect(db.raw.prepare("SELECT * FROM worklog_draft_day").all()).toEqual(before);
    db.close();
  });

  it("khoá ngoại batch_id; CHECK stopped, verify, ticket_source, thời lượng; id không dùng lại", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(26));
    const batch = db.raw.prepare("INSERT INTO worklog_log_batch (owner_user_id, started_at, stopped) VALUES (7, 't', ?)");
    const b = Number(batch.run(null).lastInsertRowid);
    batch.run("deadline");
    expect(() => batch.run("khác")).toThrow();
    const entry = db.raw.prepare(
      "INSERT INTO worklog_logged_entry (owner_user_id, batch_id, draft_entry_id, date, issue_key, jira_worklog_id, started, time_spent_seconds, comment, work_ref, ticket_source, rule_set_id, rule_version, ai_origin, verify, logged_at) VALUES (7, ?, 1, '2026-12-11', 'SM-1', '700001', 's', ?, 'c', NULL, ?, NULL, NULL, NULL, ?, 't')",
    );
    const e = Number(entry.run(b, 60, "rules", null).lastInsertRowid);
    entry.run(b, 60, null, "day,author");
    expect(() => entry.run(b + 100, 60, null, null)).toThrow();
    expect(() => entry.run(b, 0, null, null)).toThrow();
    expect(() => entry.run(b, 60, "ai", null)).toThrow();
    expect(() => entry.run(b, 60, null, "author,day")).toThrow();
    db.raw.prepare("DELETE FROM worklog_logged_entry WHERE id = ?").run(e + 1);
    expect(Number(entry.run(b, 60, null, null).lastInsertRowid)).toBe(e + 2);
    db.close();
  });
});

describe("102 migration 0027 worklog-jira-flavor (AC-12)", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);
  const columnsOf = (db: ReturnType<typeof openDatabase>, table: string) => (db.raw.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);

  it("tên file 0027-worklog-jira-flavor; 0020, 0026 không đổi", () => {
    expect(all.find((m) => m.number === 27)?.name).toBe("0027-worklog-jira-flavor");
    expect(all.find((m) => m.number === 26)?.name).toBe("0026-worklog-log-batch");
    expect(all.find((m) => m.number === 20)?.sql).toContain("CREATE TABLE worklog_jira_pat");
    expect(all.find((m) => m.number === 20)?.sql).not.toContain("flavor");
  });

  it("nâng cấp từ 26: hai cột flavor, hàng có sẵn = server, mọi cột cũ giữ nguyên giá trị; user_version = 27", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(26));
    db.raw.prepare("INSERT INTO worklog_jira_link (user_id, jira_key, jira_name, display_name, linked_at, refreshed_at) VALUES (7, 'mai.k', 'mai', 'Mai', 't0', 't1')").run();
    db.raw.prepare("INSERT INTO worklog_jira_pat (user_id, sealed_token, token_hint, jira_base_url, rejected_reason, created_at, updated_at) VALUES (7, 'v1:x', '…WXYZ', 'https://jira.example.test', 'jira_rejected', 't0', 't1')").run();
    const before = { link: db.raw.prepare("SELECT * FROM worklog_jira_link").all(), pat: db.raw.prepare("SELECT * FROM worklog_jira_pat").all() };
    expect(runMigrations(db, upTo(27))).toEqual([27]);
    expect(db.schemaVersion()).toBe(27);
    expect(columnsOf(db, "worklog_jira_link")).toEqual(["user_id", "jira_key", "jira_name", "display_name", "linked_at", "refreshed_at", "flavor"]);
    expect(columnsOf(db, "worklog_jira_pat")).toEqual(["user_id", "sealed_token", "token_hint", "jira_base_url", "rejected_reason", "created_at", "updated_at", "flavor"]);
    expect(db.raw.prepare("SELECT * FROM worklog_jira_link").all()).toEqual(before.link.map((r) => ({ ...(r as object), flavor: "server" })));
    expect(db.raw.prepare("SELECT * FROM worklog_jira_pat").all()).toEqual(before.pat.map((r) => ({ ...(r as object), flavor: "server" })));
    db.close();
  });

  it("CHECK flavor ∈ {server, cloud}, NOT NULL; mặc định server", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(27));
    const link = db.raw.prepare("INSERT INTO worklog_jira_link (user_id, jira_key, jira_name, linked_at, refreshed_at, flavor) VALUES (?, ?, 'n', 't', 't', ?)");
    link.run(1, "k1", "server");
    link.run(2, "k2", "cloud");
    for (const bad of ["dc", "Cloud", "", null]) expect(() => link.run(3, "k3", bad)).toThrow();
    const pat = db.raw.prepare("INSERT INTO worklog_jira_pat (user_id, sealed_token, token_hint, jira_base_url, created_at, updated_at, flavor) VALUES (?, 's', 'h', 'u', 't', 't', ?)");
    pat.run(1, "cloud");
    for (const bad of ["SERVER", "x", null]) expect(() => pat.run(2, bad)).toThrow();
    db.raw.prepare("INSERT INTO worklog_jira_pat (user_id, sealed_token, token_hint, jira_base_url, created_at, updated_at) VALUES (5, 's', 'h', 'u', 't', 't')").run();
    expect(db.raw.prepare("SELECT flavor FROM worklog_jira_pat WHERE user_id = 5").get()).toEqual({ flavor: "server" });
    db.close();
  });
});

describe("099 migration 0028 worklog-edit-example (AC-9)", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("tên file 0028-worklog-edit-example; 0026, 0027 không đổi", () => {
    expect(all.find((m) => m.number === 28)?.name).toBe("0028-worklog-edit-example");
    expect(all.find((m) => m.number === 27)?.name).toBe("0027-worklog-jira-flavor");
    expect(all.find((m) => m.number === 26)?.sql).not.toContain("worklog_edit_example");
  });

  it("nâng cấp từ 27: một bảng mới rỗng, user_version = 28, dữ liệu cũ giữ nguyên", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(27));
    db.raw.prepare("INSERT INTO worklog_log_batch (owner_user_id, started_at) VALUES (7, 't')").run();
    const before = db.raw.prepare("SELECT * FROM worklog_log_batch").all();
    const tablesBefore = (db.raw.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]).map((t) => t.name);
    expect(runMigrations(db, upTo(28))).toEqual([28]);
    expect(db.schemaVersion()).toBe(28);
    const tablesAfter = (db.raw.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]).map((t) => t.name);
    expect(tablesAfter.filter((t) => !tablesBefore.includes(t))).toEqual(["worklog_edit_example"]);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM worklog_edit_example").get()).toEqual({ n: 0 });
    expect(db.raw.prepare("SELECT * FROM worklog_log_batch").all()).toEqual(before);
    db.close();
  });

  it("CHECK chủ, bộ, phiên bản dương; NOT NULL; id không dùng lại", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(28));
    const ins = db.raw.prepare(
      "INSERT INTO worklog_edit_example (owner_user_id, rule_set_id, rule_version, user_text, ai_entry, logged_entry, logged_entry_id, created_at) VALUES (?, ?, ?, 'u', '{}', '{}', NULL, 't')",
    );
    const a = Number(ins.run(7, 1, 1).lastInsertRowid);
    ins.run(7, 1, 1);
    for (const bad of [[0, 1, 1], [7, 0, 1], [7, 1, 0], [7, null, 1], [7, 1, null]]) expect(() => ins.run(...(bad as [number, number, number]))).toThrow();
    db.raw.prepare("DELETE FROM worklog_edit_example WHERE id = ?").run(a + 1);
    expect(Number(ins.run(7, 1, 1).lastInsertRowid)).toBe(a + 2);
    db.close();
  });
});

describe("100 migration 0029 logging-rule-set-share (AC-10)", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("tên file 0029-logging-rule-set-share; 0023, 0024, 0028 không đổi", () => {
    expect(all.find((m) => m.number === 29)?.name).toBe("0029-logging-rule-set-share");
    expect(all.find((m) => m.number === 28)?.name).toBe("0028-worklog-edit-example");
    for (const n of [23, 24, 28]) expect(all.find((m) => m.number === n)?.sql).not.toContain("logging_rule_set_share");
  });

  it("nâng cấp từ 28: một bảng mới rỗng, user_version = 29, bộ và phiên bản cũ giữ nguyên", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(28));
    db.raw.prepare("INSERT INTO logging_rule_set (owner_user_id, created_at, name, active) VALUES (7, 't', 'Bộ rule 1', 1)").run();
    db.raw.prepare("INSERT INTO logging_rule_set_version (rule_set_id, version, content, saved_at) VALUES (1, 1, '{\"rows\":[]}', 't')").run();
    const before = [db.raw.prepare("SELECT * FROM logging_rule_set").all(), db.raw.prepare("SELECT * FROM logging_rule_set_version").all()];
    const tablesBefore = (db.raw.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]).map((t) => t.name);
    expect(runMigrations(db, upTo(29))).toEqual([29]);
    expect(db.schemaVersion()).toBe(29);
    const tablesAfter = (db.raw.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]).map((t) => t.name);
    expect(tablesAfter.filter((t) => !tablesBefore.includes(t))).toEqual(["logging_rule_set_share"]);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM logging_rule_set_share").get()).toEqual({ n: 0 });
    expect([db.raw.prepare("SELECT * FROM logging_rule_set").all(), db.raw.prepare("SELECT * FROM logging_rule_set_version").all()]).toEqual(before);
    db.close();
  });

  it("khoá ngoại ghép tới phiên bản (bảng WITHOUT ROWID) chạy; một bản share mỗi bộ; CHECK phiên bản dương, NOT NULL", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(29));
    db.raw.prepare("INSERT INTO logging_rule_set (owner_user_id, created_at, name, active) VALUES (7, 't', 'Bộ rule 1', 1)").run();
    db.raw.prepare("INSERT INTO logging_rule_set_version (rule_set_id, version, content, saved_at) VALUES (1, 1, '{\"rows\":[]}', 't')").run();
    const ins = db.raw.prepare("INSERT INTO logging_rule_set_share (rule_set_id, version, name, shared_at) VALUES (?, ?, ?, ?)");
    ins.run(1, 1, "Bộ rule 1", "t");
    expect(() => ins.run(1, 1, "Bộ rule 1", "t")).toThrow();
    db.raw.prepare("DELETE FROM logging_rule_set_share").run();
    for (const bad of [[1, 2, "x", "t"], [2, 1, "x", "t"], [1, 0, "x", "t"], [1, 1, null, "t"], [1, 1, "x", null]]) expect(() => ins.run(...(bad as [number, number, string, string]))).toThrow();
    db.close();
  });
});

describe("103 AC-3 migration 0030 per-viewer-read-state", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);
  const U1 = "2026-12-01T05:00:00.000Z";
  const L1 = "2026-12-01T04:00:00.000Z";
  const L2 = "2026-12-01T06:00:00.000Z";

  function seed29() {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(29));
    const acc = db.raw.prepare(
      "INSERT INTO user_account (username, username_key, role, password_hash, created_at, password_changed_at) VALUES (?, ?, ?, 'h', 't', 't')",
    );
    acc.run("A1", "a1", "admin");
    acc.run("A2", "a2", "admin");
    acc.run("M", "m", "member");
    db.raw.prepare("INSERT INTO tracked_project (id, owner, owner_type, number, status_field, closed_statuses, seq, source) VALUES ('org:fake/1', 'fake', 'org', 1, 'Status', '[]', 1, 'config')").run();
    const issue = db.raw.prepare(
      "INSERT INTO issue (id, project_id, gh_updated_at, closed, contents_loaded, unread_since, last_translated_at) VALUES (?, 'org:fake/1', 't', 0, 1, ?, ?)",
    );
    issue.run("I1", U1, L1);
    issue.run("I2", null, L2);
    issue.run("I3", null, null);
    return db;
  }

  it("tên file 0030-per-viewer-read-state; nâng cấp từ 29 lên 30, issue giữ nguyên", () => {
    expect(all.find((m) => m.number === 30)?.name).toBe("0030-per-viewer-read-state");
    const db = seed29();
    const before = db.raw.prepare("SELECT * FROM issue ORDER BY id").all();
    expect(runMigrations(db, upTo(30))).toEqual([30]);
    expect(db.schemaVersion()).toBe(30);
    expect(db.raw.prepare("SELECT * FROM issue ORDER BY id").all()).toEqual(before);
    db.close();
  });

  it("mốc = MAX(last_translated_at) cho mọi tài khoản; dấu chưa đọc chép từ state chung cho mọi admin, không cho member", () => {
    const db = seed29();
    runMigrations(db, upTo(30));
    expect(db.raw.prepare("SELECT viewer_id, started_at FROM viewer_read_start ORDER BY viewer_id").all()).toEqual([
      { viewer_id: "user:1", started_at: L2 },
      { viewer_id: "user:2", started_at: L2 },
      { viewer_id: "user:3", started_at: L2 },
    ]);
    expect(db.raw.prepare("SELECT viewer_id, issue_id, read_up_to, unread_since FROM issue_read_mark ORDER BY viewer_id, issue_id").all()).toEqual([
      { viewer_id: "user:1", issue_id: "I1", read_up_to: null, unread_since: U1 },
      { viewer_id: "user:2", issue_id: "I1", read_up_to: null, unread_since: U1 },
    ]);
    db.close();
  });

  it("DB không tài khoản, không bản dịch → hai bảng rỗng; có tài khoản nhưng chưa có bản dịch → không hàng mốc", () => {
    const empty = openDatabase(":memory:");
    runMigrations(empty, upTo(30));
    for (const t of ["viewer_read_start", "issue_read_mark"]) expect(empty.raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get()).toEqual({ n: 0 });
    empty.close();
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(29));
    db.raw.prepare("INSERT INTO user_account (username, username_key, role, password_hash, created_at, password_changed_at) VALUES ('A', 'a', 'admin', 'h', 't', 't')").run();
    runMigrations(db, upTo(30));
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM viewer_read_start").get()).toEqual({ n: 0 });
    db.close();
  });

  it("khoá chính (viewer_id, issue_id); dấu cần issue có thật", () => {
    const db = seed29();
    runMigrations(db, upTo(30));
    const ins = db.raw.prepare("INSERT INTO issue_read_mark (viewer_id, issue_id, read_up_to, unread_since) VALUES (?, ?, NULL, NULL)");
    ins.run("user:3", "I2");
    expect(() => ins.run("user:3", "I2")).toThrow();
    expect(() => ins.run("user:3", "KHONG_CO")).toThrow();
    expect(() => db.raw.prepare("INSERT INTO viewer_read_start (viewer_id, started_at) VALUES ('user:1', NULL)").run()).toThrow();
    db.close();
  });
});

describe("104 AC-6 migration 0031 account-github-login", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  function seed30() {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(30));
    const acc = db.raw.prepare(
      "INSERT INTO user_account (username, username_key, role, password_hash, created_at, password_changed_at) VALUES (?, ?, ?, 'h', 't', 't')",
    );
    acc.run("A", "a", "admin");
    acc.run("M", "m", "member");
    return db;
  }

  it("tên file 0031-account-github-login; cột github_login NULL cho tài khoản có sẵn; bảng github_login_check rỗng", () => {
    expect(all.find((m) => m.number === 31)?.name).toBe("0031-account-github-login");
    const db = seed30();
    expect(runMigrations(db, upTo(31))).toEqual([31]);
    expect(db.schemaVersion()).toBe(31);
    expect(db.raw.prepare("SELECT id, github_login FROM user_account ORDER BY id").all()).toEqual([
      { id: 1, github_login: null },
      { id: 2, github_login: null },
    ]);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM github_login_check").get()).toEqual({ n: 0 });
    db.close();
  });

  it("một hàng mỗi tài khoản; result chỉ matched/not_found/unchecked; cần tài khoản có thật", () => {
    const db = seed30();
    runMigrations(db, upTo(31));
    const ins = db.raw.prepare("INSERT INTO github_login_check (user_id, login_key, result, github_login, reason, checked_at) VALUES (?, ?, ?, NULL, NULL, 't')");
    ins.run(1, "a", "matched");
    expect(() => ins.run(1, "a", "not_found")).toThrow();
    expect(() => ins.run(2, "m", "khac")).toThrow();
    expect(() => ins.run(99, "x", "matched")).toThrow();
    expect(() => db.raw.prepare("INSERT INTO github_login_check (user_id, login_key, result, checked_at) VALUES (2, 'm', 'matched', NULL)").run()).toThrow();
    db.close();
  });
});

describe("105 AC-6 migration 0032 relevant-to-me", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  function seed31() {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(31));
    db.raw.prepare("INSERT INTO tracked_project (id, owner, owner_type, number, status_field, closed_statuses, seq, source) VALUES ('org:fake/1', 'fake', 'org', 1, 'Status', '[]', 1, 'config')").run();
    const issue = db.raw.prepare("INSERT INTO issue (id, project_id, gh_updated_at, closed, contents_loaded) VALUES (?, 'org:fake/1', 't', 0, ?)");
    issue.run("I1", 0);
    issue.run("I2", 1);
    db.raw.prepare("INSERT INTO content (id, issue_id, kind, gh_id, author, text, hash, gh_created_at, gh_updated_at) VALUES ('body:I2', 'I2', 'body', NULL, NULL, '@x', 'h', NULL, 't')").run();
    db.raw.prepare("INSERT INTO issue_read_mark (viewer_id, issue_id, read_up_to, unread_since) VALUES ('user:1', 'I2', 't', NULL)").run();
    return db;
  }

  it("tên file 0032-relevant-to-me; bảng issue_assignee_set rỗng; cột assigned_at và mentions NULL ở hàng cũ", () => {
    expect(all.find((m) => m.number === 32)?.name).toBe("0032-relevant-to-me");
    const db = seed31();
    expect(runMigrations(db, upTo(32))).toEqual([32]);
    expect(db.schemaVersion()).toBe(32);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM issue_assignee_set").get()).toEqual({ n: 0 });
    expect(db.raw.prepare("SELECT viewer_id, issue_id, assigned_at FROM issue_read_mark").all()).toEqual([{ viewer_id: "user:1", issue_id: "I2", assigned_at: null }]);
    expect(db.raw.prepare("SELECT id, mentions FROM content").all()).toEqual([{ id: "body:I2", mentions: null }]);
    db.close();
  });

  it("một hàng mỗi issue; cần issue có thật; logins, total, observed_at bắt buộc", () => {
    const db = seed31();
    runMigrations(db, upTo(32));
    const ins = db.raw.prepare("INSERT INTO issue_assignee_set (issue_id, logins, total, observed_at) VALUES (?, ?, ?, ?)");
    ins.run("I1", "[]", 0, "t");
    expect(() => ins.run("I1", "[]", 0, "t")).toThrow();
    expect(() => ins.run("KHONG_CO", "[]", 0, "t")).toThrow();
    expect(() => ins.run("I2", null, 0, "t")).toThrow();
    expect(() => ins.run("I2", "[]", null, "t")).toThrow();
    expect(() => ins.run("I2", "[]", 0, null)).toThrow();
    db.close();
  });
});

describe("106 AC-2 migration 0033 issue-interest", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  function seed32() {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(32));
    db.raw.prepare("INSERT INTO tracked_project (id, owner, owner_type, number, status_field, closed_statuses, seq, source) VALUES ('org:fake/1', 'fake', 'org', 1, 'Status', '[]', 1, 'config')").run();
    db.raw.prepare("INSERT INTO issue (id, project_id, gh_updated_at, closed, contents_loaded) VALUES ('I1', 'org:fake/1', 't', 0, 1)").run();
    db.raw.prepare("INSERT INTO issue_read_mark (viewer_id, issue_id, read_up_to, unread_since) VALUES ('user:1', 'I1', 't', NULL)").run();
    return db;
  }

  it("tên file 0033-issue-interest; bảng issue_interest rỗng; hàng cũ không đổi", () => {
    expect(all.find((m) => m.number === 33)?.name).toBe("0033-issue-interest");
    const db = seed32();
    expect(runMigrations(db, upTo(33))).toEqual([33]);
    expect(db.schemaVersion()).toBe(33);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM issue_interest").get()).toEqual({ n: 0 });
    expect(db.raw.prepare("SELECT viewer_id, issue_id, read_up_to, unread_since, assigned_at FROM issue_read_mark").all()).toEqual([
      { viewer_id: "user:1", issue_id: "I1", read_up_to: "t", unread_since: null, assigned_at: null },
    ]);
    expect(db.raw.prepare("SELECT id FROM issue").all()).toEqual([{ id: "I1" }]);
    db.close();
  });

  it("một hàng mỗi (người xem, issue); state chỉ on/off; cần issue có thật; at bắt buộc; reset (clearAllTables) làm rỗng", () => {
    const db = seed32();
    runMigrations(db, upTo(33));
    const ins = db.raw.prepare("INSERT INTO issue_interest (viewer_id, issue_id, state, at) VALUES (?, ?, ?, ?)");
    ins.run("user:1", "I1", "on", "t");
    ins.run("user:2", "I1", "off", "t");
    expect(() => ins.run("user:1", "I1", "off", "t")).toThrow();
    expect(() => ins.run("user:3", "I1", "khac", "t")).toThrow();
    expect(() => ins.run("user:3", "KHONG_CO", "on", "t")).toThrow();
    expect(() => ins.run("user:3", "I1", "on", null)).toThrow();
    clearAllTables(db);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM issue_interest").get()).toEqual({ n: 0 });
    db.close();
  });
});

describe("111 AC-1 migration 0034 issue-inbox-pin", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  function seed33() {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(33));
    db.raw.prepare("INSERT INTO tracked_project (id, owner, owner_type, number, status_field, closed_statuses, seq, source) VALUES ('org:fake/1', 'fake', 'org', 1, 'Status', '[]', 1, 'config')").run();
    db.raw.prepare("INSERT INTO issue (id, project_id, gh_updated_at, closed, contents_loaded) VALUES ('I1', 'org:fake/1', 't', 0, 1)").run();
    db.raw.prepare("INSERT INTO issue_interest (viewer_id, issue_id, state, at) VALUES ('user:1', 'I1', 'on', 't')").run();
    return db;
  }

  it("tên file 0034-issue-inbox-pin; bảng issue_inbox_pin rỗng, STRICT; hàng cũ không đổi", () => {
    expect(all.find((m) => m.number === 34)?.name).toBe("0034-issue-inbox-pin");
    const db = seed33();
    expect(runMigrations(db, upTo(34))).toEqual([34]);
    expect(db.schemaVersion()).toBe(34);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM issue_inbox_pin").get()).toEqual({ n: 0 });
    const sql = (db.raw.prepare("SELECT sql FROM sqlite_master WHERE name = 'issue_inbox_pin'").get() as { sql: string }).sql;
    expect(sql).toMatch(/\)\s*STRICT$/);
    expect(db.raw.prepare("PRAGMA table_info(issue_inbox_pin)").all().map((c) => (c as { name: string }).name)).toEqual(["viewer_id", "issue_id", "pinned_at"]);
    expect(db.raw.prepare("PRAGMA foreign_key_list(issue_inbox_pin)").all()).toEqual([
      expect.objectContaining({ table: "issue", from: "issue_id", to: "id" }),
    ]);
    expect(db.raw.prepare("SELECT viewer_id, issue_id, state, at FROM issue_interest").all()).toEqual([
      { viewer_id: "user:1", issue_id: "I1", state: "on", at: "t" },
    ]);
    db.close();
  });

  it("khoá chính (người xem, issue); cần issue có thật; pinned_at bắt buộc; reset (clearAllTables) làm rỗng", () => {
    const db = seed33();
    runMigrations(db, upTo(34));
    const ins = db.raw.prepare("INSERT INTO issue_inbox_pin (viewer_id, issue_id, pinned_at) VALUES (?, ?, ?)");
    ins.run("user:1", "I1", "t");
    ins.run("user:2", "I1", "t");
    expect(() => ins.run("user:1", "I1", "t2")).toThrow();
    expect(() => ins.run("user:3", "KHONG_CO", "t")).toThrow();
    expect(() => ins.run("user:3", "I1", null)).toThrow();
    clearAllTables(db);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM issue_inbox_pin").get()).toEqual({ n: 0 });
    db.close();
  });
});

describe("116 AC-16 migration 0035 job-requester", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  function seed34() {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(34));
    db.raw
      .prepare(
        "INSERT INTO job (project_id, issue_id, status, priority, attempts, next_attempt_at, last_error, created_at, updated_at, started_at) VALUES ('org:fake/1', 'I1', 'failed', 1, 3, NULL, 'timeout', 't', 't', NULL)",
      )
      .run();
    return db;
  }

  it("tên file 0035-job-requester; thêm ba cột trên job; hàng cũ đọc ra NULL", () => {
    expect(all.find((m) => m.number === 35)?.name).toBe("0035-job-requester");
    const db = seed34();
    expect(runMigrations(db, upTo(35))).toEqual([35]);
    expect(db.schemaVersion()).toBe(35);
    const cols = db.raw.prepare("PRAGMA table_info(job)").all().map((c) => (c as { name: string }).name);
    expect(cols.slice(-3)).toEqual(["requester_user_id", "requester_key_rule", "last_key_source"]);
    expect(db.raw.prepare("SELECT issue_id, status, last_error, requester_user_id, requester_key_rule, last_key_source FROM job").all()).toEqual([
      { issue_id: "I1", status: "failed", last_error: "timeout", requester_user_id: null, requester_key_rule: null, last_key_source: null },
    ]);
    db.close();
  });

  it("CHECK: người yêu cầu đủ cặp, luật key và nguồn key trong tập cho phép", () => {
    const db = seed34();
    runMigrations(db, upTo(35));
    const set = (user: number | null, rule: string | null, source: string | null) =>
      db.raw.prepare("UPDATE job SET requester_user_id = ?, requester_key_rule = ?, last_key_source = ? WHERE issue_id = 'I1'").run(user, rule, source);
    expect(() => set(7, "requester", "user")).not.toThrow();
    expect(() => set(1, "app", "app")).not.toThrow();
    expect(() => set(null, null, "cli")).not.toThrow();
    expect(() => set(null, null, null)).not.toThrow();
    expect(() => set(7, null, null)).toThrow();
    expect(() => set(null, "app", null)).toThrow();
    expect(() => set(7, "khac", null)).toThrow();
    expect(() => set(0, "app", null)).toThrow();
    expect(() => set(null, null, "khac")).toThrow();
    db.close();
  });
});

describe("118 AC-10 migration 0036 tracked-project-added-by", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  function seed35() {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(35));
    db.raw
      .prepare("INSERT INTO tracked_project (id, owner, owner_type, number, seq, source) VALUES ('org:fake/1', 'fake', 'org', 1, 1, 'app')")
      .run();
    return db;
  }

  it("tên file 0036-tracked-project-added-by; thêm hai cột; hàng có sẵn đọc ra NULL", () => {
    expect(all.find((m) => m.number === 36)?.name).toBe("0036-tracked-project-added-by");
    const db = seed35();
    expect(runMigrations(db, upTo(36))).toEqual([36]);
    expect(db.schemaVersion()).toBe(36);
    const cols = db.raw.prepare("PRAGMA table_info(tracked_project)").all().map((c) => (c as { name: string }).name);
    expect(cols.slice(-2)).toEqual(["added_by_user_id", "added_at"]);
    expect(db.raw.prepare("SELECT id, source, added_by_user_id, added_at FROM tracked_project").all()).toEqual([
      { id: "org:fake/1", source: "app", added_by_user_id: null, added_at: null },
    ]);
    db.close();
  });

  it("CHECK: hai cột cùng NULL hoặc cùng có giá trị; userId dương", () => {
    const db = seed35();
    runMigrations(db, upTo(36));
    const set = (user: number | null, at: string | null) =>
      db.raw.prepare("UPDATE tracked_project SET added_by_user_id = ?, added_at = ? WHERE id = 'org:fake/1'").run(user, at);
    expect(() => set(7, "2026-12-16T05:00:00.000Z")).not.toThrow();
    expect(() => set(null, null)).not.toThrow();
    expect(() => set(7, null)).toThrow();
    expect(() => set(null, "2026-12-16T05:00:00.000Z")).toThrow();
    expect(() => set(0, "2026-12-16T05:00:00.000Z")).toThrow();
    db.close();
  });
});

describe("120a AC-10 migration 0037 project-activity-seen", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  function seed36() {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(36));
    db.raw
      .prepare("INSERT INTO tracked_project (id, owner, owner_type, number, seq, source, added_by_user_id, added_at) VALUES ('org:fake/2', 'fake', 'org', 2, 2, 'app', 7, 't')")
      .run();
    return db;
  }

  it("tên file 0037-project-activity-seen; bảng rỗng, STRICT, không FK; hàng cũ không đổi", () => {
    expect(all.find((m) => m.number === 37)?.name).toBe("0037-project-activity-seen");
    const db = seed36();
    expect(runMigrations(db, upTo(37))).toEqual([37]);
    expect(db.schemaVersion()).toBe(37);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM project_activity_seen").get()).toEqual({ n: 0 });
    const sql = (db.raw.prepare("SELECT sql FROM sqlite_master WHERE name = 'project_activity_seen'").get() as { sql: string }).sql;
    expect(sql).toMatch(/\)\s*STRICT$/);
    expect(db.raw.prepare("PRAGMA table_info(project_activity_seen)").all().map((c) => (c as { name: string }).name)).toEqual(["viewer_id", "seen_up_to"]);
    expect(db.raw.prepare("PRAGMA foreign_key_list(project_activity_seen)").all()).toEqual([]);
    expect(db.raw.prepare("SELECT id, added_by_user_id FROM tracked_project").all()).toEqual([{ id: "org:fake/2", added_by_user_id: 7 }]);
    db.close();
  });

  it("khoá chính người xem; seen_up_to bắt buộc; reset (clearAllTables) làm rỗng", () => {
    const db = seed36();
    runMigrations(db, upTo(37));
    const ins = db.raw.prepare("INSERT INTO project_activity_seen (viewer_id, seen_up_to) VALUES (?, ?)");
    ins.run("user:1", "t");
    expect(() => ins.run("user:1", "t2")).toThrow();
    expect(() => ins.run("user:2", null)).toThrow();
    expect(() => ins.run(null, "t")).toThrow();
    clearAllTables(db);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM project_activity_seen").get()).toEqual({ n: 0 });
    db.close();
  });
});

describe("119 AC-8 migration 0038 project-restricted-self-grant", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  function seed37() {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(37));
    const ins = db.raw.prepare(
      "INSERT INTO tracked_project (id, owner, owner_type, number, seq, source, added_by_user_id, added_at, removed_at) VALUES (?, 'fake', 'org', ?, ?, ?, ?, ?, ?)",
    );
    ins.run("org:fake/1", 1, 1, "config", null, null, null);
    ins.run("org:fake/2", 2, 2, "app", 7, "2026-12-16T05:00:00.000Z", null);
    ins.run("org:fake/3", 3, 3, "app", 8, "2026-12-16T05:00:00.000Z", "2026-12-16T06:00:00.000Z");
    return db;
  }

  it("tên file 0038-project-restricted-self-grant; cột restricted cuối bảng; mọi hàng có sẵn (config, app có người thêm, đã bỏ) = 0", () => {
    expect(all.find((m) => m.number === 38)?.name).toBe("0038-project-restricted-self-grant");
    const db = seed37();
    expect(runMigrations(db, upTo(38))).toEqual([38]);
    expect(db.schemaVersion()).toBe(38);
    const cols = db.raw.prepare("PRAGMA table_info(tracked_project)").all().map((c) => (c as { name: string }).name);
    expect(cols.at(-1)).toBe("restricted");
    expect(db.raw.prepare("SELECT id, restricted FROM tracked_project ORDER BY seq").all()).toEqual([
      { id: "org:fake/1", restricted: 0 },
      { id: "org:fake/2", restricted: 0 },
      { id: "org:fake/3", restricted: 0 },
    ]);
    db.close();
  });

  it("restricted ngoài {0,1} hoặc NULL → lỗi ràng buộc", () => {
    const db = seed37();
    runMigrations(db, upTo(38));
    const set = (v: number | null) => db.raw.prepare("UPDATE tracked_project SET restricted = ? WHERE id = 'org:fake/1'").run(v);
    expect(() => set(1)).not.toThrow();
    expect(() => set(0)).not.toThrow();
    expect(() => set(2)).toThrow();
    expect(() => set(null)).toThrow();
    db.close();
  });

  it("bảng project_self_grant STRICT, FK sang tracked_project, user_id > 0, có chỉ mục (project_id, granted_at); reset làm rỗng", () => {
    const db = seed37();
    runMigrations(db, upTo(38));
    const sql = (db.raw.prepare("SELECT sql FROM sqlite_master WHERE name = 'project_self_grant'").get() as { sql: string }).sql;
    expect(sql).toMatch(/\)\s*STRICT$/);
    expect(db.raw.prepare("PRAGMA table_info(project_self_grant)").all().map((c) => (c as { name: string }).name)).toEqual(["id", "project_id", "user_id", "granted_at"]);
    expect(db.raw.prepare("PRAGMA foreign_key_list(project_self_grant)").all().map((f) => (f as { table: string; from: string }).table + "." + (f as { from: string }).from)).toEqual([
      "tracked_project.project_id",
    ]);
    const indexCols = (db.raw.prepare("PRAGMA index_list(project_self_grant)").all() as Array<{ name: string }>).map((i) =>
      (db.raw.prepare(`PRAGMA index_info(${i.name})`).all() as Array<{ name: string }>).map((c) => c.name),
    );
    expect(indexCols).toContainEqual(["project_id", "granted_at"]);
    const ins = db.raw.prepare("INSERT INTO project_self_grant (project_id, user_id, granted_at) VALUES (?, ?, ?)");
    ins.run("org:fake/2", 7, "2026-12-16T06:00:00.000Z");
    ins.run("org:fake/2", 7, "2026-12-16T07:00:00.000Z");
    expect(() => ins.run("org:fake/2", 0, "t")).toThrow();
    expect(() => ins.run("org:fake/9", 7, "t")).toThrow();
    expect(() => ins.run("org:fake/2", 7, null)).toThrow();
    clearAllTables(db);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM project_self_grant").get()).toEqual({ n: 0 });
    db.close();
  });
});

describe("054a AC-13 migration 0039 sub-issue-relations", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  function seed38() {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(38));
    db.raw.prepare("INSERT INTO tracked_project (id, owner, owner_type, number, seq, source) VALUES ('org:fake/1', 'fake', 'org', 1, 1, 'config')").run();
    const issue = db.raw.prepare("INSERT INTO issue (id, project_id, gh_updated_at, closed, contents_loaded) VALUES (?, 'org:fake/1', 't', 0, 0)");
    issue.run("I1");
    issue.run("I2");
    db.raw.prepare("INSERT INTO project_issue (project_id, issue_id, closed, on_board) VALUES ('org:fake/1', 'I1', 0, 1)").run();
    return db;
  }

  it("tên file 0039-sub-issue-relations; project_issue.status cuối bảng, hàng có sẵn NULL (không backfill); hai bảng mới rỗng, STRICT", () => {
    expect(all.find((m) => m.number === 39)?.name).toBe("0039-sub-issue-relations");
    const db = seed38();
    expect(runMigrations(db, upTo(39))).toEqual([39]);
    expect(db.schemaVersion()).toBe(39);
    const cols = db.raw.prepare("PRAGMA table_info(project_issue)").all().map((c) => (c as { name: string }).name);
    expect(cols.at(-1)).toBe("status");
    expect(db.raw.prepare("SELECT issue_id, status FROM project_issue").all()).toEqual([{ issue_id: "I1", status: null }]);
    for (const table of ["issue_relation", "issue_sub_issue"]) {
      const sql = (db.raw.prepare("SELECT sql FROM sqlite_master WHERE name = ?").get(table) as { sql: string }).sql;
      expect(sql).toMatch(/\)\s*STRICT$/);
      expect(db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()).toEqual({ n: 0 });
    }
    db.close();
  });

  it("issue_relation: FK sang issue, cột cha cùng NULL hoặc cùng có, state OPEN/CLOSED, total ≥ 0; reset làm rỗng", () => {
    const db = seed38();
    runMigrations(db, upTo(39));
    const ins = db.raw.prepare(
      "INSERT INTO issue_relation (issue_id, parent_node_id, parent_repo, parent_number, parent_url, parent_title, parent_state, sub_issue_total) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    expect(() => ins.run("I1", null, null, null, null, null, null, 0)).not.toThrow();
    expect(() => ins.run("I2", "P", "o/r", 1, "u", "t", "OPEN", 3)).not.toThrow();
    db.raw.prepare("DELETE FROM issue_relation").run();
    expect(() => ins.run("I1", "P", null, 1, "u", "t", "OPEN", 0)).toThrow();
    expect(() => ins.run("I1", "P", "o/r", 1, "u", "t", "MERGED", 0)).toThrow();
    expect(() => ins.run("I1", null, null, null, null, null, null, -1)).toThrow();
    expect(() => ins.run("I9", null, null, null, null, null, null, 0)).toThrow();
    ins.run("I1", null, null, null, null, null, null, 0);
    clearAllTables(db);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM issue_relation").get()).toEqual({ n: 0 });
    db.close();
  });

  it("issue_sub_issue: khoá (parent_id, position), con NULL = không đọc được (mọi cột NULL), FK cha sang issue", () => {
    const db = seed38();
    runMigrations(db, upTo(39));
    const ins = db.raw.prepare("INSERT INTO issue_sub_issue (parent_id, position, child_node_id, repo, number, url, title, state) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    expect(() => ins.run("I1", 0, "C", "o/r", 2, "u", "t", "CLOSED")).not.toThrow();
    expect(() => ins.run("I1", 1, null, null, null, null, null, null)).not.toThrow();
    expect(() => ins.run("I1", 1, "C2", "o/r", 3, "u", "t", "OPEN")).toThrow();
    expect(() => ins.run("I1", 2, null, "o/r", null, null, null, null)).toThrow();
    expect(() => ins.run("I1", -1, null, null, null, null, null, null)).toThrow();
    expect(() => ins.run("I9", 0, null, null, null, null, null, null)).toThrow();
    db.close();
  });
});

describe("125 AC-10 migration 0040 whats-new-seen", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("tên file 0040-whats-new-seen; bảng whats_new_seen STRICT, chỉ cột user_id, batch_id (không cột thời gian), rỗng", () => {
    expect(all.find((m) => m.number === 40)?.name).toBe("0040-whats-new-seen");
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(39));
    expect(runMigrations(db, upTo(40))).toEqual([40]);
    const sql = (db.raw.prepare("SELECT sql FROM sqlite_master WHERE name = 'whats_new_seen'").get() as { sql: string }).sql;
    expect(sql).toMatch(/\)\s*STRICT, WITHOUT ROWID$/);
    expect(db.raw.prepare("PRAGMA table_info(whats_new_seen)").all().map((c) => (c as { name: string }).name)).toEqual(["user_id", "batch_id"]);
    expect(db.raw.prepare("PRAGMA foreign_key_list(whats_new_seen)").all()).toEqual([]);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM whats_new_seen").get()).toEqual({ n: 0 });
    db.close();
  });

  it("khoá (user_id, batch_id), user_id > 0, không NULL; reset làm rỗng", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(40));
    const ins = db.raw.prepare("INSERT INTO whats_new_seen (user_id, batch_id) VALUES (?, ?)");
    ins.run(7, "2026-12-20-a");
    ins.run(8, "2026-12-20-a");
    expect(() => ins.run(7, "2026-12-20-a")).toThrow();
    expect(() => ins.run(0, "2026-12-20-b")).toThrow();
    expect(() => ins.run(7, null)).toThrow();
    expect(() => ins.run(null, "2026-12-20-b")).toThrow();
    clearAllTables(db);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM whats_new_seen").get()).toEqual({ n: 0 });
    db.close();
  });
});

describe("134 AC-8 migration 0041 claimable-status", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("tên file 0041-claimable-status; bảng claimable_status STRICT, rỗng, FK project_id → tracked_project; dữ liệu cũ giữ nguyên", () => {
    expect(all.find((m) => m.number === 41)?.name).toBe("0041-claimable-status");
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(40));
    db.raw.prepare("INSERT INTO tracked_project (id, owner, owner_type, number) VALUES ('org:fake/1', 'fake', 'org', 1)").run();
    db.raw.prepare("INSERT INTO viewing_project (viewer_id, project_id, selected_at) VALUES ('user:1', 'org:fake/1', '2026-12-01T00:00:00Z')").run();
    expect(runMigrations(db, upTo(41))).toEqual([41]);
    const sql = (db.raw.prepare("SELECT sql FROM sqlite_master WHERE name = 'claimable_status'").get() as { sql: string }).sql;
    expect(sql).toMatch(/\)\s*STRICT$/);
    expect(db.raw.prepare("PRAGMA table_info(claimable_status)").all().map((c) => (c as { name: string }).name)).toEqual(["viewer_id", "project_id", "statuses", "updated_at"]);
    expect(db.raw.prepare("PRAGMA foreign_key_list(claimable_status)").all().map((f) => (f as { table: string; from: string }).table + "." + (f as { from: string }).from)).toEqual(["tracked_project.project_id"]);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM claimable_status").get()).toEqual({ n: 0 });
    expect(db.raw.prepare("SELECT viewer_id, project_id FROM viewing_project").all()).toEqual([{ viewer_id: "user:1", project_id: "org:fake/1" }]);
    db.close();
  });

  it("khoá (viewer_id, project_id); project phải tồn tại; reset làm rỗng", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(41));
    db.raw.prepare("INSERT INTO tracked_project (id, owner, owner_type, number) VALUES ('org:fake/1', 'fake', 'org', 1)").run();
    const ins = db.raw.prepare("INSERT INTO claimable_status (viewer_id, project_id, statuses, updated_at) VALUES (?, ?, ?, ?)");
    ins.run("user:1", "org:fake/1", '["Todo"]', "2026-12-01T00:00:00Z");
    ins.run("user:2", "org:fake/1", '["Todo"]', "2026-12-01T00:00:00Z");
    expect(() => ins.run("user:1", "org:fake/1", '["Doing"]', "2026-12-01T00:00:00Z")).toThrow();
    expect(() => ins.run("user:1", "org:fake/9", '["Doing"]', "2026-12-01T00:00:00Z")).toThrow();
    expect(() => ins.run("user:3", "org:fake/1", null, "2026-12-01T00:00:00Z")).toThrow();
    clearAllTables(db);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM claimable_status").get()).toEqual({ n: 0 });
    db.close();
  });
});

describe("135 AC-7 migration 0042 issue-label-and-backlog-filter", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);
  const columns = (db: ReturnType<typeof openDatabase>, table: string) => db.raw.prepare(`PRAGMA table_info(${table})`).all().map((c) => (c as { name: string }).name);
  const fks = (db: ReturnType<typeof openDatabase>, table: string) =>
    db.raw.prepare(`PRAGMA foreign_key_list(${table})`).all().map((f) => (f as { table: string }).table + "." + (f as { from: string }).from);

  it("tên file 0042-issue-label-and-backlog-filter; hai bảng STRICT, rỗng, FK đúng; dữ liệu cũ giữ nguyên", () => {
    expect(all.find((m) => m.number === 42)?.name).toBe("0042-issue-label-and-backlog-filter");
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(41));
    db.raw.prepare("INSERT INTO tracked_project (id, owner, owner_type, number) VALUES ('org:fake/1', 'fake', 'org', 1)").run();
    db.raw.prepare("INSERT INTO claimable_status (viewer_id, project_id, statuses, updated_at) VALUES ('user:1', 'org:fake/1', '[\"Todo\"]', '2026-12-01T00:00:00Z')").run();
    expect(runMigrations(db, upTo(42))).toEqual([42]);
    for (const table of ["issue_label_set", "backlog_filter"]) {
      const sql = (db.raw.prepare("SELECT sql FROM sqlite_master WHERE name = ?").get(table) as { sql: string }).sql;
      expect(sql).toMatch(/\)\s*STRICT$/);
      expect(db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()).toEqual({ n: 0 });
    }
    expect(columns(db, "issue_label_set")).toEqual(["issue_id", "labels", "total", "observed_at"]);
    expect(fks(db, "issue_label_set")).toEqual(["issue.issue_id"]);
    expect(columns(db, "backlog_filter")).toEqual(["viewer_id", "project_id", "filter", "updated_at"]);
    expect(fks(db, "backlog_filter")).toEqual(["tracked_project.project_id"]);
    expect(db.raw.prepare("SELECT viewer_id, statuses FROM claimable_status").all()).toEqual([{ viewer_id: "user:1", statuses: '["Todo"]' }]);
    db.close();
  });

  it("khoá issue_id / (viewer_id, project_id); FK bắt buộc; reset làm rỗng", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(42));
    db.raw.prepare("INSERT INTO tracked_project (id, owner, owner_type, number) VALUES ('org:fake/1', 'fake', 'org', 1)").run();
    db.raw.prepare("INSERT INTO issue (id, project_id, gh_updated_at, closed, contents_loaded) VALUES ('I_1', 'org:fake/1', '2026-12-01T00:00:00Z', 0, 0)").run();
    const label = db.raw.prepare("INSERT INTO issue_label_set (issue_id, labels, total, observed_at) VALUES (?, ?, ?, ?)");
    label.run("I_1", '["bug"]', 1, "2026-12-01T00:00:00Z");
    expect(() => label.run("I_1", '["ui"]', 1, "2026-12-01T00:00:00Z")).toThrow();
    expect(() => label.run("I_9", '["ui"]', 1, "2026-12-01T00:00:00Z")).toThrow();
    const filter = db.raw.prepare("INSERT INTO backlog_filter (viewer_id, project_id, filter, updated_at) VALUES (?, ?, ?, ?)");
    filter.run("user:1", "org:fake/1", "{}", "2026-12-01T00:00:00Z");
    filter.run("user:2", "org:fake/1", "{}", "2026-12-01T00:00:00Z");
    expect(() => filter.run("user:1", "org:fake/1", "{}", "2026-12-01T00:00:00Z")).toThrow();
    expect(() => filter.run("user:1", "org:fake/9", "{}", "2026-12-01T00:00:00Z")).toThrow();
    expect(() => filter.run("user:3", "org:fake/1", null, "2026-12-01T00:00:00Z")).toThrow();
    clearAllTables(db);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM issue_label_set").get()).toEqual({ n: 0 });
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM backlog_filter").get()).toEqual({ n: 0 });
    db.close();
  });
});

describe("145 migration 0043 todo-task-board", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);
  const columns = (db: ReturnType<typeof openDatabase>, table: string) => db.raw.prepare(`PRAGMA table_info(${table})`).all().map((c) => (c as { name: string }).name);
  const sqlOf = (db: ReturnType<typeof openDatabase>, table: string) => (db.raw.prepare("SELECT sql FROM sqlite_master WHERE name = ?").get(table) as { sql: string }).sql;

  it("hai bảng STRICT, AUTOINCREMENT, không CASCADE, khoá ngoại chỉ từ việc sang sticky", () => {
    expect(all.find((m) => m.number === 43)?.name).toBe("0043-todo-task-board");
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(42));
    expect(runMigrations(db, upTo(43))).toEqual([43]);
    expect(columns(db, "todo_sticky")).toEqual(["id", "user_id", "name", "color", "client_key", "created_at"]);
    expect(columns(db, "todo_task")).toEqual(["id", "user_id", "sticky_id", "title", "client_key", "created_at", "done_at"]);
    for (const table of ["todo_sticky", "todo_task"]) {
      expect(sqlOf(db, table)).toMatch(/id INTEGER PRIMARY KEY AUTOINCREMENT/);
      expect(sqlOf(db, table)).toMatch(/\)\s*STRICT$/);
      expect(sqlOf(db, table)).not.toMatch(/CASCADE/i);
    }
    expect(db.raw.prepare("PRAGMA foreign_key_list(todo_sticky)").all()).toEqual([]);
    expect(db.raw.prepare("PRAGMA foreign_key_list(todo_task)").all()).toMatchObject([{ table: "todo_sticky", from: "sticky_id", on_delete: "NO ACTION" }]);
    db.close();
  });

  it("(user_id, client_key) duy nhất; tên sticky không ràng buộc ở DB; id không dùng lại; reset làm rỗng", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(43));
    const sticky = db.raw.prepare("INSERT INTO todo_sticky (user_id, name, color, client_key, created_at) VALUES (?, 'S', 1, ?, 't') RETURNING id");
    const first = (sticky.get(1, "a") as { id: number }).id;
    expect(() => sticky.get(1, "a")).toThrow();
    sticky.get(2, "a");
    const last = (sticky.get(1, "b") as { id: number }).id;
    db.raw.prepare("DELETE FROM todo_sticky WHERE id = ?").run(last);
    expect((sticky.get(1, "c") as { id: number }).id).toBeGreaterThan(last);
    const task = db.raw.prepare("INSERT INTO todo_task (user_id, sticky_id, title, client_key, created_at) VALUES (?, ?, 'T', ?, 't')");
    task.run(1, first, "k");
    expect(() => task.run(1, first, "k")).toThrow();
    expect(() => task.run(1, 999, "k2")).toThrow();
    clearAllTables(db);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM todo_task").get()).toEqual({ n: 0 });
    db.close();
  });
});

describe("146 migration 0044 todo-edit-delete", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("AC-16: DB ở 0043 có dữ liệu của hai người giữ mọi hàng, cột cũ; position = id, không hàng nào đã xoá", () => {
    expect(all.find((m) => m.number === 44)?.name).toBe("0044-todo-edit-delete");
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(43));
    const sticky = db.raw.prepare("INSERT INTO todo_sticky (user_id, name, color, client_key, created_at) VALUES (?, ?, 2, ?, 't0')");
    sticky.run(1, "Một", "a");
    sticky.run(2, "Của An", "a");
    sticky.run(1, "Hai", "b");
    const task = db.raw.prepare("INSERT INTO todo_task (user_id, sticky_id, title, client_key, created_at, done_at) VALUES (?, ?, ?, ?, 't1', ?)");
    task.run(1, 1, "A", "k1", null);
    task.run(2, 2, "B", "k1", "t2");
    task.run(1, 1, "C", "k2", "t3");
    const rows = (table: string) => db.raw.prepare(`SELECT * FROM ${table} ORDER BY id`).all() as Array<Record<string, unknown>>;
    const before = { sticky: rows("todo_sticky"), task: rows("todo_task") };

    expect(runMigrations(db, upTo(44))).toEqual([44]);

    const added = (row: Record<string, unknown>) => ({ ...row, position: row.id, deleted_at: null });
    expect(rows("todo_sticky")).toEqual(before.sticky.map(added));
    expect(rows("todo_task")).toEqual(before.task.map(added));
    db.close();
  });
});

describe("147 migration 0045 todo-today", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("AC-17: DB ở 0044 có dữ liệu giữ nguyên bảng cũ; bảng mục Hôm nay rỗng, ref_id là chuỗi, không khoá ngoại, không CHECK trên kind", () => {
    expect(all.find((m) => m.number === 45)?.name).toBe("0045-todo-today");
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(44));
    db.raw.exec("INSERT INTO todo_sticky (user_id, name, color, client_key, created_at, position) VALUES (1, 'Một', 2, 'a', 't0', 1)");
    db.raw.exec("INSERT INTO todo_task (user_id, sticky_id, title, client_key, created_at, position) VALUES (1, 1, 'A', 'k1', 't1', 1)");
    const rows = (table: string) => db.raw.prepare(`SELECT * FROM ${table} ORDER BY id`).all();
    const before = { sticky: rows("todo_sticky"), task: rows("todo_task") };

    expect(runMigrations(db, upTo(45))).toEqual([45]);

    expect({ sticky: rows("todo_sticky"), task: rows("todo_task") }).toEqual(before);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM todo_today_item").get()).toEqual({ n: 0 });
    const columns = db.raw.prepare("PRAGMA table_info(todo_today_item)").all() as Array<{ name: string; type: string; pk: number }>;
    expect(columns.map((c) => c.name)).toEqual(["user_id", "day", "kind", "ref_id", "position", "chosen_at", "removed_at"]);
    expect(columns.find((c) => c.name === "ref_id")?.type).toBe("TEXT");
    expect(columns.filter((c) => c.pk > 0).map((c) => c.name)).toEqual(["user_id", "day", "kind", "ref_id"]);
    const sql = (db.raw.prepare("SELECT sql FROM sqlite_master WHERE name = 'todo_today_item'").get() as { sql: string }).sql;
    expect(sql).toMatch(/STRICT, WITHOUT ROWID$/);
    expect(sql).not.toMatch(/CHECK \(kind/);
    expect(db.raw.prepare("PRAGMA foreign_key_list(todo_today_item)").all()).toEqual([]);
    db.close();
  });
});

describe("157 migration 0046 todo-child-sticky", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("AC-17: DB ở 0045 có sticky, việc, mục Hôm nay: hàng cũ không đổi, mọi sticky cũ là chủ đề; một sticky con chưa xoá mỗi việc", () => {
    expect(all.find((m) => m.number === 46)?.name).toBe("0046-todo-child-sticky");
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(45));
    db.raw.exec("INSERT INTO todo_sticky (user_id, name, color, client_key, created_at, position) VALUES (1, 'Một', 2, 'a', 't0', 1), (2, 'Của An', 3, 'a', 't0', 1)");
    db.raw.exec("INSERT INTO todo_task (user_id, sticky_id, title, client_key, created_at, position) VALUES (1, 1, 'A', 'k1', 't1', 1)");
    db.raw.exec("INSERT INTO todo_today_item (user_id, day, kind, ref_id, position, chosen_at) VALUES (1, '2026-12-01', 'task', '1', 1, 't2')");
    const rows = (table: string) => db.raw.prepare(`SELECT * FROM ${table} ORDER BY 1, 2, 3, 4`).all() as Array<Record<string, unknown>>;
    const before = { sticky: rows("todo_sticky"), task: rows("todo_task"), today: rows("todo_today_item") };

    expect(runMigrations(db, upTo(46))).toEqual([46]);

    expect({ sticky: rows("todo_sticky"), task: rows("todo_task"), today: rows("todo_today_item") }).toEqual({ ...before, sticky: before.sticky.map((row) => ({ ...row, parent_task_id: null })) });
    const child = db.raw.prepare("INSERT INTO todo_sticky (user_id, name, color, client_key, created_at, position, parent_task_id, deleted_at) VALUES (?, '', 0, ?, 't3', 2, ?, ?)");
    child.run(1, "c1", 1, null);
    expect(() => child.run(1, "c2", 1, null)).toThrow();
    child.run(1, "c3", 1, "t4");
    child.run(2, "c4", 1, null);
    child.run(1, "c5", 2, null);
    expect(db.raw.prepare("PRAGMA foreign_key_list(todo_sticky)").all()).toEqual([]);
    db.close();
  });
});

describe("159 migration 0047 todo-free-board", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("AC-11: DB ở 0046 có sticky (cả sticky con, sticky đã xoá): hàng và thứ tự không đổi, chưa có toạ độ, bảng nào cũng là lưới", () => {
    expect(all.find((m) => m.number === 47)?.name).toBe("0047-todo-free-board");
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(46));
    db.raw.exec(
      "INSERT INTO todo_sticky (user_id, name, color, client_key, created_at, position, parent_task_id, deleted_at) VALUES (1, 'Một', 2, 'a', 't0', 2, NULL, NULL), (2, 'Của An', 3, 'a', 't0', 1, NULL, 't9'), (1, '', 0, 'c', 't0', 1, 1, NULL)",
    );
    db.raw.exec("INSERT INTO todo_task (user_id, sticky_id, title, client_key, created_at, position) VALUES (1, 1, 'A', 'k1', 't1', 1)");
    const rows = (table: string) => db.raw.prepare(`SELECT * FROM ${table} ORDER BY id`).all() as Array<Record<string, unknown>>;
    const before = { sticky: rows("todo_sticky"), task: rows("todo_task") };

    expect(runMigrations(db, upTo(47))).toEqual([47]);

    expect({ sticky: rows("todo_sticky"), task: rows("todo_task") }).toEqual({ ...before, sticky: before.sticky.map((row) => ({ ...row, x: null, y: null })) });
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM todo_board").get()).toEqual({ n: 0 });
    const columns = db.raw.prepare("PRAGMA table_info(todo_board)").all() as Array<{ name: string; pk: number }>;
    expect(columns.map((c) => [c.name, c.pk])).toEqual([["user_id", 1], ["layout", 0]]);
    expect(db.raw.prepare("PRAGMA foreign_key_list(todo_board)").all()).toEqual([]);
    db.close();
  });
});

describe("173 migration 0048 catchup-workspace", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("DB ở 0047: thêm bảng rỗng, id không cấp lại, host duy nhất, không khoá ngoại", () => {
    expect(all.find((m) => m.number === 48)?.name).toBe("0048-catchup-workspace");
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(47));
    expect(runMigrations(db, upTo(48))).toEqual([48]);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM catchup_workspace").get()).toEqual({ n: 0 });
    const columns = db.raw.prepare("PRAGMA table_info(catchup_workspace)").all() as Array<{ name: string }>;
    expect(columns.map((c) => c.name)).toEqual(["id", "name", "host", "added_at", "added_by"]);
    const add = db.raw.prepare("INSERT INTO catchup_workspace (name, host, added_at, added_by) VALUES (?, ?, 't0', ?)");
    add.run("A", "a.slack.com", 1);
    expect(() => add.run("B", "a.slack.com", 1)).toThrow();
    expect(() => add.run("B", "b.slack.com", 0)).toThrow();
    db.raw.exec("DELETE FROM catchup_workspace");
    expect(Number(add.run("A", "a.slack.com", 1).lastInsertRowid)).toBe(2);
    expect(db.raw.prepare("PRAGMA foreign_key_list(catchup_workspace)").all()).toEqual([]);
    db.close();
  });
});

describe("174 migration 0049 catchup-connection", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("DB ở 0048: thêm bảng rỗng, mỗi người mỗi workspace một hàng, lý do trong danh sách, không khoá ngoại, giữ workspace đã có", () => {
    expect(all.find((m) => m.number === 49)?.name).toBe("0049-catchup-connection");
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(48));
    db.raw.exec("INSERT INTO catchup_workspace (name, host, added_at, added_by) VALUES ('A', 'a.slack.com', 't0', 1)");
    expect(runMigrations(db, upTo(49))).toEqual([49]);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM catchup_workspace").get()).toEqual({ n: 1 });
    const columns = db.raw.prepare("PRAGMA table_info(catchup_connection)").all() as Array<{ name: string }>;
    expect(columns.map((c) => c.name)).toEqual(["user_id", "workspace_id", "sealed_token", "token_hint", "team_id", "slack_user_id", "enterprise_id", "rejected_reason", "saved_at", "checked_at"]);
    const add = db.raw.prepare("INSERT INTO catchup_connection (user_id, workspace_id, sealed_token, token_hint, team_id, slack_user_id, rejected_reason, saved_at, checked_at) VALUES (?, ?, 'v1:x', '…', 'T', 'U', ?, 't0', 't0')");
    add.run(1, 1, null);
    add.run(1, 2, "slack_rejected");
    add.run(2, 1, null);
    expect(() => add.run(1, 1, null)).toThrow();
    expect(() => add.run(0, 1, null)).toThrow();
    expect(() => add.run(3, 1, "khac")).toThrow();
    expect(db.raw.prepare("PRAGMA foreign_key_list(catchup_connection)").all()).toEqual([]);
    db.close();
  });
});

describe("150a migration 0051 todo-signal", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("AC-16: DB ở 0050 có sticky, việc, mục Hôm nay: bảng cũ không đổi, bảng tín hiệu rỗng, ref_id nhận chuỗi id của issue", () => {
    expect(all.find((m) => m.number === 51)?.name).toBe("0051-todo-signal");
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(50));
    db.raw.exec("INSERT INTO todo_sticky (user_id, name, color, client_key, created_at, position) VALUES (1, 'Một', 2, 'a', 't0', 1)");
    db.raw.exec("INSERT INTO todo_task (user_id, sticky_id, title, client_key, created_at, position) VALUES (1, 1, 'A', 'k1', 't1', 1)");
    db.raw.exec("INSERT INTO todo_today_item (user_id, day, kind, ref_id, position, chosen_at) VALUES (1, '2026-12-01', 'task', '1', 1, 't2')");
    const rows = (table: string) => db.raw.prepare(`SELECT * FROM ${table} ORDER BY 1, 2, 3, 4`).all() as Array<Record<string, unknown>>;
    const before = { sticky: rows("todo_sticky"), task: rows("todo_task"), today: rows("todo_today_item") };

    expect(runMigrations(db, upTo(51))).toEqual([51]);

    expect({ sticky: rows("todo_sticky"), task: rows("todo_task"), today: rows("todo_today_item") }).toEqual(before);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM todo_signal").get()).toEqual({ n: 0 });
    const columns = db.raw.prepare("PRAGMA table_info(todo_signal)").all() as Array<{ name: string; type: string; pk: number }>;
    expect(columns.map((c) => [c.name, c.type, c.pk])).toEqual([["user_id", "INTEGER", 1], ["kind", "TEXT", 2], ["ref_id", "TEXT", 3], ["important_at", "TEXT", 0], ["due", "TEXT", 0]]);
    const sql = (db.raw.prepare("SELECT sql FROM sqlite_master WHERE name = 'todo_signal'").get() as { sql: string }).sql;
    expect(sql).toContain("STRICT, WITHOUT ROWID");
    expect(db.raw.prepare("PRAGMA foreign_key_list(todo_signal)").all()).toEqual([]);
    db.raw.exec("INSERT INTO todo_signal (user_id, kind, ref_id) VALUES (1, 'issue', 'I_kwDOabc')");
    expect(() => db.raw.exec("INSERT INTO todo_signal (user_id, kind, ref_id) VALUES (0, 'task', '1')")).toThrow();
    db.close();
  });
});

describe("195 migration 0052 todo-doing", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("AC-12: DB ở 0051 có tín hiệu: thêm cột doing_at NULL, cờ và hạn giữ nguyên", () => {
    expect(all.find((m) => m.number === 52)?.name).toBe("0052-todo-doing");
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(51));
    db.raw.exec("INSERT INTO todo_signal (user_id, kind, ref_id, important_at, due) VALUES (1, 'task', '1', 't1', '2026-12-04'), (1, 'task', '2', NULL, NULL)");

    expect(runMigrations(db, upTo(52))).toEqual([52]);

    expect(db.raw.prepare("SELECT * FROM todo_signal ORDER BY ref_id").all()).toEqual([
      { user_id: 1, kind: "task", ref_id: "1", important_at: "t1", due: "2026-12-04", doing_at: null },
      { user_id: 1, kind: "task", ref_id: "2", important_at: null, due: null, doing_at: null },
    ]);
    const column = (db.raw.prepare("PRAGMA table_info(todo_signal)").all() as Array<{ name: string; type: string; notnull: number; dflt_value: unknown }>).find((c) => c.name === "doing_at");
    expect(column).toMatchObject({ type: "TEXT", notnull: 0, dflt_value: null });
    db.close();
  });
});

describe("220 migration 0053 usage-counts", () => {
  it("hai bảng STRICT, WITHOUT ROWID, không khoá ngoại; ràng buộc số và người", () => {
    const db = openDatabase(":memory:");
    runMigrations(db, loadMigrations());
    for (const table of ["usage_day", "usage_peak"]) {
      expect((db.raw.prepare("SELECT sql FROM sqlite_master WHERE name = ?").get(table) as { sql: string }).sql).toContain("STRICT, WITHOUT ROWID");
      expect(db.raw.prepare(`PRAGMA foreign_key_list(${table})`).all()).toEqual([]);
    }
    const pk = (db.raw.prepare("PRAGMA table_info(usage_day)").all() as Array<{ name: string; pk: number }>).map((c) => [c.name, c.pk]);
    expect(pk).toEqual([["day", 1], ["user_id", 2], ["tool", 3], ["opens", 0], ["actions", 0]]);
    expect(() => db.raw.exec("INSERT INTO usage_day (day, user_id, tool, opens, actions) VALUES ('2026-12-01', 0, 'todo', 1, 0)")).toThrow();
    expect(() => db.raw.exec("INSERT INTO usage_peak (day, users, at) VALUES ('2026-12-01', 0, 't')")).toThrow();
    db.close();
  });
});

describe("222 migration 0055 speed-machine", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("ba bảng STRICT, WITHOUT ROWID; job đang có được lấy giờ hẹn thử lại, không có thì lần đổi gần nhất, làm lúc bắt đầu chờ", () => {
    expect(all.find((m) => m.number === 55)?.name).toBe("0055-speed-machine");
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(54));
    db.raw.exec(`INSERT INTO job (project_id, issue_id, status, priority, attempts, next_attempt_at, created_at, updated_at)
      VALUES ('p', 'A', 'queued', 0, 0, NULL, 't1', 't2'), ('p', 'B', 'queued', 0, 1, 't4', 't1', 't3')`);
    expect(runMigrations(db, upTo(55))).toEqual([55]);
    expect(db.raw.prepare("SELECT issue_id, created_at, waiting_since FROM job ORDER BY id").all()).toEqual([
      { issue_id: "A", created_at: "t1", waiting_since: "t2" },
      { issue_id: "B", created_at: "t1", waiting_since: "t4" },
    ]);
    for (const table of ["speed_hour", "speed_day", "machine_day"]) expect((db.raw.prepare("SELECT sql FROM sqlite_master WHERE name = ?").get(table) as { sql: string }).sql).toContain("STRICT, WITHOUT ROWID");
    db.close();
  });
});

describe("229 migration 0056 issue-closed-since", () => {
  const all = loadMigrations();
  const upTo = (n: number) => all.filter((m) => m.number <= n);

  it("thêm cột closed_since NULL; hàng có sẵn giữ nguyên, issue đang đóng chưa có mốc", () => {
    expect(all.find((m) => m.number === 56)?.name).toBe("0056-issue-closed-since");
    const db = openDatabase(":memory:");
    runMigrations(db, upTo(55));
    db.raw.exec("INSERT INTO tracked_project (id, owner, owner_type, number, seq) VALUES ('org:fake/1', 'fake', 'org', 1, 1)");
    db.raw.exec("INSERT INTO issue (id, project_id, gh_updated_at, closed, contents_loaded) VALUES ('A', 'org:fake/1', 't', 1, 0), ('B', 'org:fake/1', 't', 0, 1)");
    const before = db.raw.prepare("SELECT * FROM issue ORDER BY id").all() as object[];
    expect(runMigrations(db, upTo(56))).toEqual([56]);
    expect(db.raw.prepare("SELECT * FROM issue ORDER BY id").all()).toEqual(before.map((r) => ({ ...r, closed_since: null })));
    db.close();
  });
});

describe("223 migration 0062 member-message", () => {
  const all = loadMigrations();

  it("hai bảng rỗng; ràng buộc mức, nhóm nhận đi với tool, nội dung khác rỗng, người nhận phải có tin; id không cấp lại", () => {
    expect(all.find((m) => m.number === 62)?.name).toBe("0062-member-message");
    const db = openDatabase(":memory:");
    runMigrations(db, all.filter((m) => m.number <= 61));
    expect(runMigrations(db, all.filter((m) => m.number <= 62))).toEqual([62]);
    const add = (level: string, target: string, tool: string | null, body: string) =>
      db.raw.prepare("INSERT INTO member_message (sent_by, sent_at, level, target, tool, body) VALUES (1, 't', ?, ?, ?, ?)").run(level, target, tool, body);
    add("info", "everyone", null, "x");
    add("important", "tool", "todo", "x");
    expect(() => add("urgent", "everyone", null, "x")).toThrow(/CHECK/);
    expect(() => add("info", "tool", null, "x")).toThrow(/CHECK/);
    expect(() => add("info", "people", "todo", "x")).toThrow(/CHECK/);
    expect(() => add("info", "everyone", null, "")).toThrow(/CHECK/);
    expect(() => db.raw.exec("INSERT INTO member_message_recipient (user_id, message_id) VALUES (1, 99)")).toThrow(/FOREIGN KEY/);
    db.raw.exec("DELETE FROM member_message WHERE id = 2");
    expect(Number(add("info", "everyone", null, "x").lastInsertRowid)).toBe(3);
    db.close();
  });
});

describe("233 migration 0063 message-recall", () => {
  it("tin có sẵn là chưa thu hồi, người nhận còn nguyên; người và giờ thu hồi luôn đi cùng nhau", () => {
    const all = loadMigrations();
    expect(all.find((m) => m.number === 63)?.name).toBe("0063-message-recall");
    const db = openDatabase(":memory:");
    runMigrations(db, all.filter((m) => m.number <= 62));
    db.raw.exec("INSERT INTO member_message (sent_by, sent_at, level, target, body) VALUES (1, 't', 'info', 'everyone', 'x'); INSERT INTO member_message_recipient (user_id, message_id, read) VALUES (2, 1, 1)");
    expect(runMigrations(db, all.filter((m) => m.number <= 63))).toEqual([63]);
    expect(db.raw.prepare("SELECT body, recalled_at, recalled_by FROM member_message").all()).toEqual([{ body: "x", recalled_at: null, recalled_by: null }]);
    expect(db.raw.prepare("SELECT user_id, read FROM member_message_recipient").all()).toEqual([{ user_id: 2, read: 1 }]);
    const set = (at: string | null, by: number | null) => db.raw.prepare("UPDATE member_message SET recalled_at = ?, recalled_by = ?").run(at, by);
    for (const [at, by] of [["t", null], [null, 1], ["t", 0]] as const) expect(() => set(at, by)).toThrow(/CHECK/);
    set("t", 1);
    db.close();
  });
});

describe("234 migration 0064 message-about", () => {
  it("tin có sẵn không kèm việc; chỉ nhận JSON", () => {
    const all = loadMigrations();
    expect(all.find((m) => m.number === 64)?.name).toBe("0064-message-about");
    const db = openDatabase(":memory:");
    runMigrations(db, all.filter((m) => m.number <= 63));
    db.raw.exec("INSERT INTO member_message (sent_by, sent_at, level, target, body, recalled_at, recalled_by) VALUES (1, 't', 'info', 'everyone', 'x', 't', 1)");
    expect(runMigrations(db, all.filter((m) => m.number <= 64))).toEqual([64]);
    expect(db.raw.prepare("SELECT body, recalled_at, about FROM member_message").all()).toEqual([{ body: "x", recalled_at: "t", about: null }]);
    const set = (about: string) => db.raw.prepare("UPDATE member_message SET about = ?").run(about);
    expect(() => set("jira")).toThrow(/CHECK/);
    set('{"kind":"error"}');
    db.close();
  });
});
