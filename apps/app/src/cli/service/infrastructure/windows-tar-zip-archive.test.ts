import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import type { RunProcess } from "./run-process.ts";
import { WindowsTarZipArchive } from "./windows-tar-zip-archive.ts";

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), "testing", "fake-tar.mjs");
const dirs: string[] = [];
const tmp = () => {
  const d = mkdtempSync(path.join(tmpdir(), "fake-tar-"));
  dirs.push(d);
  return d;
};
afterEach(() => {
  for (const k of ["FAKE_TAR_RECORD", "FAKE_TAR_STDOUT", "FAKE_TAR_STDERR", "FAKE_TAR_EXIT"]) delete process.env[k];
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function stubbed(code: number | null, stdout = "") {
  const calls: Array<{ exe: string; args: readonly string[] }> = [];
  const run: RunProcess = async (exe, args) => {
    calls.push({ exe, args });
    return { code, stdout, stderr: "SECRET C:\\path" };
  };
  return { calls, zip: new WindowsTarZipArchive({ systemRoot: "C:\\Windows", run }) };
}

describe("WindowsTarZipArchive (AC-22)", () => {
  it("list: tar.exe tuyệt đối trong System32, đối số -tf, tách \\r?\\n và bỏ dòng rỗng", async () => {
    const { calls, zip } = stubbed(0, "top/\r\ntop/package.json\n\ntop/a b.txt\r\n");
    expect(await zip.list("C:\\dl\\x.zip")).toEqual({ ok: true, entries: ["top/", "top/package.json", "top/a b.txt"] });
    expect(calls).toEqual([{ exe: "C:\\Windows\\System32\\tar.exe", args: ["-tf", "C:\\dl\\x.zip"] }]);
  });

  it("extract: -xf --strip-components=1 -C <dir>", async () => {
    const { calls, zip } = stubbed(0);
    expect(await zip.extract("C:\\dl\\x.zip", "C:\\rel")).toEqual({ ok: true });
    expect(calls[0]).toEqual({ exe: "C:\\Windows\\System32\\tar.exe", args: ["-xf", "C:\\dl\\x.zip", "--strip-components=1", "-C", "C:\\rel"] });
  });

  it("thoát ≠ 0 hoặc không chạy được -> ok:false kèm exitCode (null nếu không chạy được); không lộ stderr", async () => {
    expect(await stubbed(1).zip.list("z")).toEqual({ ok: false, exitCode: 1 });
    expect(await stubbed(null).zip.extract("z", "d")).toEqual({ ok: false, exitCode: null });
    expect(JSON.stringify(await stubbed(3).zip.list("z"))).not.toContain("SECRET");
  });

  it("mức process: node + fake-tar.mjs ghi lại đối số, trả stdout và mã thoát", async () => {
    const dir = tmp();
    const record = path.join(dir, "rec.jsonl");
    process.env["FAKE_TAR_RECORD"] = record;
    process.env["FAKE_TAR_STDOUT"] = "r/\nr/package.json\n";
    const zip = new WindowsTarZipArchive({ executable: process.execPath, prefixArgs: [FAKE] });
    expect(await zip.list("a.zip")).toEqual({ ok: true, entries: ["r/", "r/package.json"] });
    process.env["FAKE_TAR_EXIT"] = "1";
    expect(await zip.extract("a.zip", "d")).toEqual({ ok: false, exitCode: 1 });
    expect(existsSync(record)).toBe(true);
    const calls = readFileSync(record, "utf8").trim().split("\n").map((l) => (JSON.parse(l) as { argv: string[] }).argv);
    expect(calls[0]).toEqual(["-tf", "a.zip"]);
    expect(calls[1]).toEqual(["-xf", "a.zip", "--strip-components=1", "-C", "d"]);
  });

  it("sha256 đọc file theo luồng", async () => {
    const dir = tmp();
    const file = path.join(dir, "x.zip");
    writeFileSync(file, "nội dung");
    expect(await new WindowsTarZipArchive().sha256(file)).toBe(createHash("sha256").update("nội dung").digest("hex"));
  });
});
