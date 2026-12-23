import { describe, expect, it } from "vitest";
import type { DeployEnvironment } from "./deploy-service.ts";
import { RollbackService } from "./rollback-service.ts";
import { TaskSchedulerError } from "./task-scheduler.port.ts";
import { makeFakes, ROOT, simulateApp } from "./testing/setup.ts";

const DATA_DIR = "C:\\Users\\u\\AppData\\Local\\gh-issue-translator";
const DB = `${DATA_DIR}\\app.db`;
const NOW = "2026-12-06T08:00:00Z";
const CUR = "20261204-030000";
const PREV = "20261203-101500";
const BACKUP_FILE = "app-20261204-030000.db";
const BACKUP = `${DATA_DIR}\\backups\\${BACKUP_FILE}`;
const SAFETY = `${DATA_DIR}\\backups\\app-20261206-080000.db`;
const MIG = "apps\\app\\src\\shared\\infrastructure\\sqlite\\migrations";
const ENV: DeployEnvironment = { platform: "win32", env: { LOCALAPPDATA: "C:\\Users\\u\\AppData\\Local" }, homedir: "C:\\Users\\u", tzOffsetMinutes: 420 };

function record(backup: object | null = { file: BACKUP_FILE, takenAt: "2026-12-04T03:00:20Z", schemaVersion: 2 }): string {
  return JSON.stringify({ release: CUR, previous: PREV, deployedAt: "2026-12-04T03:00:30Z", backup });
}

/** Sau một deploy: current = CUR, previous = PREV (maxMigration 2), app chạy CUR; DB version 2 (db=keep) trừ khi đổi. */
function setup(options: { dbVersion?: number | null; deployJson?: string | null } = {}) {
  const f = makeFakes({ installed: true });
  f.clock.set(NOW);
  const lines: string[] = [];
  f.files.seed(`${ROOT}\\current.txt`, CUR);
  f.files.seed(`${ROOT}\\releases\\${CUR}\\scripts\\service\\launcher.mjs`, "// new launcher");
  f.files.seed(`${ROOT}\\releases\\${PREV}\\scripts\\service\\launcher.mjs`, "// old launcher");
  f.files.seed(`${ROOT}\\releases\\${PREV}\\apps\\app\\web\\dist\\index.html`, "<html>");
  f.files.seed(`${ROOT}\\releases\\${PREV}\\apps\\app\\src\\main.ts`, "//");
  f.files.seed(`${ROOT}\\releases\\${PREV}\\${MIG}\\0001-a.sql`, "");
  f.files.seed(`${ROOT}\\releases\\${PREV}\\${MIG}\\0002-b.sql`, "");
  f.files.seed(`${ROOT}\\launcher.mjs`, "// new launcher");
  if (options.deployJson !== null) f.files.seed(`${ROOT}\\deploy.json`, options.deployJson ?? record());
  f.files.dirs.add(DATA_DIR);
  if (options.dbVersion !== null) f.database.versions.set(DB, options.dbVersion ?? 2);
  f.database.versions.set(BACKUP, 2);
  f.confirm.answers = [true];
  simulateApp(f, { running: true });
  f.log.length = 0;
  const service = new RollbackService({ ...f, out: (l) => lines.push(l) });
  const run = (request: { yes?: boolean } = {}, env: Partial<DeployEnvironment> = {}) => service.execute({ yes: false, ...request }, { ...ENV, ...env }, ROOT);
  const writes = () => f.log.filter((l) => /^(write|remove|task\.(run|end)|kill:|db\.)/.test(l));
  return { ...f, lines, run, writes };
}

describe("RollbackService: kiểm trước (AC-17)", () => {
  const untouched = (s: ReturnType<typeof setup>) => {
    expect(s.writes()).toEqual([]);
    expect(s.dirLock.held.size).toBe(0);
  };
  it("không phải Windows", async () => {
    const s = setup();
    expect(await s.run({}, { platform: "linux" })).toBe(2);
    expect(s.lines).toEqual(["[rollback] FAIL unsupported_platform"]);
  });
  it("chưa cài (service.json hoặc task thiếu)", async () => {
    const s = setup();
    s.files.removeFile(`${ROOT}\\service.json`);
    expect(await s.run()).toBe(2);
    expect(s.lines).toEqual(["[rollback] FAIL not_installed"]);
    const t = setup();
    t.scheduler.state = "missing";
    expect(await t.run()).toBe(2);
    expect(t.lines).toEqual(["[rollback] FAIL not_installed"]);
  });
  it("current.txt sai hoặc release thiếu", async () => {
    const s = setup();
    s.files.writeText(`${ROOT}\\current.txt`, "..\\x");
    expect(await s.run()).toBe(2);
    expect(s.lines).toEqual(["[rollback] FAIL current_invalid"]);
  });
  it("deploy.lock bận; khoá được nhả khi FAIL", async () => {
    const s = setup();
    s.dirLock.busy.set(`${ROOT}\\deploy.lock`, Infinity);
    expect(await s.run()).toBe(2);
    expect(s.lines).toEqual(["[rollback] FAIL deploy_in_progress"]);
    const t = setup({ deployJson: null });
    expect(await t.run()).toBe(2);
    expect(t.lines).toEqual(["[rollback] FAIL no_previous"]);
    untouched(t);
  });
  it("deploy.json hỏng hoặc release ≠ current -> no_previous", async () => {
    for (const deployJson of ["{", JSON.stringify({ release: PREV, previous: PREV, deployedAt: NOW, backup: null })]) {
      const s = setup({ deployJson });
      expect(await s.run()).toBe(2);
      expect(s.lines).toEqual(["[rollback] FAIL no_previous"]);
      untouched(s);
    }
  });
  it("bản trước thiếu hoặc thiếu web\\dist\\index.html / src\\main.ts", async () => {
    for (const missing of [`${ROOT}\\releases\\${PREV}\\apps\\app\\web\\dist\\index.html`, `${ROOT}\\releases\\${PREV}\\apps\\app\\src\\main.ts`]) {
      const s = setup();
      s.files.removeFile(missing);
      expect(await s.run()).toBe(2);
      expect(s.lines).toEqual([`[rollback] FAIL previous_missing release=${PREV}`]);
    }
    const t = setup();
    t.files.removeTree(`${ROOT}\\releases\\${PREV}`);
    expect(await t.run()).toBe(2);
    expect(t.lines).toEqual([`[rollback] FAIL previous_missing release=${PREV}`]);
  });
  it("cổng có app nhưng task không chạy / chương trình khác", async () => {
    const s = setup();
    s.scheduler.state = "ready";
    expect(await s.run()).toBe(2);
    expect(s.lines).toEqual(["[rollback] FAIL running_outside_task port=4317"]);
    const t = setup();
    t.probe.set("other");
    expect(await t.run()).toBe(2);
    expect(t.lines).toEqual(["[rollback] FAIL port_in_use port=4317"]);
    untouched(t);
  });
  it("cần khôi phục mà bản sao thiếu hoặc schema của bản sao > maxMigration bản trước -> backup_missing", async () => {
    for (const mutate of [
      (s: ReturnType<typeof setup>) => s.database.versions.delete(BACKUP),
      (s: ReturnType<typeof setup>) => s.database.versions.set(BACKUP, 3),
      (s: ReturnType<typeof setup>) => s.files.writeText(`${ROOT}\\deploy.json`, record(null)),
    ]) {
      const s = setup({ dbVersion: 3 });
      mutate(s);
      s.log.length = 0;
      expect(await s.run()).toBe(2);
      expect(s.lines).toEqual(["[rollback] FAIL backup_missing"]);
      untouched(s);
    }
  });
});

describe("RollbackService: kế hoạch DB và xác nhận (AC-18)", () => {
  it("db=keep: INFO rồi hỏi", async () => {
    const s = setup({ dbVersion: 2 });
    await s.run();
    expect(s.lines.slice(0, 1)).toEqual([`[rollback] INFO from=${CUR} to=${PREV} db=keep`]);
    expect(s.confirm.questions).toEqual([`Rollback về bản ${PREV}? (y/N) `]);
  });
  it("db=restore: INFO có backup_at theo giờ máy, WARN data_loss kèm giải thích", async () => {
    const s = setup({ dbVersion: 3 });
    await s.run();
    expect(s.lines[0]).toBe(`[rollback] INFO from=${CUR} to=${PREV} db=restore backup_at=2026-12-04 10:00`);
    expect(s.lines[1]).toBe("[rollback] WARN data_loss");
    expect(s.lines[2]).toMatch(/^\[rollback\] INFO .*dịch lại/);
    // 156 AC-12: nhắc Todo và bảo giữ file bản sao an toàn.
    expect(s.lines[2]).toContain("sticky và việc Todo");
    expect(s.lines[2]).toContain('chép file ở dòng "backup=" ra chỗ khác');
    expect(s.lines[2]).not.toContain("C:\\");
  });
  it("trả lời không / EOF -> CANCEL exit 0, không ghi gì", async () => {
    const s = setup();
    s.confirm.answers = [false];
    expect(await s.run()).toBe(0);
    expect(s.lines.at(-1)).toBe("[rollback] CANCEL");
    expect(s.writes()).toEqual([]);
    expect(s.dirLock.held.size).toBe(0);
  });
  it("--yes: không hỏi; app.db không có -> db=keep", async () => {
    const s = setup({ dbVersion: null });
    expect(await s.run({ yes: true })).toBe(0);
    expect(s.confirm.questions).toEqual([]);
    expect(s.lines[0]).toBe(`[rollback] INFO from=${CUR} to=${PREV} db=keep`);
  });
});

describe("RollbackService: thực hiện (AC-19)", () => {
  it("db=keep: stop -> switch -> start -> health_check, xoá deploy.json, giữ release mới", async () => {
    const s = setup({ dbVersion: 2 });
    expect(await s.run()).toBe(0);
    expect(s.lines.filter((l) => l.includes("STEP"))).toEqual(["[rollback] STEP stop", "[rollback] STEP switch", "[rollback] STEP start", "[rollback] STEP health_check"]);
    expect(s.lines.at(-1)).toBe(`[rollback] OK release=${PREV} from=${CUR} db=kept`);
    expect(s.files.readTextOrNull(`${ROOT}\\current.txt`)).toBe(PREV);
    expect(s.files.readTextOrNull(`${ROOT}\\launcher.mjs`)).toBe("// old launcher");
    expect(s.files.readTextOrNull(`${ROOT}\\deploy.json`)).toBeNull();
    expect(s.files.exists(`${ROOT}\\releases\\${CUR}`)).toBe(true);
    expect(s.database.snapshots).toEqual([]);
    expect(s.database.restores).toEqual([]);
    expect(s.dirLock.held.size).toBe(0);
    expect(await s.run()).toBe(2);
    expect(s.lines.at(-1)).toBe("[rollback] FAIL no_previous");
  });

  it("db=restore: giữ khoá dataDir, sao lưu DB hiện tại rồi khôi phục, nhả khoá trước khi chạy task", async () => {
    const s = setup({ dbVersion: 3 });
    expect(await s.run({ yes: true })).toBe(0);
    expect(s.lines.filter((l) => l.includes("STEP"))).toEqual(["[rollback] STEP stop", "[rollback] STEP backup", "[rollback] STEP restore", "[rollback] STEP switch", "[rollback] STEP start", "[rollback] STEP health_check"]);
    expect(s.database.snapshots).toEqual([{ db: DB, backup: SAFETY }]);
    expect(s.database.restores).toEqual([{ backup: BACKUP, db: DB }]);
    const i = (needle: string) => s.log.findIndex((l) => l.includes(needle));
    expect(i(`lock.acquire:${DATA_DIR}\\instance.lock`)).toBeLessThan(i("db.snapshot"));
    expect(i("db.restore")).toBeLessThan(i(`lock.release:${DATA_DIR}\\instance.lock`));
    expect(i(`lock.release:${DATA_DIR}\\instance.lock`)).toBeLessThan(i("task.run"));
    expect(s.lines.slice(-2)).toEqual([`[rollback] OK release=${PREV} from=${CUR} db=restored`, `[rollback] backup=${SAFETY}`]);
    expect(s.files.readTextOrNull(`${ROOT}\\deploy.json`)).toBeNull();
  });
});

describe("RollbackService: DB hỏng khi kiểm trước", () => {
  it("db_corrupt, exit 2, không ghi gì", async () => {
    const s = setup();
    s.database.schemaVersion = () => {
      throw new Error("file is not a database");
    };
    expect(await s.run({ yes: true })).toBe(2);
    expect(s.lines).toEqual(["[rollback] FAIL db_corrupt"]);
    expect(s.writes()).toEqual([]);
    expect(s.dirLock.held.size).toBe(0);
  });
});

describe("RollbackService: lỗi (AC-20)", () => {
  it("stop timeout: quay lại bản đang chạy, không đổi gì", async () => {
    const s = setup({ dbVersion: 3 });
    s.processes.pids = [42];
    s.processes.killRemoves = false;
    expect(await s.run({ yes: true })).toBe(1);
    expect(s.lines.at(-1)).toBe("[rollback] FAIL step=stop reason=stop_timeout revert=ok");
    expect(s.files.readTextOrNull(`${ROOT}\\current.txt`)).toBe(CUR);
    expect(s.files.readTextOrNull(`${ROOT}\\deploy.json`)).not.toBeNull();
    expect(s.database.restores).toEqual([]);
  });
  it("khoá dataDir bận: step=stop reason=data_dir_busy", async () => {
    const s = setup({ dbVersion: 3 });
    s.dirLock.busy.set(`${DATA_DIR}\\instance.lock`, Infinity);
    expect(await s.run({ yes: true })).toBe(1);
    expect(s.lines.at(-1)).toBe("[rollback] FAIL step=stop reason=data_dir_busy revert=ok");
    expect(s.database.snapshots).toEqual([]);
  });
  it("snapshot lỗi: step=backup reason=<mã>, chạy lại bản hiện hành, không khôi phục", async () => {
    const s = setup({ dbVersion: 3 });
    s.database.snapshotError = "write_failed";
    expect(await s.run({ yes: true })).toBe(1);
    expect(s.lines.at(-1)).toBe("[rollback] FAIL step=backup reason=write_failed revert=ok");
    const release = s.log.findIndex((l) => l === `lock.release:${DATA_DIR}\\instance.lock`);
    expect(release).toBeGreaterThan(-1);
    expect(release).toBeLessThan(s.log.findIndex((l) => l.startsWith("task.run")));
    expect(s.database.restores).toEqual([]);
    expect(s.dirLock.held.size).toBe(0);
    expect(s.files.readTextOrNull(`${ROOT}\\current.txt`)).toBe(CUR);
  });
  it("revert=failed khi chạy lại bản hiện hành cũng không lên", async () => {
    const s = setup({ dbVersion: 3 });
    s.database.snapshotError = "write_failed";
    s.scheduler.onRun = null;
    expect(await s.run({ yes: true })).toBe(1);
    expect(s.lines.slice(-2)).toEqual(["[rollback] FAIL step=backup reason=write_failed revert=failed", `[rollback] log=${ROOT}\\logs\\service.log`]);
  });
  it("dirLock dataDir ném: step=stop reason=unexpected, chạy lại bản hiện hành", async () => {
    const s = setup({ dbVersion: 3 });
    const real = s.dirLock.acquire.bind(s.dirLock);
    s.dirLock.acquire = (dir, file) => {
      if (file === "instance.lock") throw new Error("EPERM C:\\secret");
      return real(dir, file);
    };
    expect(await s.run({ yes: true })).toBe(1);
    expect(s.lines.at(-1)).toBe("[rollback] FAIL step=stop reason=unexpected revert=ok");
    expect(s.lines.join("\n")).not.toContain("secret");
    expect(s.files.readTextOrNull(`${ROOT}\\current.txt`)).toBe(CUR);
    expect(s.log.filter((l) => l.startsWith("task.run"))).toHaveLength(1);
    expect(s.dirLock.held.size).toBe(0);
  });
  it("stopAndWait ném: step=stop reason=unexpected, chạy lại bản hiện hành", async () => {
    const s = setup({ dbVersion: 3 });
    const real = s.scheduler.query.bind(s.scheduler);
    let n = 0;
    s.scheduler.query = async (...a) => {
      if (++n === 2) throw new TaskSchedulerError("0x2");
      return real(...a);
    };
    expect(await s.run({ yes: true })).toBe(1);
    expect(s.lines.at(-1)).toBe("[rollback] FAIL step=stop reason=unexpected revert=ok");
    expect(s.files.readTextOrNull(`${ROOT}\\current.txt`)).toBe(CUR);
    expect(s.dirLock.held.size).toBe(0);
  });
  it("bản trước không lên (start_timeout): quay lại bản hiện hành, khôi phục bản sao an toàn, giữ deploy.json", async () => {
    const s = setup({ dbVersion: 3 });
    simulateApp(s, { running: true, broken: new Set([PREV]) });
    expect(await s.run({ yes: true })).toBe(1);
    expect(s.lines.filter((l) => l.includes("STEP")).slice(-5)).toEqual(["[rollback] STEP revert_stop", "[rollback] STEP revert_restore", "[rollback] STEP revert_switch", "[rollback] STEP revert_start", "[rollback] STEP revert_health_check"]);
    expect(s.lines.at(-1)).toBe("[rollback] FAIL step=start reason=start_timeout revert=ok");
    expect(s.database.restores).toEqual([
      { backup: BACKUP, db: DB },
      { backup: SAFETY, db: DB },
    ]);
    expect(s.files.readTextOrNull(`${ROOT}\\current.txt`)).toBe(CUR);
    expect(s.files.readTextOrNull(`${ROOT}\\launcher.mjs`)).toBe("// new launcher");
    expect(s.files.readTextOrNull(`${ROOT}\\deploy.json`)).not.toBeNull();
    expect(s.dirLock.held.size).toBe(0);
  });
  it("db=keep và health_check lỗi: quay lại không khôi phục DB", async () => {
    const s = setup({ dbVersion: 2 });
    s.scheduler.onRun = () => {
      const cur = s.files.readTextOrNull(`${ROOT}\\current.txt`);
      s.probe.set("app");
      s.probe.version = cur === PREV ? "khác" : cur;
    };
    expect(await s.run({ yes: true })).toBe(1);
    expect(s.lines.at(-1)).toBe("[rollback] FAIL step=health_check reason=version_mismatch revert=ok");
    expect(s.database.restores).toEqual([]);
    expect(s.lines.some((l) => l.includes("revert_restore"))).toBe(false);
  });
  it("restore lỗi: quay lại (khôi phục bản sao an toàn)", async () => {
    const s = setup({ dbVersion: 3 });
    s.database.restoreErrorOnCall = { 1: "write_failed" };
    expect(await s.run({ yes: true })).toBe(1);
    expect(s.lines.at(-1)).toBe("[rollback] FAIL step=restore reason=write_failed revert=ok");
    expect(s.database.restores).toEqual([{ backup: SAFETY, db: DB }]);
    expect(s.files.readTextOrNull(`${ROOT}\\current.txt`)).toBe(CUR);
  });
  it("revert thất bại: dừng ở đó, giữ deploy.json, in backup= và log=", async () => {
    const s = setup({ dbVersion: 3 });
    simulateApp(s, { running: true, broken: new Set([PREV, CUR]) });
    expect(await s.run({ yes: true })).toBe(1);
    expect(s.lines.slice(-3)).toEqual([`[rollback] FAIL step=start reason=start_timeout revert=failed at=revert_start`, `[rollback] backup=${SAFETY}`, `[rollback] log=${ROOT}\\logs\\service.log`]);
    expect(s.files.readTextOrNull(`${ROOT}\\deploy.json`)).not.toBeNull();
    expect(s.dirLock.held.size).toBe(0);
  });
  it("lỗi lạ: unexpected exit 1, nhả khoá", async () => {
    const s = setup();
    s.scheduler.query = async () => {
      throw new Error("boom");
    };
    expect(await s.run()).toBe(1);
    expect(s.lines).toEqual(["[rollback] FAIL unexpected"]);
    expect(s.dirLock.held.size).toBe(0);
  });
});
