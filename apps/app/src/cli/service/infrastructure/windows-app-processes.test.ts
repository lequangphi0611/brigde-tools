import { afterEach, describe, expect, it } from "vitest";
import { WindowsAppProcesses } from "./windows-app-processes.ts";
import type { RunProcess } from "./run-process.ts";
import { fakePowerShell } from "./testing/ps-fixture.ts";

let fixture: ReturnType<typeof fakePowerShell> | undefined;
afterEach(() => fixture?.dispose());

describe("WindowsAppProcesses", () => {
  it("find: script lọc theo releases và main.ts, đọc pid từng dòng", async () => {
    fixture = fakePowerShell({ FAKE_PS_STDOUT: "1234\r\n5678\r\n\r\nnoise\r\n" });
    const processes = new WindowsAppProcesses(fixture.powershell);
    expect(await processes.find("C:\\tools\\bridge-tools\\")).toEqual([1234, 5678]);
    const script = fixture.calls()[0]!.script;
    expect(script).toContain("Win32_Process");
    expect(script).toContain("'C:\\tools\\bridge-tools\\releases\\'");
    expect(script).toContain("'\\apps\\app\\src\\main.ts'");
  });

  it("find: không có -> rỗng; PowerShell lỗi -> ném", async () => {
    fixture = fakePowerShell({});
    expect(await new WindowsAppProcesses(fixture.powershell).find("C:\\x")).toEqual([]);
    fixture.dispose();
    fixture = fakePowerShell({ FAKE_PS_EXIT: "1" });
    await expect(new WindowsAppProcesses(fixture.powershell).find("C:\\x")).rejects.toThrow("find_failed");
  });

  it("killTree: taskkill /PID <pid> /T /F; 128 (đã chết) không lỗi; mã khác ném", async () => {
    fixture = fakePowerShell({});
    const calls: Array<[string, readonly string[]]> = [];
    let code: number | null = 0;
    const run: RunProcess = async (exe, args) => {
      calls.push([exe, args]);
      return { code, stdout: "", stderr: "" };
    };
    const processes = new WindowsAppProcesses(fixture.powershell, run);
    await processes.killTree(42);
    expect(calls[0]).toEqual(["taskkill", ["/PID", "42", "/T", "/F"]]);
    code = 128;
    await processes.killTree(42);
    code = 1;
    await expect(processes.killTree(42)).rejects.toThrow("taskkill_failed");
  });
});
