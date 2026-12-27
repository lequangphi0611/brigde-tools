import { describe, expect, it } from "vitest";
import { childPath, parseSessionSource } from "./session-source.ts";

const reasonOf = (raw: string, platform: string): string => {
  const r = parseSessionSource(raw, platform);
  return r.ok ? `ok:${r.source.environment}` : r.reason;
};

describe("nguồn session trên Windows (200 AC-1)", () => {
  it.each([
    ["C:\\Users\\ten\\.claude\\projects", "C:\\Users\\ten\\.claude\\projects"],
    ["C:/Users/ten/.claude/projects/", "C:\\Users\\ten\\.claude\\projects"],
    // pnpm trên Windows nhân đôi dấu `\` trong tham số.
    ["C:\\\\Users\\\\ten\\\\.claude\\\\projects", "C:\\Users\\ten\\.claude\\projects"],
    ["D:\\Tên có dấu\\projects", "D:\\Tên có dấu\\projects"],
  ])("ổ đĩa %j", (raw, path) => {
    expect(parseSessionSource(raw, "win32")).toEqual({ ok: true, source: { path, environment: "windows", distro: null, separator: "\\" } });
  });

  it.each([
    "\\\\wsl.localhost\\Ubuntu-24.04\\home\\ten\\.claude\\projects",
    "//wsl.localhost/Ubuntu-24.04/home/ten/.claude/projects",
    "\\\\\\\\wsl.localhost\\\\Ubuntu-24.04\\\\home\\\\ten\\\\.claude\\\\projects",
  ])("WSL %j", (raw) => {
    expect(parseSessionSource(raw, "win32")).toEqual({
      ok: true,
      source: { path: "\\\\wsl.localhost\\Ubuntu-24.04\\home\\ten\\.claude\\projects", environment: "wsl", distro: "Ubuntu-24.04", separator: "\\" },
    });
  });

  it.each(["\\wsl.localhost\\Ubuntu\\home\\ten", "/wsl.localhost/Ubuntu/home/ten", "wsl.localhost\\Ubuntu\\home\\ten", "\\WSL.localhost\\\\Ubuntu\\\\home\\\\ten"])("mất dấu phân cách ở đầu, máy đúng là WSL thì thêm lại: %j", (raw) => {
    const r = parseSessionSource(raw, "win32");
    expect(r).toMatchObject({ ok: true, repaired: true, source: { environment: "wsl", distro: "Ubuntu" } });
    expect(r.ok && r.source.path.toLowerCase()).toBe("\\\\wsl.localhost\\ubuntu\\home\\ten");
  });

  it.each([
    ["\\maychu\\share\\x", "not_absolute"],
    ["maychu\\share\\x", "not_absolute"],
    ["\\wsl.localhost.evil.io\\Ubuntu\\x", "not_absolute"],
    ["\\evil.wsl.localhost\\Ubuntu\\x", "not_absolute"],
    ["\\wsl.localhost@80\\Ubuntu\\x", "not_absolute"],
    ["wsl.localhostUbuntuhometen", "not_absolute"],
    ["\\wsl.localhost\\..\\maychu\\x", "dot_segment"],
    ["\\wsl.localhost\\Ubuntu", "too_broad"],
  ])("không đoán máy khác, không nới luật nào khi thêm lại: %j vì %s", (raw, reason) => expect(reasonOf(raw, "win32")).toBe(reason));

  it.each(["~/.claude/projects", "~", "%USERPROFILE%\\.claude\\projects", "$HOME/.claude", "$env:USERPROFILE\\.claude", "${HOME}/x"])("ký hiệu viết tắt chưa được đổi: %j", (raw) => {
    for (const platform of ["win32", "darwin", "linux"]) expect(reasonOf(raw, platform)).toBe("unexpanded");
  });

  it("wsl$ cũng là WSL", () => expect(reasonOf("\\\\wsl$\\Debian\\home\\a", "win32")).toBe("ok:wsl"));

  it.each([
    ["\\\\maychu\\share\\x", "network_path"],
    ["//10.0.0.1/c$/x", "network_path"],
    ["\\\\\\\\maychu\\\\share\\\\x", "network_path"],
    ["\\\\wsl.localhost.evil.io\\Ubuntu\\x", "network_path"],
    ["\\\\evil.wsl.localhost\\Ubuntu\\x", "network_path"],
    ["\\\\wsl.localhost@80\\Ubuntu\\x", "network_path"],
    ["\\\\?\\C:\\x", "device_path"],
    ["\\\\?\\UNC\\maychu\\share", "device_path"],
    ["\\\\\\\\?\\\\UNC\\\\maychu\\\\share", "device_path"],
    ["\\\\.\\pipe\\x", "device_path"],
    ["\\\\wsl.localhost\\..\\maychu\\x", "dot_segment"],
    ["\\\\wsl.localhost\\Ubuntu\\home\\..\\x", "dot_segment"],
    ["\\\\wsl.localhost\\U buntu\\x", "distro_invalid"],
    ["\\\\wsl.localhost", "distro_invalid"],
    ["\\\\wsl.localhost\\Ubuntu", "too_broad"],
    ["C:\\", "too_broad"],
    ["C:\\a\\..\\b", "dot_segment"],
    ["C:\\a:stream", "invalid_char"],
    ['C:\\a"', "invalid_char"],
    ["C:projects", "not_absolute"],
    ["projects\\x", "not_absolute"],
    ["\\projects", "not_absolute"],
    ["/home/ten/.claude/projects", "wrong_platform"],
    ["C:\\a\u0000b", "invalid_char"],
    ["", "empty"],
    [`C:\\${"a".repeat(1100)}`, "too_long"],
  ])("từ chối %j vì %s", (raw, reason) => expect(reasonOf(raw, "win32")).toBe(reason));
});

describe("nguồn session trên Mac và Linux (200 AC-1)", () => {
  it("đường dẫn tuyệt đối", () => {
    expect(parseSessionSource("/Users/ten//.claude/projects/", "darwin")).toEqual({
      ok: true,
      source: { path: "/Users/ten/.claude/projects", environment: "mac", distro: null, separator: "/" },
    });
    expect(reasonOf("/home/ten/.claude/projects", "linux")).toBe("ok:linux");
  });

  it.each([
    ["C:\\Users\\ten", "wrong_platform"],
    ["\\\\wsl.localhost\\Ubuntu\\home", "wrong_platform"],
    ["//maychu/share", "network_path"],
    ["ten/.claude/projects", "not_absolute"],
    ["/a/../b", "dot_segment"],
    ["/", "too_broad"],
  ])("từ chối %j vì %s", (raw, reason) => expect(reasonOf(raw, "darwin")).toBe(reason));
});

it("nối tên con bằng dấu phân cách của nguồn", () => {
  const win = parseSessionSource("C:/a", "win32");
  const mac = parseSessionSource("/a", "darwin");
  expect(win.ok && childPath(win.source, win.source.path, "b")).toBe("C:\\a\\b");
  expect(mac.ok && childPath(mac.source, mac.source.path, "b")).toBe("/a/b");
});
