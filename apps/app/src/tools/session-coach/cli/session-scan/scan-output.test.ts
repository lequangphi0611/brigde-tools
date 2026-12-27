import { mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HomeScanOutput, OUTPUT_DIR } from "./scan-output.ts";

const NAME = "samples-wsl-0a1b2c.md";
let home = "";
const at = (...p: string[]): string => path.join(home, OUTPUT_DIR, ...p);

beforeEach(async () => void (home = await mkdtemp(path.join(tmpdir(), "scan-output-"))));
afterEach(() => rm(home, { recursive: true, force: true }));

describe("HomeScanOutput (201 AC-10, AC-11)", () => {
  it("ghi, ghi đè; chỉ chủ file đọc được", async () => {
    const o = new HomeScanOutput(home);
    await o.write(NAME, "một");
    await o.write(NAME, "hai");
    expect(await readFile(at(NAME), "utf8")).toBe("hai");
    if (process.platform !== "win32") expect([(await stat(at(NAME))).mode & 0o777, (await stat(at())).mode & 0o777]).toEqual([0o600, 0o700]);
  });

  it("tên có sẵn là liên kết thì không ghi vào đích", async () => {
    await writeFile(path.join(home, "dich"), "nguyên");
    await mkdir(at());
    await symlink(path.join(home, "dich"), at(NAME));
    await new HomeScanOutput(home).write(NAME, "mới");
    expect([await readFile(path.join(home, "dich"), "utf8"), await readFile(at(NAME), "utf8")]).toEqual(["nguyên", "mới"]);
  });

  it("thư mục là liên kết thì không ghi, không xoá", async () => {
    await mkdir(path.join(home, "khac"));
    await writeFile(path.join(home, "khac", NAME), "x");
    await symlink(path.join(home, "khac"), at());
    await expect(new HomeScanOutput(home).write(NAME, "y")).rejects.toThrow();
    await expect(new HomeScanOutput(home).clear()).rejects.toThrow();
    expect(await readFile(path.join(home, "khac", NAME), "utf8")).toBe("x");
  });

  it("chỉ xoá file của lệnh; hết thì xoá cả thư mục; không có gì thì 0", async () => {
    const o = new HomeScanOutput(home);
    expect(await o.clear()).toBe(0);
    await o.write(NAME, "x");
    await o.write("samples-wsl-0a1b2c-20261227T031000.md", "x");
    await o.write("signals-windows-0a1b2c.json", "x");
    await writeFile(at("ghi-chu.md"), "của user");
    expect(await o.clear()).toBe(3);
    expect(await readdir(at())).toEqual(["ghi-chu.md"]);
    await rm(at("ghi-chu.md"));
    expect(await o.clear()).toBe(0);
    await expect(stat(at())).rejects.toThrow();
  });

  it("tên lạ bị từ chối", async () => {
    await expect(new HomeScanOutput(home).write("../x.md", "x")).rejects.toThrow();
  });
});
