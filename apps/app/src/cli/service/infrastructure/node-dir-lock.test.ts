import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { NodeDirLock } from "./node-dir-lock.ts";

const clock = { now: () => new Date("2026-12-04T00:00:00.000Z") };
const here = path.dirname(fileURLToPath(import.meta.url));
const lockModule = path.join(here, "node-dir-lock.ts");
const dirs: string[] = [];
const children: ChildProcess[] = [];
const tmp = () => {
  const d = mkdtempSync(path.join(tmpdir(), "dir-lock-"));
  dirs.push(d);
  return d;
};

async function spawnHolder(dir: string, fileName: string): Promise<{ child: ChildProcess; output: string }> {
  const code = `
    import { NodeDirLock } from ${JSON.stringify(lockModule)};
    const r = new NodeDirLock({ now: () => new Date() }).acquire(${JSON.stringify(dir)}, ${JSON.stringify(fileName)});
    console.log(r === "busy" ? "busy" : "held");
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
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("NodeDirLock (AC-22)", () => {
  it("cùng process: lần hai busy, release rồi lấy lại được; hai tên file độc lập", () => {
    const dir = tmp();
    const lock = new NodeDirLock(clock);
    const a = lock.acquire(dir, "deploy.lock");
    expect(a).not.toBe("busy");
    expect(lock.acquire(dir, "deploy.lock")).toBe("busy");
    const other = lock.acquire(dir, "instance.lock");
    expect(other).not.toBe("busy");
    if (a !== "busy") a.release();
    const again = lock.acquire(dir, "deploy.lock");
    expect(again).not.toBe("busy");
    if (again !== "busy") again.release();
    if (other !== "busy") other.release();
  });

  it("process con giữ deploy.lock -> busy; process con chết -> lấy lại được", async () => {
    const dir = tmp();
    const { child, output } = await spawnHolder(dir, "deploy.lock");
    expect(output).toBe("held");
    const lock = new NodeDirLock(clock);
    expect(lock.acquire(dir, "deploy.lock")).toBe("busy");
    await new Promise<void>((resolve) => {
      child.once("exit", () => resolve());
      child.kill("SIGKILL");
    });
    const got = lock.acquire(dir, "deploy.lock");
    expect(got).not.toBe("busy");
    if (got !== "busy") got.release();
  }, 30_000);

  it("thư mục không có -> ném lỗi mã ngắn, không chứa đường dẫn", () => {
    expect(() => new NodeDirLock(clock).acquire(path.join(tmp(), "none"), "deploy.lock")).toThrowError(/^dir_lock:[A-Z0-9_]+$/);
  });
});
