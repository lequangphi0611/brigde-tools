import { describe, expect, it } from "vitest";
import { DeployService, type DeployEnvironment, type DeployRequest } from "./deploy-service.ts";
import { TaskSchedulerError } from "./task-scheduler.port.ts";
import { makeFakes, ROOT, simulateApp } from "./testing/setup.ts";

const DOWNLOADS = "C:\\Users\\u\\Downloads";
const DATA_DIR = "C:\\Users\\u\\AppData\\Local\\gh-issue-translator";
const ZIP = `${DOWNLOADS}\\brigde-tools-main (1).zip`;
const NOW = "2026-12-04T03:00:00Z";
const NEW_ID = "20261204-030000";
const OLD_ID = "20261203-101500";
const NEW_RELEASE = `${ROOT}\\releases\\${NEW_ID}`;
const MIG = "apps/app/src/shared/infrastructure/sqlite/migrations";
const ZIP_ENTRIES = [
  "brigde-tools-0123abc/",
  ...["package.json", "pnpm-lock.yaml", "apps/app/src/main.ts", "apps/app/src/cli/service/main.ts", "scripts/service/launcher.mjs", `${MIG}/0001-a.sql`, `${MIG}/0002-b.sql`].map((e) => `brigde-tools-0123abc/${e}`),
];

const ENV: DeployEnvironment = {
  platform: "win32",
  env: { LOCALAPPDATA: "C:\\Users\\u\\AppData\\Local" },
  homedir: "C:\\Users\\u",
  tzOffsetMinutes: 420,
};

function setup() {
  const f = makeFakes({ installed: true });
  f.clock.set(NOW);
  const lines: string[] = [];
  f.files.dirs.add(DATA_DIR);
  f.files.seed(ZIP, "zipdata");
  f.files.setMtime(ZIP, "2026-12-04T04:00:00Z");
  f.zip.listings.set(ZIP, { ok: true, entries: ZIP_ENTRIES });
  f.zip.hashes.set(ZIP, "SHA-NEW");
  f.zip.extractFiles.set(ZIP, { "package.json": "{}", "scripts\\service\\launcher.mjs": "// new launcher" });
  f.files.seed(`${ROOT}\\releases\\${OLD_ID}\\config\\claude-cli.local.json`, "{}");
  f.files.seed(`${ROOT}\\releases\\${OLD_ID}\\config\\x.local.json`, "{}");
  f.files.seed(`${ROOT}\\releases\\${OLD_ID}\\config\\readme.txt`, "");
  f.files.seed(`${DOWNLOADS}\\other.zip`, "");
  f.files.seed(`${ROOT}\\releases\\${OLD_ID}\\scripts\\service\\launcher.mjs`, "// old launcher");
  f.files.seed(`${ROOT}\\launcher.mjs`, "// old launcher");
  f.database.versions.set(`${DATA_DIR}\\app.db`, 2);
  simulateApp(f, { running: true });
  const service = new DeployService({ ...f, out: (l) => lines.push(l) });
  const run = (request: Partial<DeployRequest> = {}, env: Partial<DeployEnvironment> = {}) => service.execute({ yes: true, ...request }, { ...ENV, ...env }, ROOT);
  const wrote = () => f.log.filter((l) => /^(mkdir|copy|write|remove|copyfile|removefile|zip\.extract|pnpm\.|task\.(run|end)|kill:|db\.)/.test(l));
  f.log.length = 0;
  return { ...f, lines, run, wrote };
}

describe("DeployService: tìm zip (AC-1, AC-2)", () => {
  it("tự tìm zip mới nhất trong Downloads", async () => {
    const s = setup();
    s.files.seed(`${DOWNLOADS}\\brigde-tools-old.zip`, "");
    s.files.setMtime(`${DOWNLOADS}\\brigde-tools-old.zip`, "2026-12-01T00:00:00Z");
    s.files.seed(`${DOWNLOADS}\\brigde-tools-main (2).zip.crdownload`, "");
    s.files.setMtime(`${DOWNLOADS}\\brigde-tools-main (2).zip.crdownload`, "2026-12-04T09:00:00Z");
    await s.run();
    expect(s.zip.extracted[0]?.zip).toBe(ZIP);
  });
  it("Downloads không có zip khớp: zip_not_found + dir=", async () => {
    const s = setup();
    s.files.removeFile(ZIP);
    expect(await s.run()).toBe(2);
    expect(s.lines).toEqual(["[deploy] FAIL zip_not_found", `[deploy] dir=${DOWNLOADS}`]);
  });
  it("downloads() null: downloads_not_found", async () => {
    const s = setup();
    s.folders.downloadsDir = null;
    expect(await s.run()).toBe(2);
    expect(s.lines).toEqual(["[deploy] FAIL downloads_not_found"]);
  });
  it("đường dẫn chỉ định: không đọc Downloads, INFO chỉ có tên file, zip= ở dòng riêng", async () => {
    const s = setup();
    const own = "C:\\tmp\\bản mới.zip";
    s.files.seed(own, "x");
    s.files.setMtime(own, "2026-12-04T04:00:00Z");
    s.zip.listings.set(own, { ok: true, entries: ZIP_ENTRIES });
    s.zip.extractFiles.set(own, { "package.json": "{}", "scripts\\service\\launcher.mjs": "// l" });
    s.folders.downloadsDir = null;
    expect(await s.run({ zip: own })).toBe(0);
    expect(s.lines).toContain(`[deploy] zip=${own}`);
    const info = s.lines.find((l) => l.startsWith("[deploy] INFO zip="))!;
    expect(info).toContain('zip="bản mới.zip"');
    expect(info).not.toContain("C:\\tmp");
  });
  it("chỉ định: thiếu file -> zip_not_found; không đuôi .zip hoặc thư mục -> zip_invalid", async () => {
    const s = setup();
    expect(await s.run({ zip: "C:\\none.zip" })).toBe(2);
    expect(s.lines).toEqual(["[deploy] FAIL zip_not_found"]);
    const s2 = setup();
    s2.files.seed("C:\\tmp\\a.txt", "");
    expect(await s2.run({ zip: "C:\\tmp\\a.txt" })).toBe(2);
    expect(s2.lines).toEqual(["[deploy] FAIL zip_invalid"]);
    const s3 = setup();
    s3.files.dirs.add("C:\\tmp\\d.zip");
    expect(await s3.run({ zip: "C:\\tmp\\d.zip" })).toBe(2);
    expect(s3.lines).toEqual(["[deploy] FAIL zip_invalid"]);
  });
  it.each(["bản mới.zip", ".\\bản mới.zip", "..\\x\\a.zip", "\\x\\a.zip", "C:a.zip"])("đường dẫn không tuyệt đối %s -> zip_path_not_absolute (bridge-tools.cmd chạy ở thư mục release)", async (zip) => {
    const s = setup();
    s.files.seed(zip, "");
    expect(await s.run({ zip })).toBe(2);
    expect(s.lines).toEqual(["[deploy] FAIL zip_path_not_absolute"]);
    expect(s.wrote()).toEqual([]);
    expect(s.dirLock.held.size).toBe(0);
  });
});

describe("DeployService: kiểm trước (AC-3, AC-4)", () => {
  const cases: Array<[string, (s: ReturnType<typeof setup>) => void, string, Partial<DeployEnvironment>?]> = [
    ["không phải Windows", () => {}, "[deploy] FAIL unsupported_platform", { platform: "linux" }],
    ["service.json thiếu", (s) => s.files.files.delete(`${ROOT}\\service.json`), "[deploy] FAIL not_installed"],
    ["task missing", (s) => (s.scheduler.state = "missing"), "[deploy] FAIL not_installed"],
    ["current.txt sai", (s) => s.files.files.set(`${ROOT}\\current.txt`, "xx"), "[deploy] FAIL current_invalid"],
    ["release hiện hành thiếu", (s) => s.files.removeTree(`${ROOT}\\releases\\${OLD_ID}`), "[deploy] FAIL current_invalid"],
    ["deploy.lock bận", (s) => s.dirLock.busy.set(`${ROOT}\\deploy.lock`, Infinity), "[deploy] FAIL deploy_in_progress"],
    ["task disabled", (s) => (s.scheduler.state = "disabled"), "[deploy] FAIL task_disabled"],
    ["zip tải dở", (s) => s.zip.listings.set(ZIP, { ok: false, exitCode: 1 }), "[deploy] FAIL zip_corrupt"],
    ["zip sai cấu trúc", (s) => s.zip.listings.set(ZIP, { ok: true, entries: ["a/x", "b/y"] }), "[deploy] FAIL zip_layout"],
    [
      "cùng sha256",
      (s) => s.files.files.set(`${ROOT}\\releases\\${OLD_ID}\\build-info.json`, JSON.stringify({ version: OLD_ID, builtAt: "2026-12-01T00:00:00Z", source: { zip: "a", sha256: "SHA-NEW", downloadedAt: "2026-12-01T00:00:00Z" } })),
      `[deploy] FAIL already_deployed release=${OLD_ID}`,
    ],
    ["schema DB mới hơn zip", (s) => s.database.versions.set(`${DATA_DIR}\\app.db`, 3), "[deploy] FAIL schema_older_than_db"],
    ["app chạy ngoài task", (s) => (s.scheduler.state = "ready"), "[deploy] FAIL running_outside_task port=4317"],
    ["cổng bị chiếm", (s) => s.probe.set("other"), "[deploy] FAIL port_in_use port=4317"],
  ];
  it.each(cases)("%s", async (_name, arrange, expected, env) => {
    const s = setup();
    arrange(s);
    s.log.length = 0;
    expect(await s.run({}, env)).toBe(2);
    expect(s.lines).toEqual([expected]);
    expect(s.wrote()).toEqual([]);
    expect(s.dirLock.held.size).toBe(0);
  });

  it("app.db không có: bỏ qua kiểm schema", async () => {
    const s = setup();
    s.database.versions.delete(`${DATA_DIR}\\app.db`);
    expect(await s.run()).toBe(0);
  });

  it("AC-4: zip cũ hơn: INFO giờ máy rồi FAIL", async () => {
    const s = setup();
    s.files.files.set(`${ROOT}\\releases\\${OLD_ID}\\build-info.json`, JSON.stringify({ version: OLD_ID, builtAt: "2026-12-03T05:10:00Z", source: { zip: "a", sha256: "OLD", downloadedAt: "2026-12-04T04:00:00Z" } }));
    expect(await s.run()).toBe(2);
    expect(s.lines).toEqual(["[deploy] INFO zip_downloaded=2026-12-04 11:00 current_downloaded=2026-12-04 11:00", "[deploy] FAIL zip_older_than_current"]);
  });
  it("AC-4: muộn hơn 1 giây thì qua; bản 020a so với builtAt", async () => {
    const s = setup();
    s.files.files.set(`${ROOT}\\releases\\${OLD_ID}\\build-info.json`, JSON.stringify({ version: OLD_ID, builtAt: "2026-12-04T03:59:59Z" }));
    expect(await s.run()).toBe(0);
  });
  it("AC-4: build-info hỏng: WARN và vẫn tiếp tục", async () => {
    const s = setup();
    s.files.files.set(`${ROOT}\\releases\\${OLD_ID}\\build-info.json`, "{hỏng");
    expect(await s.run()).toBe(0);
    expect(s.lines[0]).toBe("[deploy] WARN current_build_unknown");
  });
});

describe("DeployService: thông tin và xác nhận (AC-6)", () => {
  it("in hai dòng INFO rồi hỏi; y thì tiếp tục", async () => {
    const s = setup();
    s.files.files.set(`${ROOT}\\releases\\${OLD_ID}\\build-info.json`, JSON.stringify({ version: OLD_ID, commit: "abc1234", builtAt: "2026-12-01T00:00:00Z" }));
    s.confirm.answers = [true];
    expect(await s.run({ yes: false })).toBe(0);
    expect(s.lines.slice(0, 2)).toEqual([
      '[deploy] INFO zip="brigde-tools-main (1).zip" downloaded=2026-12-04 11:00 size=0.0 commit=0123abc',
      `[deploy] INFO current=${OLD_ID} commit=abc1234 port=4317`,
    ]);
    expect(s.confirm.questions).toEqual(["Deploy file này? (y/N) "]);
    expect(s.lines[2]).toBe("[deploy] STEP extract");
  });
  it("trả lời không / EOF: CANCEL, exit 0, không ghi gì", async () => {
    const s = setup();
    s.confirm.answers = [false];
    expect(await s.run({ yes: false })).toBe(0);
    expect(s.lines.at(-1)).toBe("[deploy] CANCEL");
    expect(s.wrote()).toEqual([]);
    expect(s.dirLock.held.size).toBe(0);
  });
  it("--yes: vẫn in INFO, không gọi Confirm", async () => {
    const s = setup();
    await s.run({ yes: true });
    expect(s.lines.filter((l) => l.startsWith("[deploy] INFO"))).toHaveLength(2);
    expect(s.confirm.questions).toEqual([]);
  });
});

describe("DeployService: dựng release (AC-7, AC-8, AC-9)", () => {
  it("lần lượt các bước, bản cũ không bị đụng", async () => {
    const s = setup();
    expect(await s.run()).toBe(0);
    expect(s.lines.filter((l) => /STEP (extract|copy_config|write_files|pnpm_)/.test(l))).toEqual(["[deploy] STEP extract", "[deploy] STEP copy_config", "[deploy] STEP write_files", "[deploy] STEP pnpm_install", "[deploy] STEP pnpm_build"]);
    expect(s.zip.extracted).toEqual([{ zip: ZIP, toDir: NEW_RELEASE }]);
    expect(s.files.files.get(`${NEW_RELEASE}\\config\\claude-cli.local.json`)).toBe("{}");
    expect(s.files.files.get(`${NEW_RELEASE}\\config\\x.local.json`)).toBe("{}");
    expect(s.files.files.has(`${NEW_RELEASE}\\config\\readme.txt`)).toBe(false);
    const info = JSON.parse(s.files.files.get(`${NEW_RELEASE}\\build-info.json`)!);
    expect(info).toEqual({ version: NEW_ID, commit: "0123abc", builtAt: "2026-12-04T03:00:00.000Z", source: { zip: "brigde-tools-main (1).zip", sha256: "SHA-NEW", downloadedAt: "2026-12-04T04:00:00.000Z" } });
    expect(s.packages.calls).toEqual([`install:${NEW_RELEASE}`, `build:${NEW_RELEASE}`]);
    expect(s.packages.logFiles).toEqual([`${ROOT}\\logs\\install.log`, `${ROOT}\\logs\\install.log`]);
    // thứ tự: extract < copy < pnpm
    const order = s.log.filter((l) => l.startsWith("zip.extract") || l.startsWith("pnpm."));
    expect(order).toEqual([`zip.extract:${NEW_RELEASE}`, "pnpm.install", "pnpm.build"]);
    // trong suốt các bước dựng (tới hết pnpm.build): app cũ vẫn chạy, current.txt và dataDir không đổi
    const duringBuild = s.log.slice(0, s.log.indexOf("pnpm.build") + 1);
    expect(duringBuild.filter((l) => !l.includes("deploy.lock")).some((l) => /^(task\.|kill:|db\.|lock\.)/.test(l))).toBe(false);
    expect(duringBuild.some((l) => l.includes("current.txt") || l.includes(DATA_DIR))).toBe(false);
  });
  it("release đã tồn tại: FAIL release_exists, không xoá", async () => {
    const s = setup();
    s.files.seed(`${NEW_RELEASE}\\keep.txt`, "k");
    expect(await s.run()).toBe(1);
    expect(s.lines.at(-1)).toBe("[deploy] FAIL step=extract reason=release_exists");
    expect(s.files.files.has(`${NEW_RELEASE}\\keep.txt`)).toBe(true);
    expect(s.zip.extracted).toEqual([]);
  });
  it("AC-8: bản hiện hành không có config local: WARN rồi dựng tiếp", async () => {
    const s = setup();
    s.files.removeFile(`${ROOT}\\releases\\${OLD_ID}\\config\\claude-cli.local.json`);
    s.files.removeFile(`${ROOT}\\releases\\${OLD_ID}\\config\\x.local.json`);
    expect(await s.run()).toBe(0);
    expect(s.lines).toContain("[deploy] WARN claude_config_missing");
    expect(s.packages.calls).toHaveLength(2);
  });
  describe("AC-9: lỗi dựng -> dọn release mới, không đụng gì khác", () => {
    const cases: Array<[string, (s: ReturnType<typeof setup>) => void, string, boolean]> = [
      ["extract", (s) => (s.zip.extractResult = { ok: false, exitCode: 1 }), "[deploy] FAIL step=extract exit=1", false],
      ["copy_config", (s) => s.files.failOn("copyfile:"), "[deploy] FAIL step=copy_config", false],
      ["write_files", (s) => s.files.failOn("build-info.json"), "[deploy] FAIL step=write_files", false],
      ["pnpm_install", (s) => (s.packages.failInstall = { ok: false, exitCode: 9009 }), "[deploy] FAIL step=pnpm_install exit=9009", true],
      ["pnpm_build", (s) => (s.packages.failBuild = { ok: false, exitCode: 1 }), "[deploy] FAIL step=pnpm_build exit=1", true],
    ];
    it.each(cases)("%s", async (_n, arrange, expected, withLog) => {
      const s = setup();
      arrange(s);
      expect(await s.run()).toBe(1);
      expect(s.lines.at(-(withLog ? 2 : 1))).toBe(expected);
      if (withLog) expect(s.lines.at(-1)).toBe(`[deploy] log=${ROOT}\\logs\\install.log`);
      expect([...s.files.files.keys(), ...s.files.dirs].some((p) => p.startsWith(NEW_RELEASE))).toBe(false);
      expect(s.files.files.get(`${ROOT}\\current.txt`)).toBe(`${OLD_ID}\n`);
      expect(s.log.some((l) => l.startsWith("task.end") || l.startsWith("task.run") || l.startsWith("kill:") || l.startsWith("db."))).toBe(false);
      expect(s.dirLock.held.size).toBe(0);
    });
    it("xoá release lỗi: thêm dòng dir=", async () => {
      const s = setup();
      s.packages.failBuild = { ok: false, exitCode: 1 };
      s.files.failOn(`remove:${NEW_RELEASE}`);
      expect(await s.run()).toBe(1);
      const fail = s.lines.findIndex((l) => l.startsWith("[deploy] FAIL step="));
      expect(s.lines[fail + 1]).toBe(`[deploy] dir=${NEW_RELEASE}`);
    });
  });
});

describe("DeployService: lỗi không lường trước", () => {
  it("FAIL unexpected, exit 1, nhả deploy.lock", async () => {
    const s = setup();
    s.packages.install = async () => {
      throw new Error("boom C:\\secret");
    };
    expect(await s.run()).toBe(1);
    expect(s.lines.at(-1)).toBe("[deploy] FAIL unexpected");
    expect(s.lines.join("\n")).not.toContain("secret");
    expect(s.dirLock.held.size).toBe(0);
  });
});

const DB = `${DATA_DIR}\\app.db`;
const BACKUP_NAME = "app-20261204-030000.db";
const BACKUP = `${DATA_DIR}\\backups\\${BACKUP_NAME}`;
const SERVICE_LOG = `${ROOT}\\logs\\service.log`;

describe("DeployService: đổi bản thành công (AC-10)", () => {
  it("đúng thứ tự dừng -> khoá -> sao lưu -> nhả -> ghi file -> chạy -> kiểm phiên bản", async () => {
    const s = setup();
    expect(await s.run()).toBe(0);
    const interesting = s.log.filter((l) => /^(task\.|lock\.|db\.|write:.*(deploy\.json|current\.txt|launcher\.mjs)|probe\.version)/.test(l) && !l.includes("releases\\"));
    expect(interesting).toEqual([
      "lock.acquire:C:\\tools\\bridge-tools\\deploy.lock",
      "task.end:Bridge Tools",
      `lock.acquire:${DATA_DIR}\\instance.lock`,
      `db.snapshot:${BACKUP}`,
      `lock.release:${DATA_DIR}\\instance.lock`,
      `write:${ROOT}\\deploy.json`,
      `write:${ROOT}\\current.txt`,
      `write:${ROOT}\\launcher.mjs`,
      "task.run:Bridge Tools",
      "probe.version",
      "lock.release:C:\\tools\\bridge-tools\\deploy.lock",
    ]);
    expect(s.lines.filter((l) => /STEP (stop|backup|switch|start|health_check)/.test(l))).toEqual(["[deploy] STEP stop", "[deploy] STEP backup", "[deploy] STEP switch", "[deploy] STEP start", "[deploy] STEP health_check"]);
    expect(JSON.parse(s.files.files.get(`${ROOT}\\deploy.json`)!)).toEqual({
      release: NEW_ID,
      previous: OLD_ID,
      deployedAt: "2026-12-04T03:00:00.000Z",
      backup: { file: BACKUP_NAME, takenAt: "2026-12-04T03:00:00.000Z", schemaVersion: 2 },
    });
    expect(s.files.files.get(`${ROOT}\\current.txt`)).toBe(NEW_ID);
    expect(s.files.files.get(`${ROOT}\\launcher.mjs`)).toBe("// new launcher");
    expect(s.lines.slice(-2)).toEqual([`[deploy] OK release=${NEW_ID} previous=${OLD_ID}`, `[deploy] backup=${BACKUP}`]);
  });

  it("chờ hết process app trước khi giữ khoá dataDir", async () => {
    const s = setup();
    s.processes.pids = [42];
    s.processes.killRemoves = true;
    expect(await s.run()).toBe(0);
    const i = (needle: string) => s.log.findIndex((l) => l.includes(needle));
    expect(i("kill:42")).toBeGreaterThan(-1);
    expect(i("kill:42")).toBeLessThan(i("instance.lock"));
  });

  it("khoá dataDir bận ít lần rồi được: thử lại", async () => {
    const s = setup();
    s.dirLock.busy.set(`${DATA_DIR}\\instance.lock`, 3);
    expect(await s.run()).toBe(0);
  });

  it("app không chạy trước deploy: stop là already_stopped, vẫn đổi bản và chạy", async () => {
    const s = setup();
    s.scheduler.state = "ready";
    s.probe.set("none");
    s.probe.version = null;
    expect(await s.run()).toBe(0);
    expect(s.log.some((l) => l.startsWith("task.end"))).toBe(false);
    expect(s.files.files.get(`${ROOT}\\current.txt`)).toBe(NEW_ID);
    expect(s.log).toContain("task.run:Bridge Tools");
  });

  it("app.db không có: bỏ qua sao lưu, deploy.json.backup = null, không có dòng backup=", async () => {
    const s = setup();
    s.database.versions.delete(DB);
    expect(await s.run()).toBe(0);
    expect(s.database.snapshots).toEqual([]);
    expect(JSON.parse(s.files.files.get(`${ROOT}\\deploy.json`)!).backup).toBeNull();
    expect(s.lines.at(-1)).toBe(`[deploy] OK release=${NEW_ID} previous=${OLD_ID}`);
  });
});

describe("DeployService: lỗi trước khi ghi deploy.json (AC-12)", () => {
  const cases: Array<[string, (s: ReturnType<typeof setup>) => void, string]> = [
    [
      "stop timeout",
      (s) => {
        s.scheduler.onEnd = null; // app không tắt
      },
      "[deploy] FAIL step=stop reason=stop_timeout rollback=ok",
    ],
    [
      "process app còn sót",
      (s) => {
        s.processes.pids = [7];
        s.processes.killRemoves = false;
      },
      "[deploy] FAIL step=stop reason=stop_timeout rollback=ok",
    ],
    ["khoá dataDir bận", (s) => s.dirLock.busy.set(`${DATA_DIR}\\instance.lock`, Infinity), "[deploy] FAIL step=stop reason=data_dir_busy rollback=ok"],
    ["snapshot lỗi", (s) => (s.database.snapshotError = "corrupt"), "[deploy] FAIL step=backup reason=corrupt rollback=ok"],
  ];
  it.each(cases)("%s: chạy lại bản cũ, DB và file không đổi", async (_n, arrange, expected) => {
    const s = setup();
    arrange(s);
    expect(await s.run()).toBe(1);
    expect(s.lines.at(-1)).toBe(expected);
    expect(s.files.files.get(`${ROOT}\\current.txt`)).toBe(`${OLD_ID}\n`);
    expect(s.files.files.get(`${ROOT}\\launcher.mjs`)).toBe("// old launcher");
    expect(s.files.files.has(`${ROOT}\\deploy.json`)).toBe(false);
    expect(s.database.restores).toEqual([]);
    expect(s.files.files.has(`${NEW_RELEASE}\\package.json`)).toBe(true);
    expect([...s.dirLock.held]).toEqual([]);
    expect(s.log.at(-2 - 0)).toBeDefined();
    expect(s.log.filter((l) => l.startsWith("task.run"))).toHaveLength(1);
  });
  it("rollback=failed khi bản cũ không lên lại, kèm log=", async () => {
    const s = setup();
    s.database.snapshotError = "write_failed";
    s.scheduler.runError = "0x1";
    expect(await s.run()).toBe(1);
    expect(s.lines.slice(-2)).toEqual(["[deploy] FAIL step=backup reason=write_failed rollback=failed", `[deploy] log=${SERVICE_LOG}`]);
  });
});

describe("DeployService: DB hỏng khi kiểm trước", () => {
  it("db_corrupt, exit 2, chưa dừng/ghi gì", async () => {
    const s = setup();
    s.database.schemaVersion = () => {
      throw new Error("file is not a database C:\\secret");
    };
    expect(await s.run()).toBe(2);
    expect(s.lines.at(-1)).toBe("[deploy] FAIL db_corrupt");
    expect(s.lines.join("\n")).not.toContain("secret");
    expect(s.log.some((l) => l.startsWith("task.end") || l.startsWith("task.run") || l.startsWith("kill:"))).toBe(false);
    expect(s.dirLock.held.size).toBe(0);
  });
});

describe("DeployService: exception khi dừng/sao lưu vẫn chạy lại bản cũ", () => {
  const cases: Array<[string, (s: ReturnType<typeof setup>) => void, string]> = [
    [
      "dirLock ném",
      (s) => {
        const real = s.dirLock.acquire.bind(s.dirLock);
        s.dirLock.acquire = (dir, file) => {
          if (file === "instance.lock") throw new Error("EPERM C:\\secret");
          return real(dir, file);
        };
      },
      "[deploy] FAIL step=stop reason=unexpected rollback=ok",
    ],
    [
      "schemaVersion ném sau khi dừng",
      (s) => {
        const real = s.database.schemaVersion.bind(s.database);
        let n = 0;
        s.database.schemaVersion = (f) => {
          if (++n >= 2) throw new Error("corrupt");
          return real(f);
        };
      },
      "[deploy] FAIL step=backup reason=unexpected rollback=ok",
    ],
    [
      "stopAndWait ném (TaskSchedulerError)",
      (s) => {
        const real = s.scheduler.query.bind(s.scheduler);
        let n = 0;
        s.scheduler.query = async (...a) => {
          if (++n >= 2 && n <= 2) throw new TaskSchedulerError("0x2");
          return real(...a);
        };
      },
      "[deploy] FAIL step=stop reason=unexpected rollback=ok",
    ],
  ];
  it.each(cases)("%s", async (_n, arrange, expected) => {
    const s = setup();
    arrange(s);
    expect(await s.run()).toBe(1);
    expect(s.lines.at(-1)).toBe(expected);
    expect(s.lines.join("\n")).not.toContain("secret");
    expect(s.files.files.get(`${ROOT}\\current.txt`)).toBe(`${OLD_ID}\n`);
    expect(s.files.files.has(`${ROOT}\\deploy.json`)).toBe(false);
    expect([...s.dirLock.held]).toEqual([]);
    expect(s.log.filter((l) => l.startsWith("task.run"))).toHaveLength(1);
  });
});

describe("DeployService: tự rollback (AC-13, AC-14)", () => {
  const revertOrder = (s: ReturnType<typeof setup>) => s.lines.filter((l) => /STEP revert_/.test(l)).map((l) => l.replace("[deploy] STEP ", ""));

  it("bản mới không lên: stop -> khôi phục -> current.txt cũ -> chạy -> kiểm phiên bản, xoá deploy.json và release mới", async () => {
    const s = setup();
    simulateApp(s, { broken: new Set([NEW_ID]), running: true });
    expect(await s.run()).toBe(1);
    expect(revertOrder(s)).toEqual(["revert_stop", "revert_restore", "revert_switch", "revert_start", "revert_health_check"]);
    expect(s.lines.slice(-2)).toEqual(["[deploy] FAIL step=start reason=start_timeout rollback=ok", `[deploy] log=${SERVICE_LOG}`]);
    expect(s.database.restores).toEqual([{ backup: BACKUP, db: DB }]);
    expect(s.files.files.get(`${ROOT}\\current.txt`)).toBe(OLD_ID);
    expect(s.files.files.get(`${ROOT}\\launcher.mjs`)).toBe("// old launcher");
    expect(s.files.files.has(`${ROOT}\\deploy.json`)).toBe(false);
    expect([...s.files.files.keys()].some((k) => k.startsWith(NEW_RELEASE))).toBe(false);
    // khoá dataDir chỉ giữ quanh restore và nhả trước khi chạy lại task
    const log = s.log;
    expect(log.indexOf(`lock.release:${DATA_DIR}\\instance.lock`, log.indexOf(`db.restore:${BACKUP}`))).toBeLessThan(log.lastIndexOf("task.run:Bridge Tools"));
    expect(s.probe.version).toBe(OLD_ID);
    expect([...s.dirLock.held]).toEqual([]);
  });

  it("health check: buildVersion khác id mới", async () => {
    const s = setup();
    const base = s.scheduler.onRun!;
    s.scheduler.onRun = (n) => {
      base(n);
      if (s.files.files.get(`${ROOT}\\current.txt`) === NEW_ID) s.probe.version = "20260101-000000";
    };
    expect(await s.run()).toBe(1);
    expect(s.lines.at(-2)).toBe("[deploy] FAIL step=health_check reason=version_mismatch rollback=ok");
  });

  it("TaskScheduler.run ném ở lần đầu: step=start code=<mã>", async () => {
    const s = setup();
    const realRun = s.scheduler.run.bind(s.scheduler);
    let first = true;
    s.scheduler.run = async (name: string) => {
      if (first) {
        first = false;
        throw new TaskSchedulerError("0x80070005");
      }
      return realRun(name);
    };
    expect(await s.run()).toBe(1);
    expect(s.lines.at(-2)).toBe("[deploy] FAIL step=start code=0x80070005 rollback=ok");
  });

  it("ghi current.txt lỗi: step=switch, tự rollback", async () => {
    const s = setup();
    const realWrite = s.files.writeText.bind(s.files);
    let failed = false;
    s.files.writeText = (file: string, content: string) => {
      if (!failed && file === `${ROOT}\\current.txt`) {
        failed = true;
        throw new Error("EACCES");
      }
      realWrite(file, content);
    };
    expect(await s.run()).toBe(1);
    expect(s.lines.at(-2)).toBe("[deploy] FAIL step=switch rollback=ok");
    expect(s.database.restores).toHaveLength(1);
    expect(s.files.files.get(`${ROOT}\\current.txt`)).toBe(OLD_ID);
  });

  it("không có app.db lúc deploy: bỏ qua khôi phục, xoá app.db do bản mới tạo", async () => {
    const s = setup();
    s.database.versions.delete(DB);
    s.files.seed(DB, "x");
    s.files.seed(`${DB}-wal`, "x");
    s.files.seed(`${DB}-shm`, "x");
    simulateApp(s, { broken: new Set([NEW_ID]), running: true });
    expect(await s.run()).toBe(1);
    expect(s.database.restores).toEqual([]);
    for (const f of [DB, `${DB}-wal`, `${DB}-shm`]) expect(s.files.files.has(f)).toBe(false);
  });

  it("AC-14: bản cũ cũng không lên: dừng, giữ deploy.json, release mới và bản sao", async () => {
    const s = setup();
    simulateApp(s, { broken: new Set([NEW_ID, OLD_ID]), running: true });
    expect(await s.run()).toBe(1);
    expect(s.lines.slice(-3)).toEqual([
      "[deploy] FAIL step=start reason=start_timeout rollback=failed at=revert_start",
      `[deploy] backup=${BACKUP}`,
      `[deploy] log=${SERVICE_LOG}`,
    ]);
    expect(s.files.files.has(`${ROOT}\\deploy.json`)).toBe(true);
    expect(s.files.files.has(`${NEW_RELEASE}\\package.json`)).toBe(true);
    expect([...s.dirLock.held]).toEqual([]);
  });

  it("AC-14: khôi phục DB lỗi: at=revert_restore, không đổi current.txt về bản cũ", async () => {
    const s = setup();
    simulateApp(s, { broken: new Set([NEW_ID]), running: true });
    s.database.restoreError = "write_failed";
    expect(await s.run()).toBe(1);
    expect(s.lines.find((l) => l.includes("rollback=failed"))).toBe("[deploy] FAIL step=start reason=start_timeout rollback=failed at=revert_restore");
    expect(s.files.files.get(`${ROOT}\\current.txt`)).toBe(NEW_ID);
    expect(s.files.files.has(`${ROOT}\\deploy.json`)).toBe(true);
    expect([...s.dirLock.held]).toEqual([]);
  });

  it("AC-14: dừng app lỗi lúc revert: at=revert_stop", async () => {
    const s = setup();
    simulateApp(s, { broken: new Set([NEW_ID]), running: true });
    const base = s.scheduler.onRun!;
    s.scheduler.onRun = (n) => {
      base(n);
      // bản mới "lên" một nửa rồi treo: cổng trả lời app và không tắt khi end
      s.probe.set("app");
      s.probe.version = "khác";
      s.scheduler.onEnd = null;
    };
    expect(await s.run()).toBe(1);
    expect(s.lines.find((l) => l.includes("rollback=failed"))).toBe("[deploy] FAIL step=health_check reason=version_mismatch rollback=failed at=revert_stop");
  });
});

describe("DeployService: lỗi bất ngờ lúc dừng app khi tự rollback (orchestrator, sau review)", () => {
  it("stopAndWait ném lúc revert → rollback=failed at=revert_stop, không FAIL unexpected", async () => {
    const s = setup();
    simulateApp(s, { broken: new Set([NEW_ID]), running: true });
    const base = s.scheduler.onRun!;
    s.scheduler.onRun = (n) => {
      base(n);
      if (s.files.files.get(`${ROOT}\\current.txt`) === NEW_ID) {
        s.scheduler.query = async () => {
          throw new TaskSchedulerError("0x2");
        };
      }
    };
    expect(await s.run()).toBe(1);
    const fail = s.lines.find((l) => l.includes("rollback=failed"));
    expect(fail).toMatch(/at=revert_stop$/);
    expect(s.lines.join("\n")).not.toContain("FAIL unexpected");
    expect([...s.dirLock.held]).toEqual([]);
  });
});

describe("DeployService: dọn và lối tắt (AC-15, AC-16)", () => {
  it("giữ 3 bản và 3 bản sao DB + file được tham chiếu, không đụng mục lạ", async () => {
    const s = setup();
    for (const id of ["20261201-000000", "20261202-000000"]) s.files.seed(`${ROOT}\\releases\\${id}\\package.json`, "{}");
    s.files.dirs.add(`${ROOT}\\releases\\tmp-x`);
    for (const n of ["app-20261101-000000.db", "app-20261102-000000.db", "app-20261103-000000.db", "app-20261104-000000.db"]) s.files.seed(`${DATA_DIR}\\backups\\${n}`, "b");
    s.files.seed(`${DATA_DIR}\\backups\\notes.txt`, "n");
    expect(await s.run()).toBe(0);
    expect([...s.files.files.keys()].some((k) => k.startsWith(`${ROOT}\\releases\\20261201-000000`))).toBe(false);
    expect(s.files.files.has(`${ROOT}\\releases\\20261202-000000\\package.json`)).toBe(true);
    expect(s.files.files.has(`${ROOT}\\releases\\${OLD_ID}\\build-info.json`)).toBe(true);
    expect(s.files.files.has(`${NEW_RELEASE}\\package.json`)).toBe(true);
    expect(s.files.dirs.has(`${ROOT}\\releases\\tmp-x`)).toBe(true);
    const backups = [...s.files.files.keys()].filter((k) => k.startsWith(`${DATA_DIR}\\backups\\`)).map((k) => k.split("\\").pop());
    expect(backups).toContain("notes.txt");
    expect(backups).not.toContain("app-20261101-000000.db");
    expect(backups).toContain("app-20261104-000000.db");
    expect(s.lines.some((l) => l.includes("prune_failed"))).toBe(false);
  });
  it("xoá lỗi: một dòng WARN prune_failed rồi OK như thường", async () => {
    const s = setup();
    s.files.seed(`${ROOT}\\releases\\20261201-000000\\package.json`, "{}");
    s.files.seed(`${ROOT}\\releases\\20261202-000000\\package.json`, "{}");
    s.files.failOn("remove:C:\\tools\\bridge-tools\\releases\\20261201-000000");
    expect(await s.run()).toBe(0);
    expect(s.lines.filter((l) => l.includes("prune_failed"))).toEqual(["[deploy] WARN prune_failed"]);
    expect(s.lines.some((l) => l.startsWith(`[deploy] OK release=${NEW_ID}`))).toBe(true);
  });
  it("ghi lối tắt Desktop; Desktop null hoặc ghi lỗi: WARN, vẫn OK", async () => {
    const s = setup();
    await s.run();
    expect(s.files.files.get("C:\\Users\\u\\Desktop\\Deploy Bridge Tools.cmd")).toContain('call "C:\\tools\\bridge-tools\\bridge-tools.cmd" deploy');
    const s2 = setup();
    s2.folders.desktopDir = null;
    expect(await s2.run()).toBe(0);
    expect(s2.lines).toContain("[deploy] WARN desktop_shortcut_failed");
    const s3 = setup();
    s3.files.failOn("Deploy Bridge Tools.cmd");
    expect(await s3.run()).toBe(0);
    expect(s3.lines).toContain("[deploy] WARN desktop_shortcut_failed");
  });
});
