import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { shouldCopyToRelease } from "../domain/release-copy-filter.ts";
import { NodeInstallFiles } from "./node-install-files.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});
const tmp = () => {
  const d = fs.mkdtempSync(path.join(tmpdir(), "install-files-"));
  dirs.push(d);
  return d;
};

describe("NodeInstallFiles", () => {
  it("copyTree áp bộ lọc của release, giữ config local", () => {
    const src = tmp();
    const dst = path.join(tmp(), "rel");
    for (const f of ["package.json", "config/claude-cli.local.json", "node_modules/x/i.js", "apps/app/web/dist/index.html", "apps/app/web/src/a.ts", "app.db", ".git/HEAD"]) {
      fs.mkdirSync(path.dirname(path.join(src, f)), { recursive: true });
      fs.writeFileSync(path.join(src, f), "x");
    }
    new NodeInstallFiles().copyTree(src, dst, shouldCopyToRelease);
    const listing = (d: string, base = ""): string[] =>
      fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? listing(path.join(d, e.name), `${base}${e.name}/`) : [`${base}${e.name}`]));
    expect(listing(dst).sort()).toEqual(["apps/app/web/src/a.ts", "config/claude-cli.local.json", "package.json"]);
  });

  it("ghi/đọc/tồn tại/liệt kê/xoá; readText ném ENOENT, readTextOrNull trả null", () => {
    const root = tmp();
    const files = new NodeInstallFiles();
    const file = path.join(root, "a", "b.txt");
    files.writeText(file, "xin chào");
    expect(files.readText(file)).toBe("xin chào");
    expect(files.exists(file)).toBe(true);
    expect(files.listDir(path.join(root, "a"))).toEqual(["b.txt"]);
    expect(files.listDir(path.join(root, "none"))).toEqual([]);
    expect(files.readTextOrNull(path.join(root, "none"))).toBeNull();
    expect(() => files.readText(path.join(root, "none"))).toThrow(expect.objectContaining({ code: "ENOENT" }));
    files.removeTree(path.join(root, "a"));
    expect(files.exists(file)).toBe(false);
    files.removeTree(path.join(root, "a"));
  });

  it("stat, copyFile, removeFile", () => {
    const d = tmp();
    const files = new NodeInstallFiles();
    const a = path.join(d, "a.txt");
    expect(files.stat(a)).toBeNull();
    files.writeText(a, "xin chào");
    expect(files.stat(a)).toMatchObject({ isFile: true, size: Buffer.byteLength("xin chào") });
    expect(files.stat(d)?.isFile).toBe(false);
    files.copyFile(a, path.join(d, "sub", "b.txt"));
    expect(files.readText(path.join(d, "sub", "b.txt"))).toBe("xin chào");
    files.removeFile(a);
    files.removeFile(a);
    expect(files.exists(a)).toBe(false);
  });
});
