import { describe, expect, it } from "vitest";
import { distroNames, WslDistroStatus, type RunWsl } from "./wsl-distro-status.ts";

const utf8 = (s: string) => new TextEncoder().encode(s);
const utf16 = (s: string) => new Uint8Array(Buffer.from(s, "utf16le"));
type Out = Awaited<ReturnType<RunWsl>>;

function status(running: Out, installed: Out) {
  const calls: string[][] = [];
  const run: RunWsl = async (args) => {
    calls.push([...args]);
    return args.includes("--running") ? running : installed;
  };
  return { distros: new WslDistroStatus(run), calls };
}
const ok = (stdout: Uint8Array): Out => ({ code: 0, stdout });

describe("trạng thái distro WSL (200 AC-9)", () => {
  it("đọc được cả UTF-8 lẫn UTF-16LE không BOM", () => {
    expect(distroNames(utf8("Ubuntu\r\ndocker-desktop\r\n"))).toEqual(["Ubuntu", "docker-desktop"]);
    expect(distroNames(utf16("Ubuntu\r\ndocker-desktop\r\n"))).toEqual(["Ubuntu", "docker-desktop"]);
  });

  it("đang chạy: hỏi một lần, tham số cố định, không có tên distro", async () => {
    const { distros, calls } = status(ok(utf16("Ubuntu\r\n")), null);
    expect(await distros.stateOf("ubuntu")).toBe("running");
    expect(calls).toEqual([["--list", "--running", "--quiet"]]);
  });

  it("không so theo tiền tố", async () => {
    expect(await status(ok(utf8("Ubuntu-24.04\n")), ok(utf8("Ubuntu-24.04\nUbuntu\n"))).distros.stateOf("Ubuntu")).toBe("stopped");
  });

  it("không distro nào chạy, dù wsl.exe báo mã lỗi kèm thông báo: stopped nếu đã cài", async () => {
    const { distros, calls } = status({ code: 1, stdout: utf16("There are no running distributions.\r\n") }, ok(utf16("Ubuntu\r\n")));
    expect(await distros.stateOf("Ubuntu")).toBe("stopped");
    expect(calls.flat()).not.toContain("Ubuntu");
  });

  it("không có trong danh sách đã cài: not_installed; không hỏi được: unknown", async () => {
    expect(await status(ok(utf8("")), ok(utf8("Debian\n"))).distros.stateOf("Ubuntu")).toBe("not_installed");
    expect(await status(null, null).distros.stateOf("Ubuntu")).toBe("unknown");
    expect(await status({ code: 1, stdout: utf8("") }, { code: 1, stdout: utf8("") }).distros.stateOf("Ubuntu")).toBe("unknown");
  });

  it("máy không có wsl.exe: unknown, không ném lỗi", async () => {
    if (process.platform === "win32") return;
    expect(await new WslDistroStatus().stateOf("Ubuntu")).toBe("unknown");
  });

  it("liệt kê distro đã cài và cái nào đang chạy; câu thông báo của wsl.exe không thành tên distro (203 AC-1)", async () => {
    expect(await status(ok(utf16("Ubuntu\r\n")), ok(utf16("Ubuntu\r\nDebian\r\n"))).distros.installed()).toEqual([{ name: "Ubuntu", running: true }, { name: "Debian", running: false }]);
    expect(await status({ code: 1, stdout: utf16("There are no running distributions.\r\n") }, ok(utf16("Ubuntu\r\n"))).distros.installed()).toEqual([{ name: "Ubuntu", running: false }]);
    expect(await status(null, null).distros.installed()).toBeNull();
    expect(await status(null, { code: 1, stdout: utf8("lỗi") }).distros.installed()).toBeNull();
  });
});
