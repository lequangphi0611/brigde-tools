import { describe, expect, it } from "vitest";
import { validateInstallDir } from "./install-dir.ts";

const SRC = "C:\\Users\\an\\Downloads\\brigde-tools-main";

describe("validateInstallDir (win32)", () => {
  it("thư mục mặc định hợp lệ, có dấu cách và ký tự Việt", () => {
    expect(validateInstallDir("C:\\tools\\bridge-tools", SRC, "win32")).toEqual({ ok: true, dir: "C:\\tools\\bridge-tools" });
    expect(validateInstallDir("D:\\công cụ\\bridge tools\\", SRC, "win32")).toEqual({ ok: true, dir: "D:\\công cụ\\bridge tools" });
  });
  it.each([
    ["tools\\bridge", "relative"],
    ["\\tools", "relative"],
    ["\\\\server\\share\\x", "unc"],
    ["//server/share", "unc"],
    [SRC, "inside_source"],
    [`${SRC}\\install`, "inside_source"],
    [SRC.toUpperCase() + "\\X", "inside_source"],
    ["C:\\Users\\an\\Downloads", "contains_source"],
    ["C:\\", "contains_source"],
  ])("%s -> %s", (dir, reason) => {
    expect(validateInstallDir(dir, SRC, "win32")).toEqual({ ok: false, reason });
  });
  it("tên cùng tiền tố không bị coi là lồng nhau", () => {
    expect(validateInstallDir(`${SRC}-old`, SRC, "win32").ok).toBe(true);
  });
});

describe("validateInstallDir (posix)", () => {
  it("kiểm theo posix", () => {
    expect(validateInstallDir("/opt/bt", "/home/a/src", "linux")).toEqual({ ok: true, dir: "/opt/bt" });
    expect(validateInstallDir("bt", "/home/a/src", "linux")).toEqual({ ok: false, reason: "relative" });
    expect(validateInstallDir("/home/a/src/x", "/home/a/src", "linux")).toEqual({ ok: false, reason: "inside_source" });
  });
});
