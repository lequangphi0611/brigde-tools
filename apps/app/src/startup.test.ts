import { describe, expect, it } from "vitest";
import { formatStartupError, formatStorageError, startup } from "./startup.ts";
import { openAppStorage } from "./shared/infrastructure/sqlite/app-storage.ts";
import { GH_HOST_UNSET_HINT } from "./shared/infrastructure/gh-host.ts";
import { StorageError, type StorageErrorReason } from "./shared/infrastructure/sqlite/storage-error.ts";
import type { Database } from "./shared/infrastructure/sqlite/open-database.ts";

const validConfig = JSON.stringify({ project: { owner: "acme-secret", number: 77 } });
const okLock = { ok: true as const, release: () => {} };
const base = { platform: "linux", homedir: "/home/u", acquireLock: () => okLock };
const enoent = () => {
  throw Object.assign(new Error("x"), { code: "ENOENT" });
};
const fakeDb: Database = openAppStorage({ path: ":memory:" });
const UNSET_LINES = ["[startup] FAIL gh_host_unset", `[startup] ${GH_HOST_UNSET_HINT}`];

describe("startup nhánh thật (AC-2)", () => {
  it("181: GH_HOST toàn khoảng trắng coi như không đặt", () => {
    expect(startup({ ...base, env: { GH_HOST: "  ", APP_DATA_DIR: "/d" }, readFile: () => validConfig, openStorage: () => fakeDb })).toEqual({ ok: false, lines: UNSET_LINES, exitCode: 2 });
  });

  it("GH_HOST chưa đặt hoặc rỗng: gh_host_unset, exit 2, không mở DB", () => {
    for (const GH_HOST of [undefined, ""]) {
      let opened = false;
      const r = startup({ ...base, env: { GH_HOST, APP_DATA_DIR: "/d" }, readFile: () => validConfig, openStorage: () => ((opened = true), fakeDb) });
      expect(r).toEqual({ ok: false, lines: UNSET_LINES, exitCode: 2 });
      expect(opened).toBe(false);
    }
  });

  it("APP_DATA_DIR tương đối: data_dir_invalid data=APP_DATA_DIR", () => {
    const r = startup({ ...base, env: { GH_HOST: "ghes.corp.test", APP_DATA_DIR: "rel/dir" }, readFile: enoent });
    expect(r).toEqual({ ok: false, lines: ["[startup] FAIL data_dir_invalid data=APP_DATA_DIR"], exitCode: 2 });
  });

  it("thiếu config.json: config_missing + dòng config= riêng, không mở DB", () => {
    let opened = false;
    const r = startup({ ...base, env: { GH_HOST: "ghes.corp.test", APP_DATA_DIR: "/d" }, readFile: enoent, openStorage: () => ((opened = true), fakeDb) });
    expect(r).toEqual({ ok: false, lines: ["[startup] FAIL config_missing", "[startup] config=/d/config.json"], exitCode: 2 });
    expect(opened).toBe(false);
  });

  it("config sai field: config_invalid field=..., không lộ giá trị", () => {
    const r = startup({ ...base, env: { GH_HOST: "ghes.corp.test", APP_DATA_DIR: "/d" }, readFile: () => JSON.stringify({ project: { owner: "acme-secret", number: "77" } }) });
    expect(r).toEqual({ ok: false, lines: ["[startup] FAIL config_invalid field=project.number"], exitCode: 2 });
  });

  it.each([
    [{ enabled: true, hosts: ["secret-host:4317"] }, "lan.hosts.0"],
    [{ enabled: true }, "lan.hosts"],
    [{ enabled: "yes", hosts: ["secret-host"] }, "lan.enabled"],
  ])("032 AC-3: lan sai %j → field=%s, không lộ giá trị, không mở DB", (lan, field) => {
    let opened = false;
    const r = startup({ ...base, env: { GH_HOST: "ghes.corp.test", APP_DATA_DIR: "/d" }, readFile: () => JSON.stringify({ project: { owner: "o", number: 7 }, lan }), openStorage: () => ((opened = true), fakeDb) });
    expect(r).toEqual({ ok: false, lines: [`[startup] FAIL config_invalid field=${field}`], exitCode: 2 });
    expect(opened).toBe(false);
  });

  it("translationQueue sai (006c): config_invalid field=translationQueue.maxAttempts, không lộ giá trị", () => {
    const r = startup({
      ...base,
      env: { GH_HOST: "ghes.corp.test", APP_DATA_DIR: "/d" },
      readFile: () => JSON.stringify({ project: { owner: "acme-secret", number: 7 }, translationQueue: { maxAttempts: 77 } }),
    });
    expect(r).toEqual({ ok: false, lines: ["[startup] FAIL config_invalid field=translationQueue.maxAttempts"], exitCode: 2 });
  });

  it("dòng FAIL không chứa GH_HOST, owner, số project", () => {
    const cases = [
      startup({ ...base, env: {}, readFile: enoent }),
      startup({ ...base, env: { GH_HOST: "ghes.corp.test", APP_DATA_DIR: "rel" }, readFile: enoent }),
      startup({ ...base, env: { GH_HOST: "ghes.corp.test", APP_DATA_DIR: "/d" }, readFile: () => "{" }),
    ];
    for (const r of cases) {
      if (r.ok) throw new Error("unexpected");
      const fails = r.lines.filter((l) => l.includes("FAIL")).join("\n");
      expect(fails).not.toMatch(/ghes|acme|77|\/d/);
    }
  });

  it("hợp lệ: trả dataDir, config, storage mở tại <dataDir>/app.db", () => {
    let seen = "";
    const r = startup({ ...base, env: { GH_HOST: "ghes.corp.test", APP_DATA_DIR: "/d" }, readFile: () => validConfig, openStorage: (o) => ((seen = o.path), fakeDb) });
    expect(r.ok && r.dataDir).toBe("/d");
    expect(r.ok && r.config.projects[0]?.owner).toBe("acme-secret");
    expect(seen).toBe("/d/app.db");
  });

  it("022 AC-3: config {} không FAIL, project = null, vẫn mở storage", () => {
    let seen = "";
    const r = startup({ ...base, env: { GH_HOST: "ghes.corp.test", APP_DATA_DIR: "/d" }, readFile: () => "{}", openStorage: (o) => ((seen = o.path), fakeDb) });
    expect(r.ok).toBe(true);
    expect(r.ok && r.config.projects).toEqual([]);
    expect(seen).toBe("/d/app.db");
  });
});

describe("máy chủ GitHub từ config.json (181)", () => {
  const run = (GH_HOST: string | undefined, content: string | null, extra: Record<string, string> = {}) =>
    startup({ ...base, env: { GH_HOST, APP_DATA_DIR: "/d", ...extra }, readFile: content === null ? enoent : () => content, openStorage: () => openAppStorage({ path: ":memory:" }) });

  it("AC-1: không có biến: lấy ghHost, nguồn config", () => {
    const r = run(undefined, '{"ghHost":" ghes.example "}');
    expect(r.ok && r.ghHost).toEqual({ host: "ghes.example", source: "config", mismatch: false });
  });

  it("AC-2: biến thắng; khác giá trị thì mismatch", () => {
    for (const [env, content, mismatch] of [["a.example", "{}", false], ["A.Example", '{"ghHost":"a.example"}', false], ["a.example", '{"ghHost":"b.example"}', true]] as const) {
      const r = run(env, content);
      expect(r.ok && r.ghHost).toEqual({ host: env, source: "env", mismatch });
    }
  });

  it("AC-3: không biến và config thiếu, hỏng hoặc không có khoá: vẫn gh_host_unset", () => {
    for (const content of [null, "{nope", "{}", '{"pollIntervalMin":0}']) {
      expect(run(undefined, content)).toEqual({ ok: false, lines: UNSET_LINES, exitCode: 2 });
    }
    expect(run(undefined, "{}", { APP_DATA_DIR: "rel" })).toEqual({ ok: false, lines: UNSET_LINES, exitCode: 2 });
  });

  it("AC-3: có ghHost mà khoá khác sai: báo khoá sai", () => {
    expect(run(undefined, '{"ghHost":"a.example","pollIntervalMin":0}')).toEqual({ ok: false, lines: ["[startup] FAIL config_invalid field=pollIntervalMin"], exitCode: 2 });
  });

  it("AC-4: ghHost sai: config_invalid field=ghHost kể cả khi có biến; giá trị biến không bị kiểm", () => {
    for (const env of [undefined, "a.example"]) {
      expect(run(env, '{"ghHost":"https://secret.example"}')).toEqual({ ok: false, lines: ["[startup] FAIL config_invalid field=ghHost"], exitCode: 2 });
    }
    expect(run("https://odd/", "{}").ok).toBe(true);
  });
});

describe("formatStorageError (AC-4)", () => {
  const db = "C:\\Users\\x\\AppData\\Local\\gh-issue-translator\\app.db";
  const reasons: StorageErrorReason[] = ["open_failed", "corrupt", "invalid_migrations", "migration_failed", "schema_too_new"];

  it.each(reasons)("reason %s với/không migration, sqliteCode", (reason) => {
    for (const details of [{}, { migration: 3 }, { sqliteCode: 1 }, { migration: 3, sqliteCode: 1 }]) {
      const e = new StorageError(reason, "thông báo", details);
      const [l1, l2] = formatStorageError(e, db);
      const mig = "migration" in details ? ` migration=${details.migration}` : "";
      const sq = "sqliteCode" in details ? ` sqlite=${details.sqliteCode}` : "";
      expect(l1).toBe(`[storage] FAIL ${reason}${mig}${sq}: thông báo`);
      expect(l1).not.toContain(db);
      expect(l2).toBe(`[storage] db=${db}`);
    }
  });

  it("openStorage ném StorageError: hai dòng, exit 1", () => {
    const e = new StorageError("migration_failed", "boom", { migration: 3, sqliteCode: 1 });
    const r = startup({
      ...base,
      env: { GH_HOST: "h", APP_DATA_DIR: "/d" },
      readFile: () => validConfig,
      openStorage: () => {
        throw e;
      },
    });
    expect(r).toEqual({ ok: false, lines: ["[storage] FAIL migration_failed migration=3 sqlite=1: boom", "[storage] db=/d/app.db"], exitCode: 1 });
  });

  it("lỗi không phải StorageError được ném tiếp", () => {
    expect(() =>
      startup({ ...base, env: { GH_HOST: "h", APP_DATA_DIR: "/d" }, readFile: () => validConfig, openStorage: () => { throw new TypeError("bug"); } }),
    ).toThrow("bug");
  });
});

describe("khoá một instance (007a)", () => {
  const env = { GH_HOST: "h", APP_DATA_DIR: "/d" };

  it("AC-1: already_running: một dòng, exit 1, không mở DB; khoá được lấy sau config và trước storage", () => {
    const order: string[] = [];
    const r = startup({
      ...base,
      env,
      readFile: () => (order.push("config"), validConfig),
      acquireLock: () => (order.push("lock"), { ok: false, reason: "already_running" }),
      openStorage: () => (order.push("storage"), fakeDb),
    });
    expect(r).toEqual({ ok: false, lines: ["[startup] FAIL already_running"], exitCode: 1 });
    expect(order).toEqual(["config", "lock"]);
  });

  it("không đọc được config thì chưa lấy khoá", () => {
    let locked = false;
    startup({ ...base, env, readFile: enoent, acquireLock: () => ((locked = true), okLock) });
    expect(locked).toBe(false);
  });

  it("AC-5: lock_failed: instance_lock code=<mã>, không đường dẫn, exit 1, không mở DB", () => {
    let opened = false;
    const r = startup({
      ...base,
      env,
      readFile: () => validConfig,
      acquireLock: () => ({ ok: false, reason: "lock_failed", code: "SQLITE_CANTOPEN" }),
      openStorage: () => ((opened = true), fakeDb),
    });
    expect(r).toEqual({ ok: false, lines: ["[startup] FAIL instance_lock code=SQLITE_CANTOPEN"], exitCode: 1 });
    expect(opened).toBe(false);
  });

  it("thành công: trả instanceLock; khoá được lấy với dataDir", () => {
    let seen = "";
    const r = startup({ ...base, env, readFile: () => validConfig, openStorage: () => fakeDb, acquireLock: (d) => ((seen = d), okLock) });
    expect(seen).toBe("/d");
    expect(r.ok && r.instanceLock).toBe(okLock);
  });

  it("AC-4: openStorage ném StorageError thì nhả khoá (hai lần release không lỗi) rồi trả lỗi như cũ", () => {
    let released = 0;
    const lock = { ok: true as const, release: () => void released++ };
    const r = startup({
      ...base,
      env,
      readFile: () => validConfig,
      acquireLock: () => lock,
      openStorage: () => {
        throw new StorageError("open_failed", "x");
      },
    });
    expect(r.ok).toBe(false);
    expect(released).toBe(1);
  });

  it("AC-3: khoá thật theo dataDir; process này giữ D thì E vẫn lấy được", async () => {
    const { mkdtempSync, writeFileSync, rmSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const path = await import("node:path");
    const d = mkdtempSync(path.join(tmpdir(), "startup-d-"));
    const e = mkdtempSync(path.join(tmpdir(), "startup-e-"));
    try {
      for (const dir of [d, e]) writeFileSync(path.join(dir, "config.json"), validConfig);
      const real = (dir: string) => startup({ platform: "linux", homedir: "/h", env: { GH_HOST: "h", APP_DATA_DIR: dir } });
      const first = real(d);
      expect(first.ok).toBe(true);
      expect(real(d)).toEqual({ ok: false, lines: ["[startup] FAIL already_running"], exitCode: 1 });
      const other = real(e);
      expect(other.ok).toBe(true);
      for (const r of [first, other]) if (r.ok) (r.storage.close(), r.instanceLock.release());
      const again = real(d);
      expect(again.ok).toBe(true);
      if (again.ok) (again.storage.close(), again.instanceLock.release());
    } finally {
      rmSync(d, { recursive: true, force: true });
      rmSync(e, { recursive: true, force: true });
    }
  });
});

describe("formatStartupError", () => {
  it("config_invalid một dòng", () => {
    expect(formatStartupError({ code: "config_invalid", field: "(root)" })).toEqual(["[startup] FAIL config_invalid field=(root)"]);
  });
});
