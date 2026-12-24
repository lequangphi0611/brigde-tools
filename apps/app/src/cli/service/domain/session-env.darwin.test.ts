import { describe, expect, it } from "vitest";
import { pickNodePath } from "./node-path.ts";
import { darwinPackageEnv, darwinServiceEnv } from "./service-env.ts";

const SOURCE = "/Users/an/src/bt";
const HOME = "/Users/an";
const realpathOf = (links: Record<string, string>) => (p: string) => {
  const real = links[p];
  if (real === undefined) throw new Error("ENOENT");
  return real;
};

describe("pickNodePath (AC-4)", () => {
  const CELLAR = "/opt/homebrew/Cellar/node/22.1.0/bin/node";
  const links = { [CELLAR]: CELLAR, "/opt/homebrew/bin/node": CELLAR, "/usr/local/bin/node": "/usr/local/node", "/tmp/shim/node": CELLAR, [`${SOURCE}/node_modules/.bin/node`]: CELLAR };

  it("chọn mục đầu trong PATH trỏ cùng file với execPath", () => {
    expect(pickNodePath({ execPath: CELLAR, pathEnv: "/usr/local/bin:/opt/homebrew/bin/:/usr/bin", sourceDir: SOURCE, realpath: realpathOf(links) })).toBe("/opt/homebrew/bin/node");
  });
  it("bỏ thư mục bị loại", () => {
    expect(pickNodePath({ execPath: CELLAR, pathEnv: `${SOURCE}/node_modules/.bin:/tmp/shim:rel/bin`, sourceDir: SOURCE, realpath: realpathOf(links) })).toBe(CELLAR);
  });
  it("không khớp hoặc không có PATH -> execPath", () => {
    expect(pickNodePath({ execPath: CELLAR, pathEnv: "/usr/local/bin:/nope", sourceDir: SOURCE, realpath: realpathOf(links) })).toBe(CELLAR);
    expect(pickNodePath({ execPath: CELLAR, pathEnv: undefined, sourceDir: SOURCE, realpath: realpathOf(links) })).toBe(CELLAR);
  });
});

describe("darwinServiceEnv (AC-3)", () => {
  const base = { homedir: HOME, sourceDir: SOURCE, nodePath: "/opt/homebrew/bin/node", execPath: "/opt/homebrew/Cellar/node/22/bin/node", dataDir: "/Users/an/.local/share/gh-issue-translator" };

  it("PATH: node, execPath, PATH phiên theo thứ tự, mặc định; không trùng, loại thư mục không bền", () => {
    const sessionPath = [
      "/Users/an/.volta/bin",
      "",
      "bin",
      ".",
      "/Users/an/src/bt/node_modules/.bin",
      "/x/node_modules/.bin",
      "/users/an/SRC/bt/tools",
      SOURCE,
      "/Users/an/.local/state/fnm_multishells/123/bin",
      "/tmp/a",
      "/private/tmp",
      "/var/folders/ab/T/x",
      "/private/var/folders/ab",
      "/usr/bin/",
      "/Users/an/.volta/bin",
      "/Users/an/Công cụ/bin",
      "/tmpfiles/bin",
    ].join(":");
    expect(darwinServiceEnv({ ...base, env: { PATH: sessionPath } })["PATH"]!.split(":")).toEqual([
      "/opt/homebrew/bin",
      "/opt/homebrew/Cellar/node/22/bin",
      "/Users/an/.volta/bin",
      "/usr/bin",
      "/Users/an/Công cụ/bin",
      "/tmpfiles/bin",
      "/usr/local/bin",
      "/Users/an/.local/bin",
      "/bin",
      "/usr/sbin",
      "/sbin",
    ]);
  });

  it("APP_DATA_DIR luôn là dataDir đã kiểm; GH_HOST chỉ khi phiên có", () => {
    expect(darwinServiceEnv({ ...base, env: { XDG_DATA_HOME: "/x" } })).toMatchObject({ APP_DATA_DIR: base.dataDir });
    expect(darwinServiceEnv({ ...base, env: {} })).not.toHaveProperty("GH_HOST");
    expect(darwinServiceEnv({ ...base, env: {}, ghHost: "gh.corp" })["GH_HOST"]).toBe("gh.corp");
  });

  it("chép CA/proxy và chỗ cấu hình; không bao giờ chép token hay biến khác", () => {
    const copied = {
      NODE_EXTRA_CA_CERTS: "/ca.pem",
      NODE_USE_ENV_PROXY: "1",
      NODE_USE_SYSTEM_CA: "1",
      HTTPS_PROXY: "http://u:p@proxy:1",
      HTTP_PROXY: "http://proxy:2",
      NO_PROXY: "localhost",
      https_proxy: "a",
      http_proxy: "b",
      no_proxy: "c",
      GH_CONFIG_DIR: "/gh",
      XDG_CONFIG_HOME: "/cfg",
      CLAUDE_CONFIG_DIR: "/claude",
    };
    const env = { ...copied, GH_TOKEN: "t", GITHUB_TOKEN: "t", GH_ENTERPRISE_TOKEN: "t", ANTHROPIC_API_KEY: "t", ANTHROPIC_AUTH_TOKEN: "t", XDG_DATA_HOME: "/x", SHELL: "/bin/zsh" };
    const out = darwinServiceEnv({ ...base, env });
    expect(Object.keys(out).sort()).toEqual([...Object.keys(copied), "PATH", "APP_DATA_DIR"].sort());
    expect(out).toMatchObject(copied);
    expect(darwinServiceEnv({ ...base, env: { HTTPS_PROXY: "" } })).not.toHaveProperty("HTTPS_PROXY");
  });
});

describe("darwinPackageEnv (182)", () => {
  it("biến của phiên, phủ bằng service.json.env; PATH đã ghi đứng trước PATH của phiên", () => {
    expect(darwinPackageEnv({ HOME: "/Users/an", PATH: "/usr/bin:/bin", HTTPS_PROXY: "cũ" }, { PATH: "/opt/homebrew/bin", HTTPS_PROXY: "http://proxy" })).toEqual({
      HOME: "/Users/an",
      PATH: "/opt/homebrew/bin:/usr/bin:/bin",
      HTTPS_PROXY: "http://proxy",
    });
  });
  it("thiếu một trong hai PATH: không có mục rỗng (mục rỗng nghĩa là thư mục hiện tại)", () => {
    expect(darwinPackageEnv({}, { PATH: "/a" })["PATH"]).toBe("/a");
    expect(darwinPackageEnv({ PATH: "/b" }, {})["PATH"]).toBe("/b");
  });
});
