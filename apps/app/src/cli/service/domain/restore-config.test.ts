import { describe, expect, it } from "vitest";
import { carriedServiceEnv, hasWindowsPath, missingNetworkEnv, preferSessionEnv, restoredAppConfig, restoredClaudeConfig } from "./restore-config.ts";
import { parseRestoreState, serializeRestoreState, type PendingRestore } from "./restore-state.ts";

describe("hasWindowsPath", () => {
  it.each(["C:\\Users\\an\\ca.pem", "d:/ca.pem", "\\\\may-chu\\ca", "--require C:\\x.js", "a;C:\\b", '"C:\\Program Files\\x"', "--config=C:/x"])("%s: có", (v) => expect(hasWindowsPath(v)).toBe(true));
  it.each(["http://proxy:8080", "https://a:b@proxy", "/Users/an/ca.pem", "localhost,127.0.0.1", "", "C:", "abc:/x", "a\\b"])("%s: không", (v) => expect(hasWindowsPath(v)).toBe(false));
});

describe("biến của service.json cũ (180, AC-9)", () => {
  it("bỏ thứ máy mới tự đặt, đường dẫn Windows và biến bí mật; giữ phần còn lại", () => {
    expect(
      carriedServiceEnv({
        GH_HOST: "ghes.example",
        APP_DATA_DIR: "D:\\data",
        Path: "C:\\Windows",
        HTTPS_PROXY: "http://u:p@proxy:8080",
        NODE_EXTRA_CA_CERTS: "C:\\ca.pem",
        GH_TOKEN: "bi-mat",
        anthropic_api_key: "bi-mat",
        TZ: "Asia/Ho_Chi_Minh",
      }),
    ).toEqual({ env: { HTTPS_PROXY: "http://u:p@proxy:8080", TZ: "Asia/Ho_Chi_Minh" }, dropped: ["NODE_EXTRA_CA_CERTS", "GH_TOKEN", "anthropic_api_key"] });
  });
});

describe("config.json (180, AC-9)", () => {
  const old = JSON.stringify({ claudeCliConfig: "D:\\cfg\\claude.json", lan: { enabled: true, hosts: ["may-cu"] }, khoaLa: [1], ghHost: "cu.example" });
  it("bỏ claudeCliConfig, máy chủ của service.json thắng, khoá khác giữ nguyên", () => {
    expect(JSON.parse(restoredAppConfig("\uFEFF" + old, " moi.example ")!)).toEqual({ lan: { enabled: true, hosts: ["may-cu"] }, khoaLa: [1], ghHost: "moi.example" });
  });
  it("service.json không có máy chủ: giữ ghHost đang có", () => {
    for (const host of [undefined, "", "  "]) expect(JSON.parse(restoredAppConfig(old, host)!)).toMatchObject({ ghHost: "cu.example" });
  });
  it("không phải object JSON → null", () => {
    for (const text of ["{", "[]", "null", '"x"']) expect(restoredAppConfig(text, "a")).toBeNull();
  });
});

describe("cấu hình Claude CLI (180, AC-9)", () => {
  const rewrite = (config: unknown, settingsPath: string | null = "/data/claude-settings.json") => {
    const r = restoredClaudeConfig({ text: JSON.stringify(config), claudePath: "/Users/an/.local/bin/claude", settingsPath })!;
    return { ...r, text: undefined, config: JSON.parse(r.text) as Record<string, unknown> };
  };

  it("đổi command và --settings, giữ khoá khác", () => {
    const r = rewrite({ command: "C:\\Users\\an\\.local\\bin\\claude.exe", args: ["--model", "sonnet", "--settings", "C:\\s.json"], timeoutSeconds: 300, env: { ANTHROPIC_AUTH_TOKEN: "t" } });
    expect(r.config).toEqual({ command: "/Users/an/.local/bin/claude", args: ["--model", "sonnet", "--settings", "/data/claude-settings.json"], timeoutSeconds: 300, env: { ANTHROPIC_AUTH_TOKEN: "t" } });
    expect(r).toMatchObject({ droppedEnv: [], needsCheck: false });
  });

  it("node + cli.js: bỏ cli.js; dạng --settings=…", () => {
    expect(rewrite({ command: "C:\\Program Files\\nodejs\\node.exe", args: ["C:\\npm\\claude-code\\cli.js", "--settings=C:\\s.json"] }).config).toMatchObject({ args: ["--settings", "/data/claude-settings.json"] });
    expect(rewrite({ command: "C:\\claude.exe", args: ["x.js"] }).config).toMatchObject({ args: ["x.js"] });
  });

  it("gói không có file settings: bỏ cờ và nhắc xem lại; JSON viết thẳng thì giữ", () => {
    expect(rewrite({ command: "claude", args: ["--settings", "C:\\s.json", "--model", "opus"] }, null)).toMatchObject({ config: { args: ["--model", "opus"] }, needsCheck: true });
    expect(rewrite({ command: "claude", args: ["--settings", '{"a":1}'] }, null)).toMatchObject({ config: { args: ["--settings", '{"a":1}'] }, needsCheck: false });
  });

  it("đường dẫn Windows còn lại: biến bị bỏ, đối số thì nhắc xem lại", () => {
    const r = rewrite({ command: "claude", args: ["--debug-file", "D:\\log.txt"], env: { NODE_EXTRA_CA_CERTS: "C:\\ca.pem", HTTPS_PROXY: "http://p" } });
    expect(r).toMatchObject({ droppedEnv: ["NODE_EXTRA_CA_CERTS"], needsCheck: true, config: { env: { HTTPS_PROXY: "http://p" } } });
  });

  it("không phải object JSON → null", () => {
    expect(restoredClaudeConfig({ text: "{", claudePath: "/x", settingsPath: null })).toBeNull();
  });
});

describe("biến CA/proxy còn thiếu (180, AC-10)", () => {
  it("chỉ nêu biến máy cũ có mà bản cài không có; không phân biệt hoa/thường, giá trị rỗng coi như không có", () => {
    expect(missingNetworkEnv(["HTTPS_PROXY", "NO_PROXY", "NODE_EXTRA_CA_CERTS"], { https_proxy: "http://p", NO_PROXY: "", NODE_EXTRA_CA_CERTS: "/ca" })).toEqual(["NO_PROXY"]);
  });

  it("biến mang sang: phiên có cùng tên thì lấy của phiên, kể cả khác hoa/thường; rỗng thì giữ giá trị cũ", () => {
    expect(preferSessionEnv({ TZ: "Asia/Ho_Chi_Minh", HTTPS_PROXY: "http://cu", NO_PROXY: "a" }, { TZ: "UTC", https_proxy: "http://moi", NO_PROXY: "", KHAC: "x" })).toEqual({ TZ: "UTC", HTTPS_PROXY: "http://moi", NO_PROXY: "a" });
  });
});

describe("restore.json", () => {
  const pending: PendingRestore = { packageId: "ab", name: "bridge-tools-move-20270102-030405", port: 4317, done: false, commit: null, env: { TZ: "x" }, droppedEnv: ["A"], networkEnv: ["NO_PROXY"], claudeConfig: '{"env":{"T":"bi-mat"}}', claudeSettings: true };
  it("ghi rồi đọc lại; xong thì không còn gì ngoài danh tính gói và cổng", () => {
    expect(parseRestoreState(serializeRestoreState(pending))).toEqual(pending);
    const done = serializeRestoreState({ ...pending, done: true });
    expect(JSON.parse(done)).toEqual({ format: 1, packageId: "ab", name: pending.name, port: 4317, done: true });
    expect(parseRestoreState(done)).toEqual({ packageId: "ab", name: pending.name, port: 4317, done: true });
  });
  it("thiếu, hỏng, sai dạng → null", () => {
    for (const text of [null, "", "{", "null", "{}", serializeRestoreState(pending).replace('"format": 1', '"format": 2'), serializeRestoreState(pending).replace('"claudeSettings": true', '"claudeSettings": 1')]) expect(parseRestoreState(text)).toBeNull();
  });
});
