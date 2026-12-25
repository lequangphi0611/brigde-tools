import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { deployShortcutCmd, deployShortcutCommand, isOurDeployShortcut, isOurDeployShortcutCommand } from "./deploy-shortcut.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe("Deploy Bridge Tools.command (182, AC-3)", () => {
  it.skipIf(process.platform === "win32")("chạy thật bằng /bin/sh: gọi bridge-tools deploy rồi chờ Enter, kể cả khi deploy lỗi", () => {
    const base = fs.mkdtempSync(path.join(tmpdir(), "bt-command-"));
    dirs.push(base);
    const root = path.join(base, "it's cài đặt $HOME `x`");
    fs.mkdirSync(root);
    fs.writeFileSync(path.join(root, "bridge-tools"), "#!/bin/sh\necho \"goi: $*\"\nexit 2\n", { mode: 0o755 });
    const file = path.join(base, "Deploy Bridge Tools.command");
    fs.writeFileSync(file, deployShortcutCommand(root), { mode: 0o755 });
    const r = spawnSync(file, [], { input: "\n", encoding: "utf8", timeout: 10_000 });
    expect(r.stderr).toBe("");
    expect(r.stdout).toBe("goi: deploy\n\nNhấn Enter để kết thúc. ");
    expect(r.status).toBe(0);
  });
  it("nhận đúng file của mình, không phân biệt hoa/thường", () => {
    const text = deployShortcutCommand("/Users/An/Bridge-Tools");
    expect(isOurDeployShortcutCommand(text, "/users/an/bridge-tools")).toBe(true);
    expect(isOurDeployShortcutCommand(text, "/Users/An/khac")).toBe(false);
    expect(isOurDeployShortcutCommand("#!/bin/sh\n# bridge-tools-deploy-shortcut\n", "/Users/An/Bridge-Tools")).toBe(false);
  });
  it("file của hai nền tảng không nhận nhầm nhau", () => {
    expect(isOurDeployShortcutCommand(deployShortcutCmd("/r"), "/r")).toBe(false);
    expect(isOurDeployShortcut(deployShortcutCommand("/r"), "/r")).toBe(false);
  });
});
