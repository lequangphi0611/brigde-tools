import { describe, expect, it } from "vitest";
import type { DeployEnvironment } from "./deploy-service.ts";
import { RollbackService } from "./rollback-service.ts";
import { MAC_CONFIG, MAC_DATA_DIR, MAC_HOME, MAC_ROOT as ROOT, makeMacFakes, simulateMacApp } from "./testing/setup-darwin.ts";

const PREV = "20261203-101500";
const CUR = "20261204-030000";
const DB = `${MAC_DATA_DIR}/app.db`;
const BACKUP = `${MAC_DATA_DIR}/backups/app-20261204-030000.db`;
const SAFETY = `${MAC_DATA_DIR}/backups/app-20261206-080000.db`;
const MIG = "apps/app/src/shared/infrastructure/sqlite/migrations";
const ENV: DeployEnvironment = { platform: "darwin", env: {}, homedir: MAC_HOME, tzOffsetMinutes: 420 };

function setup(options: { dbVersion?: number; broken?: ReadonlySet<string> } = {}) {
  const f = makeMacFakes(CUR);
  f.clock.set("2026-12-06T08:00:00Z");
  f.files.seed(`${ROOT}/releases/${CUR}/scripts/service/launcher.mjs`, "// mới");
  const prev = `${ROOT}/releases/${PREV}`;
  f.files.seed(`${prev}/scripts/service/launcher.mjs`, "// cũ");
  for (const file of ["apps/app/web/dist/index.html", "apps/app/src/main.ts", `${MIG}/0001-a.sql`, `${MIG}/0002-b.sql`]) f.files.seed(`${prev}/${file}`, "");
  f.files.seed(`${ROOT}/deploy.json`, JSON.stringify({ release: CUR, previous: PREV, deployedAt: "2026-12-04T03:00:30Z", backup: { file: "app-20261204-030000.db", takenAt: "2026-12-04T03:00:20Z", schemaVersion: 2 } }));
  f.database.versions.set(DB, options.dbVersion ?? 2);
  f.database.versions.set(BACKUP, 2);
  simulateMacApp(f, options);
  f.log.length = 0;
  const lines: string[] = [];
  const service = new RollbackService({ ...f, out: (l) => lines.push(l) });
  return { ...f, lines, run: (yes = true) => service.execute({ yes }, ENV, ROOT) };
}

describe("RollbackService trên macOS (182, AC-1)", () => {
  it("db=keep: về bản trước, xoá deploy.json", async () => {
    const s = setup();
    expect(await s.run()).toBe(0);
    expect(s.lines).toEqual([
      `[rollback] INFO from=${CUR} to=${PREV} db=keep`,
      ...["stop", "switch", "start", "health_check"].map((step) => `[rollback] STEP ${step}`),
      `[rollback] OK release=${PREV} from=${CUR} db=kept`,
    ]);
    expect(s.files.readText(`${ROOT}/current.txt`)).toBe(PREV);
    expect(s.files.readText(`${ROOT}/launcher.mjs`)).toBe("// cũ");
    expect(s.files.exists(`${ROOT}/deploy.json`)).toBe(false);
  });

  it("db=restore: sao lưu DB hiện tại rồi khôi phục, đường dẫn posix", async () => {
    const s = setup({ dbVersion: 3 });
    expect(await s.run()).toBe(0);
    expect(s.database.snapshots).toEqual([{ db: DB, backup: SAFETY }]);
    expect(s.database.restores).toEqual([{ backup: BACKUP, db: DB }]);
    expect(s.dirLock.acquired).toEqual([`${ROOT}/deploy.lock`, `${MAC_DATA_DIR}/instance.lock`]);
    expect(s.lines.slice(-2)).toEqual([`[rollback] OK release=${PREV} from=${CUR} db=restored`, `[rollback] backup=${SAFETY}`]);
  });

  it("bản trước không lên: quay lại bản đang chạy, giữ deploy.json", async () => {
    const s = setup({ broken: new Set([PREV]) });
    expect(await s.run()).toBe(1);
    expect(s.lines.at(-1)).toBe("[rollback] FAIL step=start reason=start_timeout revert=ok");
    expect(s.files.readText(`${ROOT}/current.txt`)).toBe(CUR);
    expect(s.files.exists(`${ROOT}/deploy.json`)).toBe(true);
  });

  it("node đã ghi không còn: node_missing, exit 2, app vẫn chạy (AC-1b)", async () => {
    const s = setup();
    s.files.files.delete(MAC_CONFIG.nodePath);
    expect(await s.run(false)).toBe(2);
    expect(s.lines).toEqual(["[rollback] FAIL node_missing"]);
    expect(s.confirm.questions).toEqual([]);
    expect(s.log.some((l) => /^(write|remove|task\.)/.test(l))).toBe(false);
  });
});
