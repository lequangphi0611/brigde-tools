import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { launchAgentDefinition } from "../domain/launch-agent.ts";
import { fakePowerShell } from "./testing/ps-fixture.ts";
import { NodeInstallFiles } from "./node-install-files.ts";
import { PowerShellTaskScheduler } from "./powershell-task-scheduler.ts";

const dirs: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});
const tmp = () => {
  const d = fs.mkdtempSync(path.join(tmpdir(), "install-mode-"));
  dirs.push(d);
  return d;
};
const modeOf = (file: string) => fs.statSync(file).mode & 0o777;

describe.skipIf(process.platform === "win32")("NodeInstallFiles.writeText với mode", () => {
  it("file mới đúng quyền bất kể umask", () => {
    const d = tmp();
    const files = new NodeInstallFiles();
    files.writeText(path.join(d, "a", "service.json"), "{}", 0o600);
    files.writeText(path.join(d, "bridge-tools"), "#!/bin/sh\n", 0o755);
    expect(modeOf(path.join(d, "a", "service.json"))).toBe(0o600);
    expect(modeOf(path.join(d, "bridge-tools"))).toBe(0o755);
  });
  it("file cũ rộng quyền: siết trước khi có nội dung mới", () => {
    const file = path.join(tmp(), "service.json");
    fs.writeFileSync(file, "cũ");
    fs.chmodSync(file, 0o666);
    const real = fs.writeFileSync.bind(fs);
    const seen: number[] = [];
    vi.spyOn(fs, "writeFileSync").mockImplementation((...args) => {
      seen.push(modeOf(file), fs.statSync(file).size);
      real(...args);
    });
    new NodeInstallFiles().writeText(file, "bí mật", 0o600);
    expect(seen).toEqual([0o600, 0]);
    expect(fs.readFileSync(file, "utf8")).toBe("bí mật");
    expect(modeOf(file)).toBe(0o600);
  });
});

describe("PowerShellTaskScheduler nhận nhầm định nghĩa macOS", () => {
  it("ném bad_definition, không chạy PowerShell", async () => {
    const fx = fakePowerShell();
    try {
      const definition = launchAgentDefinition({ installRoot: "/r", nodePath: "/n" });
      await expect(new PowerShellTaskScheduler(fx.powershell).register(definition)).rejects.toMatchObject({ code: "bad_definition" });
      expect(fx.calls()).toEqual([]);
    } finally {
      fx.dispose();
    }
  });
});
