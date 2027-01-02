import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "./shared/infrastructure/sqlite/app-storage.ts";
import { startup } from "./startup.ts";
import { SqliteTrackingRepository } from "./tools/translator/contexts/tracking/infrastructure/sqlite-tracking-repository.ts";

// 181 AC-7: SQLite thật, khoá một instance thật.
let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "gh-host-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const boot = (config: Record<string, unknown>, GH_HOST?: string) => {
  writeFileSync(path.join(dir, "config.json"), JSON.stringify(config));
  return startup({ platform: process.platform, homedir: "/unused", env: { GH_HOST, APP_DATA_DIR: dir } });
};

/** Khởi động, chạy `use` trên DB rồi đóng như app thoát. */
function session(config: Record<string, unknown>, use: (db: { exec(sql: string): void; prepare(sql: string): { all(): unknown[] } }) => void = () => {}, GH_HOST?: string) {
  const r = boot(config, GH_HOST);
  if (!r.ok) throw new Error(r.lines.join("\n"));
  try {
    use(r.storage.raw);
  } finally {
    r.storage.close();
    r.instanceLock.release();
  }
}

const ADD_PROJECT = "INSERT INTO tracked_project (id, seq, owner, owner_type, number) VALUES ('org:o/1', 1, 'o', 'org', 1)";
const snapshot = (db: { prepare(sql: string): { all(): unknown[] } }) => ["tracked_project", "issue", "setting"].map((t) => db.prepare(`SELECT * FROM ${t}`).all());

const A = { ghHost: "a.secret.example" };
const B = { ghHost: "b.secret.example" };

describe("đổi máy chủ GitHub (181 AC-7)", () => {
  it("DB có project, máy chủ khác: gh_host_changed, exit 2, không đổi gì, đóng DB và nhả khoá", () => {
    let before: unknown;
    session(A, (db) => {
      db.exec(ADD_PROJECT);
      before = snapshot(db);
    });
    const r = boot(B);
    if (r.ok) throw new Error("phải bị từ chối");
    expect(r.exitCode).toBe(2);
    expect(r.lines[0]).toBe("[startup] FAIL gh_host_changed");
    expect(r.lines[1]).toMatch(/máy chủ cũ/);
    expect(r.lines[1]).toContain("ghHostRenamedFrom");
    expect(r.lines[1]).toMatch(/gõ nhầm/);
    expect(r.lines.join("\n")).not.toContain("secret");
    // Sửa cấu hình xong chạy lại được ngay: khoá đã nhả, dữ liệu như cũ.
    session(A, (db) => expect(snapshot(db)).toEqual(before));
  });

  it("biến GH_HOST đổi cũng bị chặn", () => {
    session(A, (db) => db.exec(ADD_PROJECT));
    const r = boot({}, "b.secret.example");
    expect(r.ok).toBe(false);
  });

  it("lần đầu chạy bản này trên DB đã có project: ghi nhận, không lỗi", () => {
    session(A, (db) => {
      db.exec("DELETE FROM setting WHERE key = 'platform.ghHost'");
      db.exec(ADD_PROJECT);
    });
    session(B);
    expect(boot(A).ok).toBe(false);
  });

  it("DB chưa có project: đổi tự do, ghi nhận máy chủ mới", () => {
    session(A);
    session(B, (db) => db.exec(ADD_PROJECT));
    expect(boot(A).ok).toBe(false);
  });

  const ADD_ISSUE = "INSERT INTO issue (id, project_id, gh_updated_at, closed, contents_loaded) VALUES ('I_1', 'org:o/1', '2026-12-01T00:00:00Z', 0, 0)";

  it("board bỏ khỏi config.json (chỉ đặt removed_at, issue còn nguyên): vẫn từ chối", () => {
    session(A, (db) => {
      db.exec(ADD_PROJECT);
      db.exec(ADD_ISSUE);
      db.exec("UPDATE tracked_project SET removed_at = '2026-12-02T00:00:00Z'");
    });
    const r = boot(B);
    expect(!r.ok && r.lines[0]).toBe("[startup] FAIL gh_host_changed");
  });

  it("board gỡ trên UI (issue đã bị xoá): đổi máy chủ được", () => {
    session(A, (db) => {
      db.exec(ADD_PROJECT);
      db.exec(ADD_ISSUE);
    });
    const r = boot(A);
    if (!r.ok) throw new Error(r.lines.join("\n"));
    const repository = new SqliteTrackingRepository(r.storage);
    repository.removeProject("org:o/1", "2026-12-02T00:00:00Z");
    repository.purgeIssues(["I_1"]);
    r.storage.close();
    r.instanceLock.release();
    session(B);
  });

  it("GH_HOST toàn khoảng trắng coi như không đặt", () => {
    session(A, (db) => db.exec(ADD_PROJECT), "   ");
  });

  it("lỗi SQLite khi đọc setting: dòng [storage] FAIL, exit 1, đóng DB và nhả khoá", () => {
    writeFileSync(path.join(dir, "config.json"), JSON.stringify(A));
    let closed = false;
    const r = startup({
      platform: process.platform,
      homedir: "/unused",
      env: { APP_DATA_DIR: dir },
      openStorage: (opts) => {
        const db = openAppStorage(opts);
        db.raw.exec("DROP TABLE setting");
        return { ...db, close: () => ((closed = true), db.close()) };
      },
    });
    expect(!r.ok && r.exitCode).toBe(1);
    expect(!r.ok && r.lines[0]).toMatch(/^\[storage\] FAIL open_failed sqlite=\d+: /);
    expect(closed).toBe(true);
    expect(boot(A).ok).toBe(false); // bảng setting vẫn thiếu, nhưng không phải already_running
    const again = boot(A);
    expect(!again.ok && again.lines[0]).toMatch(/^\[storage\] FAIL /);
  });

  it("cùng máy chủ khác hoa thường: ok", () => {
    session(A, (db) => db.exec(ADD_PROJECT));
    session({}, () => {}, " A.Secret.EXAMPLE ");
  });

  it("ghHostRenamedFrom bằng máy chủ cũ: chạy tiếp và ghi nhận tên mới", () => {
    session(A, (db) => db.exec(ADD_PROJECT));
    session({ ...B, ghHostRenamedFrom: "a.secret.example" });
    session(B);
    expect(boot(A).ok).toBe(false);
  });
});
