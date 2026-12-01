import { spawn, type ChildProcess } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { acquireInstanceLock } from "./instance-lock.ts";

const clock = { now: () => new Date("2026-12-01T00:00:00.000Z") };
const here = path.dirname(fileURLToPath(import.meta.url));
const lockModule = path.join(here, "instance-lock.ts");

const dirs: string[] = [];
const children: ChildProcess[] = [];
function tmp(): string {
  const d = mkdtempSync(path.join(tmpdir(), "instance-lock-"));
  dirs.push(d);
  return d;
}

/** Process con giữ khoá trên dir, in "held" / "busy" / "failed" rồi chờ. */
async function spawnHolder(dir: string): Promise<{ child: ChildProcess; output: string }> {
  const code = `
    import { acquireInstanceLock } from ${JSON.stringify(lockModule)};
    const r = acquireInstanceLock(${JSON.stringify(dir)}, { now: () => new Date() });
    console.log(r.ok ? "held" : r.reason);
    setInterval(() => {}, 1000);
  `;
  const child = spawn(process.execPath, ["--import", "tsx", "--input-type=module", "-e", code], { stdio: ["ignore", "pipe", "inherit"], cwd: path.resolve(here, "../../../../..") });
  children.push(child);
  const output = await new Promise<string>((resolve, reject) => {
    child.stdout!.once("data", (b: Buffer) => resolve(String(b).trim()));
    child.once("error", reject);
    child.once("exit", () => resolve("exited"));
  });
  return { child, output };
}

afterEach(() => {
  for (const c of children.splice(0)) c.kill("SIGKILL");
  for (const d of dirs.splice(0)) {
    try {
      chmodSync(d, 0o700);
    } catch {
      // bỏ qua
    }
    rmSync(d, { recursive: true, force: true });
  }
});

describe("acquireInstanceLock (007a)", () => {
  it("lấy được, rồi lần hai cùng process/dir bị chặn already_running; release nhả và gọi hai lần không lỗi", () => {
    const dir = tmp();
    const a = acquireInstanceLock(dir, clock);
    expect(a.ok).toBe(true);
    expect(acquireInstanceLock(dir, clock)).toEqual({ ok: false, reason: "already_running" });
    if (!a.ok) throw new Error("unreachable");
    a.release();
    a.release();
    const b = acquireInstanceLock(dir, clock);
    expect(b.ok).toBe(true);
    if (b.ok) b.release();
  });

  it("AC-1: process con giữ khoá thì startup bên này bị already_running", async () => {
    const dir = tmp();
    const { output } = await spawnHolder(dir);
    expect(output).toBe("held");
    expect(acquireInstanceLock(dir, clock)).toEqual({ ok: false, reason: "already_running" });
  }, 30_000);

  it("AC-2: process con bị SIGKILL thì lấy lại được khoá", async () => {
    const dir = tmp();
    const { child, output } = await spawnHolder(dir);
    expect(output).toBe("held");
    await new Promise<void>((resolve) => {
      child.once("exit", () => resolve());
      child.kill("SIGKILL");
    });
    const r = acquireInstanceLock(dir, clock);
    expect(r.ok).toBe(true);
    if (r.ok) r.release();
  }, 30_000);

  it("AC-3: dataDir khác thì không bị chặn", async () => {
    const d = tmp();
    const e = tmp();
    expect((await spawnHolder(d)).output).toBe("held");
    const r = acquireInstanceLock(e, clock);
    expect(r.ok).toBe(true);
    if (r.ok) r.release();
  }, 30_000);

  it("AC-5: không tạo được file khoá thì lock_failed với mã, không lộ đường dẫn", () => {
    const missing = path.join(tmp(), "khong-ton-tai");
    const r = acquireInstanceLock(missing, clock);
    expect(r.ok).toBe(false);
    if (r.ok || r.reason !== "lock_failed") throw new Error("expected lock_failed");
    expect(r.code).toBe("SQLITE_CANTOPEN");
    expect(JSON.stringify(r)).not.toContain(missing);
  });
});
