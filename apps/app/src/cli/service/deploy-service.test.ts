import { describe, expect, it } from "vitest";
import { DeployService, type DeployEnvironment, type DeployRequest } from "./deploy-service.ts";
import { makeFakes, ROOT } from "./testing/setup.ts";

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
  f.scheduler.state = "running";
  f.probe.set("app");
  f.database.versions.set(`${DATA_DIR}\\app.db`, 2);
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
    s.zip.extractFiles.set(own, { "package.json": "{}" });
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
    expect(s.lines.filter((l) => l.includes("STEP"))).toEqual(["[deploy] STEP extract", "[deploy] STEP copy_config", "[deploy] STEP write_files", "[deploy] STEP pnpm_install", "[deploy] STEP pnpm_build"]);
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
    expect(s.log.some((l) => l.startsWith("task.end") || l.startsWith("task.run") || l.startsWith("kill:"))).toBe(false);
    expect(s.files.files.get(`${ROOT}\\current.txt`)).toBe(`${OLD_ID}\n`);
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
      expect(s.lines).toContain(`[deploy] dir=${NEW_RELEASE}`);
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
