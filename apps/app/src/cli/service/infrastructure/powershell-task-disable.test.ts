import { afterEach, describe, expect, it } from "vitest";
import { PowerShellTaskScheduler } from "./powershell-task-scheduler.ts";
import { fakePowerShell } from "./testing/ps-fixture.ts";

let fixture: ReturnType<typeof fakePowerShell> | undefined;
afterEach(() => fixture?.dispose());

describe("PowerShellTaskScheduler.disable (183)", () => {
  it("tắt đúng tác vụ, tên đã quote, không gỡ", async () => {
    fixture = fakePowerShell();
    await new PowerShellTaskScheduler(fixture.powershell).disable("it's");
    expect(fixture.calls()).toHaveLength(1);
    expect(fixture.calls()[0]!.script).toContain("Disable-ScheduledTask -TaskName 'it''s'");
    expect(fixture.calls()[0]!.script).not.toContain("Unregister");
  });
  it("bị từ chối → mã ngắn", async () => {
    fixture = fakePowerShell({ FAKE_PS_EXIT: "1", FAKE_PS_STDERR: "Access is denied." });
    await expect(new PowerShellTaskScheduler(fixture.powershell).disable("Bridge Tools")).rejects.toMatchObject({ code: "access_denied" });
  });
});
