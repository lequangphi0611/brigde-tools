import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PowerShellToastNotifier } from "../../tools/translator/contexts/notification/infrastructure/powershell-toast/powershell-toast-notifier.ts";
import { ToastFailure, type Notifier } from "../../tools/translator/shared/ports/notifier.port.ts";
import { runToastCheck } from "./run-toast-check.ts";

const FAKE = fileURLToPath(new URL("../../tools/translator/contexts/notification/infrastructure/powershell-toast/testing/fake-powershell.mjs", import.meta.url));
let dir: string;
let record: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "toast-check-"));
  record = path.join(dir, "rec.json");
  process.env.FAKE_PS_RECORD = record;
});
afterEach(() => {
  delete process.env.FAKE_PS_RECORD;
  delete process.env.FAKE_PS_MODE;
  rmSync(dir, { recursive: true, force: true });
});

function run(argv: string[], notifier: Notifier = new PowerShellToastNotifier({ executable: process.execPath, prefixArgs: [FAKE] })) {
  const out: string[] = [];
  const err: string[] = [];
  const done = runToastCheck({ argv, stdout: { write: (c) => out.push(c) }, stderr: { write: (c) => err.push(c) }, notifier });
  return { done, out, err };
}

describe("AC-19 toast-check", () => {
  it("fake ok: in [toast] OK ms=<n>, exit 0, stdin có launch http://localhost:4317/", async () => {
    const r = run(["--port", "4317"]);
    expect(await r.done).toBe(0);
    expect(r.out.join("")).toMatch(/^\[toast\] OK ms=\d+\n$/);
    const rec = JSON.parse(readFileSync(record, "utf8")) as { stdin: string };
    const xml = Buffer.from(rec.stdin.trim(), "base64").toString("utf8");
    expect(xml).toContain('launch="http://localhost:4317/"');
    expect(xml).toContain("[007] Thử toast: Lỗi đăng nhập — tiếng Việt đúng dấu");
    expect(xml).toContain("Issue mới · Dự án thử");
  });

  it("mặc định cổng 4317; --port đổi launch", async () => {
    await run(["--port", "5000"]).done;
    const xml = Buffer.from((JSON.parse(readFileSync(record, "utf8")) as { stdin: string }).stdin.trim(), "base64").toString("utf8");
    expect(xml).toContain('launch="http://localhost:5000/"');
  });

  it("fake fail (exit 3): in [toast] FAIL reason=process_failed code=3, exit 1, stderr của fake không lọt ra", async () => {
    process.env.FAKE_PS_MODE = "fail";
    const r = run([]);
    expect(await r.done).toBe(1);
    expect(r.out.join("")).toBe("[toast] FAIL reason=process_failed code=3\n");
    expect(r.err).toEqual([]);
  });

  it("lỗi lạ -> reason=internal; ToastFailure không exitCode -> không có code", async () => {
    const a = run([], { notify: async () => { throw new Error("x"); } });
    expect(await a.done).toBe(1);
    expect(a.out.join("")).toBe("[toast] FAIL reason=internal\n");
    const b = run([], { notify: async () => { throw new ToastFailure("unsupported_platform"); } });
    await b.done;
    expect(b.out.join("")).toBe("[toast] FAIL reason=unsupported_platform\n");
  });

  it("tham số sai: usage ra stderr, exit 2, không gửi", async () => {
    for (const argv of [["--port"], ["--port", "abc"], ["--port", "70000"], ["--x"]]) {
      const r = run(argv, { notify: async () => { throw new Error("không được gọi"); } });
      expect(await r.done).toBe(2);
      expect(r.out).toEqual([]);
      expect(r.err.join("")).toContain("Cách dùng");
    }
  });
});
