import { afterEach, describe, expect, it } from "vitest";
import { PowerShellUserFolders } from "./powershell-user-folders.ts";
import { fakePowerShell } from "./testing/ps-fixture.ts";

let fixture: ReturnType<typeof fakePowerShell> | undefined;
afterEach(() => fixture?.dispose());
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");

describe("PowerShellUserFolders", () => {
  it("downloads: đọc User Shell Folders (GUID Downloads), giải base64 UTF-8 (chữ Việt)", async () => {
    fixture = fakePowerShell({ FAKE_PS_STDOUT: `${b64("D:\\Tải về")}\r\n` });
    expect(await new PowerShellUserFolders(fixture.powershell, "C:\\Users\\a").downloads()).toBe("D:\\Tải về");
    const script = fixture.calls()[0]!.script;
    expect(script).toContain("User Shell Folders");
    expect(script).toContain("{374DE290-123F-4565-9164-39C4925E467B}");
    expect(script).toContain("ExpandEnvironmentVariables");
  });

  it("downloads: registry không có giá trị -> <home>\\Downloads; PowerShell lỗi -> null", async () => {
    fixture = fakePowerShell({});
    expect(await new PowerShellUserFolders(fixture.powershell, "C:\\Users\\a").downloads()).toBe("C:\\Users\\a\\Downloads");
    fixture.dispose();
    fixture = fakePowerShell({ FAKE_PS_EXIT: "1" });
    expect(await new PowerShellUserFolders(fixture.powershell, "C:\\Users\\a").downloads()).toBeNull();
  });

  it("desktop: GetFolderPath('Desktop'); rỗng hoặc lỗi -> null", async () => {
    fixture = fakePowerShell({ FAKE_PS_STDOUT: b64("C:\\Users\\a\\OneDrive\\Desktop") });
    const folders = new PowerShellUserFolders(fixture.powershell, "C:\\Users\\a");
    expect(await folders.desktop()).toBe("C:\\Users\\a\\OneDrive\\Desktop");
    expect(fixture.calls()[0]!.script).toContain("GetFolderPath('Desktop')");
    fixture.dispose();
    fixture = fakePowerShell({});
    expect(await new PowerShellUserFolders(fixture.powershell, "h").desktop()).toBeNull();
    fixture.dispose();
    fixture = fakePowerShell({ FAKE_PS_EXIT: "1" });
    expect(await new PowerShellUserFolders(fixture.powershell, "h").desktop()).toBeNull();
  });
});
