import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { shouldPackSource } from "../../domain/pack-source.ts";
import { fastKey, sha256, tree } from "../../testing/move-package-fixture.ts";
import type { ProcessOutcome, RunProcess } from "../run-process.ts";
import { NodeMovePackageBuilder, windowsTarPath } from "./node-move-package-builder.ts";

const NAME = "bridge-tools-move-20270102-030405";
let base: string;
let root: string;
let release: string;
let downloads: string;
const write = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
beforeEach(() => {
  base = fs.mkdtempSync(path.join(tmpdir(), "bt gói "));
  root = path.join(base, "cai");
  release = path.join(root, "releases", "20261224-101500");
  downloads = path.join(base, "Tải về");
  fs.mkdirSync(downloads);
  for (const file of ["package.json", "apps/app/src/main.ts", "node_modules/x/index.js", "apps/app/node_modules/y.js", ".env", "config/claude-cli.local.json", "config/claude-cli.example.json", "docs/x.md"]) write(path.join(release, file), file);
  write(path.join(release, "scripts/service/setup-mac.sh"), "#!/bin/sh\r\necho xin chào\r\n");
});
afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

const make = (options: Partial<ConstructorParameters<typeof NodeMovePackageBuilder>[0]> = {}) => new NodeMovePackageBuilder({ tar: "tar", deriveKey: fastKey, ...options });
const go = () => {};
const HEADER = { name: NAME, createdAt: "2027-01-02T03:04:05.000Z", appVersion: "20261224-101500", commit: null };

describe.skipIf(process.platform === "win32")("NodeMovePackageBuilder (183)", () => {
  it("listSource: chỉ file được phép, không đi theo liên kết ra ngoài", () => {
    write(path.join(base, "ngoai", "bi-mat.txt"), "x");
    fs.symlinkSync(path.join(base, "ngoai"), path.join(release, "apps", "lien-ket"));
    fs.symlinkSync(path.join(base, "ngoai", "bi-mat.txt"), path.join(release, "apps", "lien-ket.txt"));
    expect([...make().listSource(release, shouldPackSource)].sort()).toEqual(["apps/app/src/main.ts", "config/claude-cli.example.json", "package.json", "scripts/service/setup-mac.sh"]);
  });

  it("copySource: mã nguồn vào source/, setup-mac.sh ở gốc luôn xuống dòng LF", () => {
    const dir = make().copySource(root, NAME, release, ["package.json", "apps/app/src/main.ts"]);
    expect(dir).toBe(path.join(root, "pack-tmp", NAME));
    expect(tree(dir)).toEqual(["setup-mac.sh", "source/apps/app/src/main.ts", "source/package.json"]);
    expect(fs.readFileSync(path.join(dir, "setup-mac.sh"), "utf8")).toBe("#!/bin/sh\necho xin chào\n");
  });

  it("publish: tar chỉ nhận tên tương đối; file ở Downloads đúng SHA-256, mọi thứ dưới một thư mục cùng tên", async () => {
    const builder = make();
    const dir = builder.copySource(root, NAME, release, ["package.json"]);
    const published = await builder.publish(dir, downloads, go);
    expect(published).toEqual({ file: path.join(downloads, `${NAME}.tar.gz`), size: fs.statSync(published.file).size, sha256: sha256(published.file) });
    expect(fs.readdirSync(downloads)).toEqual([`${NAME}.tar.gz`]);
    const entries = execFileSync("tar", ["-tzf", published.file], { encoding: "utf8" }).trim().split("\n");
    expect(entries.every((e) => e.startsWith(`${NAME}/`))).toBe(true);
    builder.removeLeftovers(root, downloads);
    expect(fs.existsSync(path.join(root, "pack-tmp"))).toBe(false);
    expect(fs.readdirSync(downloads)).toEqual([`${NAME}.tar.gz`]);
  });

  it("Downloads ở ổ khác: chép rồi kiểm lại; bản chép sai thì không có file mang tên hoàn chỉnh", async () => {
    // Chỉ lần chuyển từ thư mục cài sang Downloads là khác ổ.
    const exdev = (then?: () => void) => (from: string, to: string) => {
      if (from.endsWith(".partial")) return fs.renameSync(from, to);
      then?.();
      throw Object.assign(new Error("EXDEV"), { code: "EXDEV" });
    };
    const ok = make({ rename: exdev() });
    const published = await ok.publish(ok.copySource(root, NAME, release, ["package.json"]), downloads, go);
    expect(sha256(published.file)).toBe(published.sha256);
    fs.rmSync(published.file);
    ok.removeLeftovers(root, downloads);

    const archive = path.join(root, "pack-tmp", `${NAME}.tar.gz`);
    const bad = make({ rename: exdev(() => fs.appendFileSync(archive, "x")) });
    await expect(bad.publish(bad.copySource(root, NAME, release, ["package.json"]), downloads, go)).rejects.toMatchObject({ code: "copy_mismatch" });
    expect(fs.readdirSync(downloads)).toEqual([`${NAME}.tar.gz.partial`]);
  });

  it.each<[string, ProcessOutcome]>([
    ["tar_exit_1", { code: 1, stdout: "", stderr: `không ghi được ${NAME}` }],
    ["tar_not_found", { code: null, stdout: "", stderr: "", failure: "not_found" }],
  ])("tar hỏng → %s, Downloads trống", async (code, outcome) => {
    const calls: unknown[] = [];
    const run: RunProcess = async (exe, args, options) => (calls.push([exe, args, options?.cwd]), outcome);
    const builder = make({ run });
    const dir = builder.copySource(root, NAME, release, ["package.json"]);
    await expect(builder.publish(dir, downloads, go)).rejects.toMatchObject({ code, message: code });
    expect(calls).toEqual([["tar", ["-czf", `${NAME}.tar.gz`, NAME], path.join(root, "pack-tmp")]]);
    expect(fs.readdirSync(downloads)).toEqual([]);
  });

  it("file vừa tạo bị giữ trong giây lát (EPERM): thử lại rồi xong", async () => {
    let held = 2;
    const builder = make({
      rename: (from, to) => {
        if (held-- > 0) throw Object.assign(new Error("EPERM"), { code: "EPERM" });
        fs.renameSync(from, to);
      },
    });
    const published = await builder.publish(builder.copySource(root, NAME, release, ["package.json"]), downloads, go);
    expect(fs.readdirSync(downloads)).toEqual([path.basename(published.file)]);
  });

  it.each([1, 2])("bị dừng ở điểm kiểm thứ %i: chưa có file mang tên hoàn chỉnh", async (at) => {
    let n = 0;
    const builder = make();
    const stop = () => {
      if (++n === at) throw new Error("dừng");
    };
    await expect(builder.publish(builder.copySource(root, NAME, release, ["package.json"]), downloads, stop)).rejects.toThrow("dừng");
    expect(fs.readdirSync(downloads).filter((f) => f.endsWith(".tar.gz"))).toEqual([]);
    builder.removeLeftovers(root, downloads);
    expect(fs.readdirSync(downloads)).toEqual([]);
  });

  it("removeLeftovers: chỉ xoá file dở của gói chuyển máy", () => {
    write(path.join(root, "pack-tmp", NAME, "x"), "");
    for (const name of [`${NAME}.tar.gz.partial`, `${NAME}.tar.gz`, "khac.tar.gz.partial", "bridge-tools-move-cua-toi.tar.gz.partial"]) write(path.join(downloads, name), "");
    make().removeLeftovers(root, downloads);
    expect(fs.readdirSync(downloads).sort()).toEqual([`${NAME}.tar.gz`, "bridge-tools-move-cua-toi.tar.gz.partial", "khac.tar.gz.partial"]);
    expect(fs.readdirSync(root)).toEqual(["releases"]);
    expect(() => make().removeLeftovers(root, path.join(base, "khong-co"))).not.toThrow();
  });

  it("seal: log không đọc được thì bỏ và trả tên; file bắt buộc không đọc được thì hỏng", async () => {
    const file = path.join(base, "f");
    write(file, "x");
    const required = ["origin.json", "app.db", "config.json", "service.json"].map((name) => ({ name, file }));
    const gone = path.join(base, "mat");
    const builder = make();
    const dir = builder.copySource(root, NAME, release, []);
    expect(await builder.seal({ packageDir: dir, header: HEADER, passphrase: "p", parts: [...required, { name: "app-log.app.log", file, optional: true }, { name: "app-log.app.1.log", file: gone, optional: true }] })).toEqual(["app-log.app.1.log"]);
    expect(JSON.stringify(JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8")))).not.toContain("app.1.log");
    builder.removeLeftovers(root, downloads);
    const again = builder.copySource(root, NAME, release, []);
    await expect(builder.seal({ packageDir: again, header: HEADER, passphrase: "p", parts: [...required.slice(1), { name: "origin.json", file: gone }] })).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("tar của Windows lấy từ System32, không theo PATH", () => {
    expect(windowsTarPath({ SystemRoot: "D:\\Win", PATH: "C:\\Git\\usr\\bin" })).toBe("D:\\Win\\System32\\tar.exe");
  });
});

describe.skipIf(process.platform === "win32")("SignalInterruptGuard (183)", () => {
  it("Ctrl+C trong lúc giữ thì chỉ ghi nhận; nhả rồi thì Ctrl+C lại dừng lệnh", { timeout: 20_000 }, async () => {
    const module = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "signal-interrupt-guard.ts");
    const code = `
      const { SignalInterruptGuard } = await import(${JSON.stringify(module)});
      const hold = new SignalInterruptGuard().hold();
      console.log("giu " + hold.interrupted());
      const timer = setInterval(() => { if (hold.interrupted()) { clearInterval(timer); hold.release(); console.log("nhan"); setInterval(() => {}, 1000); } }, 10);`;
    const child = spawn(process.execPath, ["--import", "tsx", "--input-type=module", "-e", code], { stdio: ["ignore", "pipe", "inherit"] });
    const exited = new Promise((resolve) => child.once("exit", (_code, signal) => resolve(signal)));
    const seen: string[] = [];
    try {
      for await (const chunk of child.stdout.setEncoding("utf8")) {
        seen.push(...String(chunk).trim().split("\n"));
        child.kill("SIGINT");
        if (seen.includes("nhan")) break;
      }
      expect(seen).toEqual(["giu false", "nhan"]);
      expect(await exited).toBe("SIGINT");
    } finally {
      child.kill("SIGKILL");
    }
  });
});
