import { describe, expect, it, vi } from "vitest";
import { createKillProcessTree } from "./kill-process-tree.ts";

describe("killProcessTree", () => {
  it("Windows: taskkill /PID <pid> /T /F, không shell (lệnh + mảng args), rồi kill process con dự phòng", () => {
    const spawnDetached = vi.fn();
    const kill = vi.fn();
    createKillProcessTree({ platform: "win32", spawnDetached })({ pid: 4321, kill });
    expect(spawnDetached).toHaveBeenCalledWith("taskkill", ["/PID", "4321", "/T", "/F"]);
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
    expect(() => createKillProcessTree({ platform: "linux", spawnDetached: vi.fn() })({ pid: 1, kill })).not.toThrow();
  });
});
