import { afterEach, describe, expect, it } from "vitest";
import { WindowsAppProcesses } from "./windows-app-processes.ts";
import type { RunProcess } from "./run-process.ts";
import { fakePowerShell } from "./testing/ps-fixture.ts";

let fixture: ReturnType<typeof fakePowerShell> | undefined;
afterEach(() => fixture?.dispose());

describe("WindowsAppProcesses", () => {
  it("find: script lọc theo releases và main.ts, đọc pid từng dòng", async () => {
    fixture = fakePowerShell({ FAKE_PS_STDOUT: "1234\r\n5678\r\n\r\nnoise\r\n" });
    const processes = new WindowsAppProcesses(fixture.powershell, undefined, (p) => p);
    expect(await processes.find("C:\\tools\\bridge-tools\\")).toEqual([1234, 5678]);
    const script = fixture.calls()[0]!.script;
    expect(script).toContain("Win32_Process");
    expect(script).toContain("'C:\\tools\\bridge-tools\\releases\\'");
    expect(script).toContain("'\\apps\\app\\src\\main.ts'");
  });

  it("find: khớp cả đường dẫn gốc lẫn realpath, không phân biệt hoa/thường", async () => {
    fixture = fakePowerShell({});
    const processes = new WindowsAppProcesses(fixture.powershell, undefined, () => "D:\\Real\\Bridge\\");
    await processes.find("C:\\tools\\bridge-tools");
    const script = fixture.calls()[0]!.script;
    expect(script).toContain("@('C:\\tools\\bridge-tools\\releases\\','D:\\Real\\Bridge\\releases\\')");
    expect(script).toContain("OrdinalIgnoreCase");
  });

  it("find: realpath trùng gốc (khác hoa/thường) hoặc lỗi -> chỉ đường dẫn gốc", async () => {
    fixture = fakePowerShell({});
    await new WindowsAppProcesses(fixture.powershell, undefined, () => "c:\\TOOLS\\bridge-tools").find("C:\\tools\\bridge-tools");
    await new WindowsAppProcesses(fixture.powershell, undefined, () => {
      throw new Error("ENOENT");
    }).find("C:\\tools\\bridge-tools");
    for (const c of fixture.calls()) expect(c.script).toContain("@('C:\\tools\\bridge-tools\\releases\\')");
  });

  it("find: không có -> rỗng; PowerShell lỗi -> ném", async () => {
    fixture = fakePowerShell({});
    expect(await new WindowsAppProcesses(fixture.powershell, undefined, () => "C:\\x").find("C:\\x")).toEqual([]);
    fixture.dispose();
    fixture = fakePowerShell({ FAKE_PS_EXIT: "1" });
    await expect(new WindowsAppProcesses(fixture.powershell, undefined, () => "C:\\x").find("C:\\x")).rejects.toMatchObject({ name: "TaskSchedulerError", code: "process_find_1" });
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
    await expect(processes.killTree(42)).rejects.toMatchObject({ code: "taskkill_1" });
  });
});
