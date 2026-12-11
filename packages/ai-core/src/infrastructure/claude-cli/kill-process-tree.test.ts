import { describe, expect, it, vi } from "vitest";
import { createKillProcessTree } from "./kill-process-tree.ts";

describe("killProcessTree", () => {
  it("Windows: taskkill /PID <pid> /T /F không shell; không kill con trước khi taskkill kết thúc; mã 0 thì không kill thêm", async () => {
    let finish!: (code: number | null) => void;
    const spawnDetached = vi.fn(() => new Promise<number | null>((r) => (finish = r)));
    const kill = vi.fn();
    createKillProcessTree({ platform: "win32", spawnDetached })({ pid: 4321, kill });
    expect(spawnDetached).toHaveBeenCalledWith("taskkill", ["/PID", "4321", "/T", "/F"]);
    await Promise.resolve();
    expect(kill).not.toHaveBeenCalled();
    finish(0);
    await new Promise((r) => setTimeout(r, 0));
    expect(kill).not.toHaveBeenCalled();
  });

  it.each([1, null])("Windows: taskkill kết thúc với %s thì kill con dự phòng", async (code) => {
    const kill = vi.fn();
    createKillProcessTree({ platform: "win32", spawnDetached: () => Promise.resolve(code) })({ pid: 1, kill });
    await new Promise((r) => setTimeout(r, 0));
    expect(kill).toHaveBeenCalledWith("SIGKILL");
  });

  it("nơi khác: chỉ SIGKILL, không chạy taskkill", () => {
    const spawnDetached = vi.fn();
    const kill = vi.fn();
    createKillProcessTree({ platform: "linux", spawnDetached })({ pid: 1, kill });
    expect(spawnDetached).not.toHaveBeenCalled();
    expect(kill).toHaveBeenCalledWith("SIGKILL");
  });

  it("kill ném lỗi (đã thoát) thì bị nuốt", () => {
    const kill = vi.fn(() => {
      throw new Error("ESRCH");
    });
    expect(() => createKillProcessTree({ platform: "linux", spawnDetached: vi.fn(() => Promise.resolve(0)) })({ pid: 1, kill })).not.toThrow();
  });
});
