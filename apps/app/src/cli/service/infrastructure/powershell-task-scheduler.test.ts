import { afterEach, describe, expect, it } from "vitest";
import { taskDefinition, TASK_NAME } from "../domain/task-definition.ts";
import { TaskSchedulerError } from "../task-scheduler.port.ts";
import { PowerShellTaskScheduler } from "./powershell-task-scheduler.ts";
import { fakePowerShell } from "./testing/ps-fixture.ts";

let fixture: ReturnType<typeof fakePowerShell> | undefined;
afterEach(() => fixture?.dispose());
const make = (env: Parameters<typeof fakePowerShell>[0] = {}, timeoutMs?: number) => {
  fixture = fakePowerShell(env, timeoutMs);
  return { scheduler: new PowerShellTaskScheduler(fixture.powershell), fx: fixture };
};

describe("PowerShellTaskScheduler (process-level, fake-powershell)", () => {
  it("query: task không có -> missing", async () => {
    const { scheduler, fx } = make({ FAKE_PS_STDOUT: "missing\r\n" });
    expect(await scheduler.query(TASK_NAME)).toEqual({ state: "missing", lastRunAt: null, lastResult: null });
    const script = fx.calls()[0]!.script;
    expect(script).toContain("Get-ScheduledTask -TaskName 'Bridge Tools'");
    expect(fx.calls()[0]!.argv).toEqual(expect.arrayContaining(["-NoProfile", "-NonInteractive", "-EncodedCommand"]));
  });

  it("query: phân tích state|lastRun|result", async () => {
    const { scheduler } = make({ FAKE_PS_STDOUT: "Running|2026-12-03T10:15:00.0000000Z|267009\r\n" });
    expect(await scheduler.query(TASK_NAME)).toEqual({ state: "running", lastRunAt: "2026-12-03T10:15:00.000Z", lastResult: 267009 });
  });

  it("query: Ready chưa chạy, Disabled, kết quả âm", async () => {
    expect(await make({ FAKE_PS_STDOUT: "Ready||267011" }).scheduler.query(TASK_NAME)).toEqual({ state: "ready", lastRunAt: null, lastResult: 267011 });
    expect((await make({ FAKE_PS_STDOUT: "Disabled||-2147024891" }).scheduler.query(TASK_NAME)).state).toBe("disabled");
    expect((await make({ FAKE_PS_STDOUT: "Ready||-2147024891" }).scheduler.query(TASK_NAME)).lastResult).toBe(-2147024891);
  });

  it("query: đầu ra rỗng -> TaskSchedulerError bad_output", async () => {
    await expect(make({ FAKE_PS_STDOUT: "" }).scheduler.query(TASK_NAME)).rejects.toMatchObject({ code: "bad_output" });
  });

  it("register: script đủ trigger, principal, settings, quote nháy đơn", async () => {
    const { scheduler, fx } = make();
    const def = taskDefinition({ installRoot: "C:\\tools\\it's", nodePath: "C:\\node\\node.exe", user: "CORP\\an" });
    await scheduler.register(def);
    const script = fx.calls()[0]!.script;
    expect(script).toContain("New-ScheduledTaskTrigger -AtLogOn -User 'CORP\\an'");
    expect(script).toContain("$t.Delay = 'PT30S'");
    expect(script).toContain("-LogonType Interactive -RunLevel Limited");
    expect(script).toContain("-MultipleInstances IgnoreNew");
    expect(script).toContain("-ExecutionTimeLimit ([TimeSpan]::Zero)");
    expect(script).toContain("-DontStopIfGoingOnBatteries");
    expect(script).toContain("-WorkingDirectory 'C:\\tools\\it''s'");
    expect(script).toContain("Register-ScheduledTask -TaskName 'Bridge Tools'");
    expect(script).toContain(`-Argument '${def.action.arguments}'`);
    expect(script).not.toContain("RestartCount");
  });

  it("run / end / unregister dùng cmdlet đúng và tên đã quote", async () => {
    const { scheduler, fx } = make();
    await scheduler.run(TASK_NAME);
    await scheduler.end(TASK_NAME);
    await scheduler.unregister(TASK_NAME);
    const scripts = fx.calls().map((c) => c.script);
    expect(scripts[0]).toContain("Start-ScheduledTask -TaskName 'Bridge Tools'");
    expect(scripts[1]).toContain("Stop-ScheduledTask -TaskName 'Bridge Tools'");
    expect(scripts[2]).toContain("Unregister-ScheduledTask -TaskName 'Bridge Tools' -Confirm:$false");
  });

  it("lỗi: exit khác 0 -> TaskSchedulerError với mã đã phân loại, không lộ stderr thô", async () => {
    const denied = await make({ FAKE_PS_EXIT: "1", FAKE_PS_STDERR: "Register-ScheduledTask : Access is denied C:\\secret" }).scheduler.run("x").catch((e: unknown) => e);
    expect(denied).toBeInstanceOf(TaskSchedulerError);
    expect((denied as TaskSchedulerError).code).toBe("access_denied");
    expect((denied as Error).message).not.toContain("secret");
    await expect(make({ FAKE_PS_EXIT: "1", FAKE_PS_STDERR: "HRESULT 0x80041308 là lỗi" }).scheduler.run("x")).rejects.toMatchObject({ code: "0x80041308" });
    await expect(make({ FAKE_PS_EXIT: "5" }).scheduler.run("x")).rejects.toMatchObject({ code: "exit_5" });
  });

  it("lỗi: quá hạn -> timeout", async () => {
    await expect(make({ FAKE_PS_MODE: "hang" }, 300).scheduler.run("x")).rejects.toMatchObject({ code: "timeout" });
  });
});
