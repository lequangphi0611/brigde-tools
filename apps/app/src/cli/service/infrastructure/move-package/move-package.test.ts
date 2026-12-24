import { createHash } from "node:crypto";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { MoveManifest } from "../../domain/move-package.ts";
import { MovePackageCorruptError } from "../../move-package.port.ts";
import { NodeMovePackageReader } from "./node-move-package-reader.ts";
import { sealedPartFile, writeMovePackage, type MovePartSource } from "./move-package-writer.ts";
import type { DeriveKey } from "./sealed-file.ts";

/** Suy khoá nhanh cho test; ca dùng scrypt thật ở riêng một test. */
const fastKey: DeriveKey = async (passphrase, salt) => createHash("sha256").update(salt).update(passphrase.normalize("NFC")).digest();
const PASSPHRASE = "mật khẩu gói thử nghiệm";
const HEADER = { name: "bridge-tools-move-20270102-030405", createdAt: "2027-01-02T03:04:05.000Z", appVersion: "20261224-101500", commit: null };
const TEXTS: Readonly<Record<string, string>> = {
  "origin.json": '{"masterKeyId":null,"networkEnv":[]}',
  "config.json": '{"ghHost":"ghes.congty.example","lan":{"hosts":["MAY-CU"]}}',
  "service.json": '{"env":{"GH_HOST":"ghes.congty.example"}}',
  "claude-cli.json": '{"env":{"ANTHROPIC_AUTH_TOKEN":"sk-gai-san"}}',
};

let base: string;
beforeEach(() => void (base = fs.mkdtempSync(path.join(tmpdir(), "bt-goi-"))));
afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

async function makePackage(name = "goi"): Promise<{ dir: string; manifest: MoveManifest }> {
  const dir = path.join(base, name);
  fs.mkdirSync(dir);
  const db = path.join(base, `${name}-app.db`);
  fs.writeFileSync(db, "SQLite: tên project BÍ-MẬT-42");
  const log = path.join(base, `${name}-app.log`);
  fs.writeFileSync(log, "[poll] OK dòng log gài sẵn\n");
  const empty = path.join(base, `${name}-empty.log`);
  fs.writeFileSync(empty, "");
  const parts: MovePartSource[] = [
    ...Object.entries(TEXTS).map(([part, text]) => ({ name: part, text })),
    { name: "app.db", file: db },
    { name: "app-log.app.log", file: log },
    { name: "service-log.launchd.log", file: empty },
  ];
  const manifest = await writeMovePackage({ packageDir: dir, header: HEADER, passphrase: PASSPHRASE, parts, deriveKey: fastKey });
  return { dir, manifest };
}
const reader = new NodeMovePackageReader(fastKey);
const unlock = async (dir: string, passphrase = PASSPHRASE) => (await reader.open(dir)!.unlock(passphrase))!;
/** Sửa một byte ở vị trí `at` (âm = tính từ cuối). */
function flip(file: string, at: number): void {
  const bytes = fs.readFileSync(file);
  bytes[at < 0 ? bytes.length + at : at]! ^= 1;
  fs.writeFileSync(file, bytes);
}

describe("gói chuyển máy: khứ hồi (180, AC-4, AC-5)", () => {
  it("mở lại đúng từng phần, kể cả phần rỗng; file ra quyền 0600", async () => {
    const { dir, manifest } = await makePackage();
    const opened = await unlock(dir);
    expect(opened.manifest).toEqual(manifest);
    for (const [part, text] of Object.entries(TEXTS)) expect(await opened.readText(part)).toBe(text);
    const out = path.join(base, "ra");
    fs.mkdirSync(out);
    for (const [part, text] of [["app.db", "SQLite: tên project BÍ-MẬT-42"], ["app-log.app.log", "[poll] OK dòng log gài sẵn\n"], ["service-log.launchd.log", ""]] as const) {
      const file = path.join(out, part);
      await opened.extract(part, file);
      expect(fs.readFileSync(file, "utf8")).toBe(text);
      if (process.platform !== "win32") expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    }
  });

  it("scrypt thật: mật khẩu có dấu gõ dạng NFD mở được gói tạo bằng dạng NFC", { timeout: 30_000 }, async () => {
    const dir = path.join(base, "that");
    fs.mkdirSync(dir);
    await writeMovePackage({ packageDir: dir, header: HEADER, passphrase: PASSPHRASE.normalize("NFC"), parts: [...Object.entries(TEXTS).map(([name, text]) => ({ name, text })), { name: "app.db", text: "db" }] });
    const locked = new NodeMovePackageReader().open(dir)!;
    expect(PASSPHRASE.normalize("NFD")).not.toBe(PASSPHRASE.normalize("NFC"));
    expect(await (await locked.unlock(PASSPHRASE.normalize("NFD")))!.readText("app.db")).toBe("db");
    expect(await locked.unlock("mat khau goi thu nghiem")).toBeNull();
  });

  it("phần để rõ không có giá trị nhạy cảm nào", async () => {
    const { dir } = await makePackage();
    const all = fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => fs.readFileSync(path.join(e.parentPath, e.name)));
    expect(all.length).toBeGreaterThan(7);
    for (const planted of ["ghes.congty", "MAY-CU", "sk-gai-san", "BÍ-MẬT-42", "dòng log", "GH_HOST", PASSPHRASE]) expect(all.some((bytes) => bytes.includes(planted))).toBe(false);
    expect(Object.keys(JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8")) as object).sort()).toEqual(["appVersion", "commit", "createdAt", "format", "kdf", "name", "packageId", "parts"]);
  });

  it("hai lần niêm phong cùng nội dung cho hai bản mã khác nhau", async () => {
    const [a, b] = [await makePackage("a"), await makePackage("b")];
    expect(fs.readFileSync(sealedPartFile(a.dir, "app.db"))).not.toEqual(fs.readFileSync(sealedPartFile(b.dir, "app.db")));
  });

  it("tên phần lạ: phía ghi từ chối, không ghi gì", async () => {
    const dir = path.join(base, "la");
    fs.mkdirSync(dir);
    await expect(writeMovePackage({ packageDir: dir, header: HEADER, passphrase: PASSPHRASE, parts: [{ name: "../x", text: "" }], deriveKey: fastKey })).rejects.toThrow();
    expect(fs.readdirSync(dir)).toEqual([]);
  });
});

describe("gói chuyển máy: sai mật khẩu, hỏng, bị sửa (180, AC-5)", () => {
  it("sai mật khẩu → null", async () => {
    const { dir } = await makePackage();
    expect(await reader.open(dir)!.unlock("sai")).toBeNull();
  });

  it("không có bản kê → không phải gói", () => {
    expect(reader.open(base)).toBeNull();
  });

  it.each([0, 12, 20, -1, -16])("phần bị sửa một byte ở %i → hỏng, cả đọc thẳng lẫn ghi ra file", async (at) => {
    const { dir } = await makePackage();
    flip(sealedPartFile(dir, "app.db"), at);
    flip(sealedPartFile(dir, "config.json"), at);
    const opened = await unlock(dir);
    await expect(opened.extract("app.db", path.join(base, "x"))).rejects.toBeInstanceOf(MovePackageCorruptError);
    await expect(opened.readText("config.json")).rejects.toBeInstanceOf(MovePackageCorruptError);
  });

  it("bản kê bị sửa mà vẫn đúng dạng → hỏng, dù mật khẩu đúng", async () => {
    const { dir } = await makePackage();
    const file = path.join(dir, "manifest.json");
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("20261224-101500", "20261224-101501"));
    await expect(reader.open(dir)!.unlock(PASSPHRASE)).rejects.toBeInstanceOf(MovePackageCorruptError);
  });

  it("phần bị cắt cụt, dài thêm hoặc mất → hỏng ngay lúc mở, chưa cần mật khẩu", async () => {
    for (const [name, change] of [
      ["cut", (f: string) => fs.truncateSync(f, fs.statSync(f).size - 1)],
      ["dai", (f: string) => fs.appendFileSync(f, "x")],
      ["mat", (f: string) => fs.rmSync(f)],
    ] as const) {
      const { dir } = await makePackage(name);
      change(sealedPartFile(dir, "app.db"));
      expect(() => reader.open(dir)).toThrow(MovePackageCorruptError);
    }
  });

  it("lấy phần của gói khác cùng mật khẩu → hỏng", async () => {
    const [a, b] = [await makePackage("a"), await makePackage("b")];
    fs.copyFileSync(sealedPartFile(b.dir, "app.db"), sealedPartFile(a.dir, "app.db"));
    await expect((await unlock(a.dir)).extract("app.db", path.join(base, "x"))).rejects.toBeInstanceOf(MovePackageCorruptError);
  });

  it("không ghi đè file đã có; lỗi ghi là lỗi hệ thống, không phải gói hỏng", async () => {
    const { dir } = await makePackage();
    const opened = await unlock(dir);
    const file = path.join(base, "co-san");
    fs.writeFileSync(file, "cũ");
    await expect(opened.extract("app.db", file)).rejects.toMatchObject({ code: "EEXIST" });
    expect(fs.readFileSync(file, "utf8")).toBe("cũ");
    await expect(opened.extract("service-log.launchd.log", path.join(base, "khong-co", "x"))).rejects.toMatchObject({ code: "ENOENT" });
  });
});

describe("gói chuyển máy: dữ liệu lớn (180, AC-6)", () => {
  it("256 MiB: nội dung giống hệt, bộ nhớ đệm không tăng theo cỡ file", { timeout: 120_000 }, async () => {
    const size = 256 * 1024 * 1024;
    const dir = path.join(base, "lon");
    fs.mkdirSync(dir);
    const db = path.join(base, "lon.db");
    fs.writeFileSync(db, "đầu");
    fs.truncateSync(db, size - 1);
    fs.appendFileSync(db, "z");
    let peak = 0;
    const before = process.memoryUsage().arrayBuffers;
    const timer = setInterval(() => (peak = Math.max(peak, process.memoryUsage().arrayBuffers - before)), 5);
    const sha = async (file: string) => {
      const hash = createHash("sha256");
      for await (const chunk of fs.createReadStream(file, { highWaterMark: 1024 * 1024 })) hash.update(chunk as Buffer);
      return hash.digest("hex");
    };
    try {
      await writeMovePackage({ packageDir: dir, header: HEADER, passphrase: PASSPHRASE, parts: [...Object.entries(TEXTS).map(([name, text]) => ({ name, text })), { name: "app.db", file: db }], deriveKey: fastKey });
      const out = path.join(base, "ra.db");
      await (await unlock(dir)).extract("app.db", out);
      expect(fs.statSync(out).size).toBe(size);
      expect(await sha(out)).toBe(await sha(db));
    } finally {
      clearInterval(timer);
    }
    expect(peak).toBeGreaterThan(0);
    expect(peak).toBeLessThan(size / 2);
  });
});
