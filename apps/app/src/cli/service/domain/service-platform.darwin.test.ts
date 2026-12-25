import path from "node:path";
import { describe, expect, it } from "vitest";
import { FakeInstallFiles } from "../testing/fakes.ts";
import { validateInstallDir } from "./install-dir.ts";
import { makeServicePaths, servicePaths } from "./service-paths.ts";
import { servicePlatform } from "./service-platform.ts";

describe("servicePlatform (179)", () => {
  it("darwin: đường dẫn posix, thư mục cài trong home, lệnh bridge-tools 0755, lối tắt .command 0755", () => {
    const mac = servicePlatform("darwin")!;
    expect(mac.defaultInstallDir("/Users/an")).toBe("/Users/an/bridge-tools");
    expect(mac.paths.serviceJson("/Users/an/bridge-tools")).toBe("/Users/an/bridge-tools/service.json");
    expect(mac.paths.release("/r", "20261203-101500")).toBe("/r/releases/20261203-101500");
    expect(mac.command).toMatchObject({ fileName: "bridge-tools", mode: 0o755 });
    expect(mac.shortcut).toMatchObject({ fileName: "Deploy Bridge Tools.command", mode: 0o755 });
    expect(mac.checksNodePath).toBe(true);
    expect(mac.path).toBe(path.posix);
  });
  it("win32: giữ giá trị hiện có", () => {
    const win = servicePlatform("win32")!;
    expect(win.defaultInstallDir("C:\\Users\\an")).toBe("C:\\tools\\bridge-tools");
    expect(win.paths.bridgeToolsCmd("C:\\r")).toBe(servicePaths.bridgeToolsCmd("C:\\r"));
    expect(win.command.fileName).toBe("bridge-tools.cmd");
    expect(win.command.mode).toBeUndefined();
    expect(win.shortcut.fileName).toBe("Deploy Bridge Tools.cmd");
    expect(win.shortcut.mode).toBeUndefined();
    expect(win.packageEnv({ PATH: "C:\\x" }, { PATH: "C:\\y" })).toBeNull();
    expect(win.checksNodePath).toBe(false);
  });
  it("isFullPath theo nền tảng", () => {
    const [mac, win] = [servicePlatform("darwin")!, servicePlatform("win32")!];
    expect(["/Users/an/a.zip", "a.zip", "./a.zip", "~/a.zip", "C:\\a.zip", ""].map((p) => mac.isFullPath(p))).toEqual([true, false, false, false, false, false]);
    expect(["C:\\a.zip", "\\\\s\\a.zip", "/a.zip", "C:a.zip"].map((p) => win.isFullPath(p))).toEqual([true, true, false, false]);
  });
  it("hệ khác: null", () => {
    expect(servicePlatform("linux")).toBeNull();
    expect(servicePlatform("freebsd")).toBeNull();
  });
  it("makeServicePaths ghép bằng pathApi truyền vào", () => {
    expect(makeServicePaths(path.posix).backupFile("/d", "a.db")).toBe("/d/backups/a.db");
    expect(makeServicePaths(path.win32).dbFile("C:\\d")).toBe("C:\\d\\app.db");
  });
});

describe("validateInstallDir trên macOS: thư mục bị bảo vệ", () => {
  const check = (dir: string) => validateInstallDir(dir, "/Users/an/src/bt", "darwin", "/Users/an");
  it.each(["/Users/an/Desktop", "/Users/an/Desktop/bt", "/Users/an/Documents/x/y", "/Users/an/Downloads/", "/users/an/downloads/bt"])("%s -> protected", (dir) => {
    expect(check(dir)).toEqual({ ok: false, reason: "protected" });
  });
  it.each(["/Users/an/bridge-tools", "/Users/an/DesktopX", "/opt/Documents/bt", "/Users/an/apps/Downloads"])("%s hợp lệ", (dir) => {
    expect(check(dir).ok).toBe(true);
  });
  it("nền khác không chặn", () => {
    expect(validateInstallDir("/home/a/Desktop/bt", "/home/a/src", "linux", "/home/a").ok).toBe(true);
  });
});

describe("FakeInstallFiles posix", () => {
  it("chép, lọc, xoá cây với phân tách /", () => {
    const files = new FakeInstallFiles([], path.posix);
    files.seed("/s/a/b.txt", "1");
    files.seed("/s/node_modules/x.js", "2");
    files.copyTree("/s", "/d", (rel) => !rel.startsWith("node_modules"));
    expect(files.readTextOrNull("/d/a/b.txt")).toBe("1");
    expect(files.exists("/d/node_modules/x.js")).toBe(false);
    files.removeTree("/d");
    expect(files.exists("/d/a/b.txt")).toBe(false);
  });
});
