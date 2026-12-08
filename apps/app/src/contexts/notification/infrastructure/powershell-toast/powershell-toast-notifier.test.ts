import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastFailure, type Toast } from "../../../../tools/translator/shared/ports/notifier.port.ts";
import { buildToastXml } from "./build-toast-xml.ts";
import { PowerShellToastNotifier } from "./powershell-toast-notifier.ts";
import { TOAST_SCRIPT, encodedToastScript } from "./toast-script.ts";
import { spawn } from "node:child_process";

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), "testing", "fake-powershell.mjs");
const toast: Toast = { title: "Lỗi đăng nhập 日本語", body: "Issue mới · 開発ボード", openUrl: "http://localhost:4317/issues/abc" };

let dir: string;
let recordFile: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "fake-ps-"));
  recordFile = path.join(dir, "record.json");
  process.env.FAKE_PS_RECORD = recordFile;
});
afterEach(() => {
  delete process.env.FAKE_PS_RECORD;
  delete process.env.FAKE_PS_MODE;
  rmSync(dir, { recursive: true, force: true });
});
const notifier = (timeoutMs?: number) =>
  new PowerShellToastNotifier({ executable: process.execPath, prefixArgs: [FAKE], ...(timeoutMs ? { timeoutMs } : {}) });

describe("PowerShellToastNotifier", () => {
  it("argv cố định, dữ liệu chỉ qua stdin base64 UTF-8", async () => {
    await notifier().notify(toast);
    const rec = JSON.parse(readFileSync(recordFile, "utf8")) as { argv: string[]; stdin: string };
    expect(rec.argv).toEqual(["-NoProfile", "-NonInteractive", "-EncodedCommand", encodedToastScript()]);
    const script = Buffer.from(rec.argv[3]!, "base64").toString("utf16le");
    expect(script).toBe(TOAST_SCRIPT);
    for (const secret of [toast.title, toast.body, toast.openUrl]) {
      expect(rec.argv.join(" ")).not.toContain(secret);
      expect(script).not.toContain(secret);
    }
    expect(rec.stdin.endsWith("\n")).toBe(true);
    expect(Buffer.from(rec.stdin.trim(), "base64").toString("utf8")).toBe(buildToastXml(toast));
  });

  it("spawn với shell false, windowsHide true", async () => {
    const spy = vi.fn(spawn);
    await new PowerShellToastNotifier({ executable: process.execPath, prefixArgs: [FAKE], spawnProcess: spy as unknown as typeof spawn }).notify(toast);
    expect(spy.mock.calls[0]![2]).toMatchObject({ shell: false, windowsHide: true });
  });

  it("exit khác 0 → process_failed kèm exitCode, stderr không lọt vào lỗi", async () => {
    process.env.FAKE_PS_MODE = "fail";
    const e = await notifier().notify(toast).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ToastFailure);
    expect(e).toMatchObject({ reason: "process_failed", exitCode: 3 });
    expect(JSON.stringify(e) + String((e as Error).message) + String((e as Error).stack)).not.toContain("Lỗi đăng nhập");
  });

  it("treo → timeout", async () => {
    process.env.FAKE_PS_MODE = "hang";
    await expect(notifier(300).notify(toast)).rejects.toMatchObject({ reason: "timeout" });
  });

  it("không có executable → not_found", async () => {
    await expect(new PowerShellToastNotifier({ executable: path.join(dir, "nope.exe") }).notify(toast)).rejects.toMatchObject({ reason: "not_found" });
  });

  it.each([
    ["https://evil.example/", "Tiêu đề"],
    ["http://localhost.evil/", "Tiêu đề"],
    ["http://localhost:@evil.com/", "Tiêu đề"],
    ["http://user@localhost:4317/", "Tiêu đề"],
    ["http://localhost:4317/", "   "],
  ])("bad_toast (%s, %j) và không spawn", async (openUrl, title) => {
    const spy = vi.fn();
    const n = new PowerShellToastNotifier({ spawnProcess: spy as unknown as typeof spawn });
    await expect(n.notify({ title, body: "b", openUrl })).rejects.toMatchObject({ reason: "bad_toast" });
    expect(spy).not.toHaveBeenCalled();
  });
});
