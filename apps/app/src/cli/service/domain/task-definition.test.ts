import { describe, expect, it } from "vitest";
import { launcherCommand, psQuote, taskDefinition } from "./task-definition.ts";

const ROOT = "C:\\tools\\bridge tools Việt";
const NODE = "C:\\Program Files\\nodejs\\node.exe";

describe("taskDefinition", () => {
  const def = taskDefinition({ installRoot: ROOT, nodePath: NODE, user: "CORP\\an" });

  it("tên, trigger lúc đăng nhập của đúng user trễ 30 giây, principal Interactive Limited", () => {
    expect(def.name).toBe("Bridge Tools");
    expect(def.trigger).toEqual({ type: "logon", user: "CORP\\an", delaySeconds: 30 });
    expect(def.principal).toEqual({ user: "CORP\\an", logonType: "Interactive", runLevel: "Limited" });
  });

  it("tắt ba mặc định giết app và không restart-on-failure", () => {
    expect(def.settings).toEqual({
      multipleInstances: "IgnoreNew",
      executionTimeLimitSeconds: null,
      allowStartIfOnBatteries: true,
      stopIfGoingOnBatteries: false,
      restartOnFailure: false,
    });
  });

  it("action là powershell ẩn với -EncodedCommand giải mã được ra script", () => {
    expect(def.action.execute).toBe("powershell.exe");
    const m = /^-NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand (\S+)$/.exec(def.action.arguments);
    expect(m).not.toBeNull();
    const decoded = Buffer.from(m![1]!, "base64").toString("utf16le");
    expect(decoded).toBe(def.action.script);
    expect(decoded).toBe(
      "if (-not (Test-Path -LiteralPath 'C:\\Program Files\\nodejs\\node.exe')) { exit 4 }; & 'C:\\Program Files\\nodejs\\node.exe' 'C:\\tools\\bridge tools Việt\\launcher.mjs'; exit $(if ($null -eq $LASTEXITCODE) { 1 } else { $LASTEXITCODE })",
    );
    expect(def.action.workingDirectory).toBe(ROOT);
  });
});

describe("launcherCommand", () => {
  it("nhân đôi nháy đơn trong đường dẫn", () => {
    const script = launcherCommand("C:\\n'o\\node.exe", "C:\\it's\\bt");
    expect(script).toContain("Test-Path -LiteralPath 'C:\\n''o\\node.exe'");
    expect(script).toContain("& 'C:\\n''o\\node.exe' 'C:\\it''s\\bt\\launcher.mjs'");
  });
  it("bỏ dấu \\ cuối của installRoot", () => {
    expect(launcherCommand("n", "C:\\bt\\")).toContain("'C:\\bt\\launcher.mjs'");
  });
  it("psQuote", () => {
    expect(psQuote("a'b")).toBe("'a''b'");
  });
});
