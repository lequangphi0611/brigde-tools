import { describe, expect, it } from "vitest";
import { machineSettingsPaths, readMachineSettings } from "./machine-settings.ts";

const ADMIN = "https://litellm.noibo.example/v1";
const paths = { user: "/u/settings.json", managed: ["/m1.json", "/m2.json"] };
const fsOf = (files: Record<string, string>) => async (p: string) => files[p] ?? null;

describe("064 AC-10 settings máy", () => {
  it("user + managed: tên, enum, so khớp băm; không lộ giá trị", async () => {
    const files = {
      "/u/settings.json": JSON.stringify({
        env: { ANTHROPIC_BASE_URL: `${ADMIN}/`, ANTHROPIC_AUTH_TOKEN: "sk-u-SECRET", "lowercase-bad": "x", "weird name": "y" },
        apiKeyHelper: "/bin/helper.sh", hooks: { UserPromptSubmit: [], "bad hook!": [] },
      }),
      "/m2.json": JSON.stringify({
        env: { ANTHROPIC_BASE_URL: "https://other.example" }, allowedProviders: ["customEndpoint", "https://evil.example"],
        forceLoginMethod: "console", forceLoginOrgUUID: "123e4567-e89b-12d3-a456-426614174000",
      }),
    };
    const r = await readMachineSettings({ readFile: fsOf(files), paths, adminBaseUrl: ADMIN });
    expect(r.user).toMatchObject({
      state: "present", envNames: ["ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL"], envOther: 2, baseUrl: "same", apiKeyHelper: true, hooks: ["UserPromptSubmit"],
    });
    expect(r.managed).toMatchObject({
      state: "present", envNames: ["ANTHROPIC_BASE_URL"], envOther: 0, baseUrl: "different", allowedProviders: ["customEndpoint", "other"],
      forceLoginMethod: "console", forceLoginOrgUUID: "set",
    });
    const dump = JSON.stringify(r);
    for (const secret of ["sk-u-SECRET", "other.example", "123e4567", "litellm", "helper.sh", "evil.example", "bad hook", "weird"]) expect(dump).not.toContain(secret);
  });

  it("file không có → absent; JSON hỏng → invalid; không phải object → invalid", async () => {
    expect((await readMachineSettings({ readFile: fsOf({}), paths, adminBaseUrl: ADMIN })).user.state).toBe("absent");
    const bad = await readMachineSettings({ readFile: fsOf({ "/u/settings.json": "{oops", "/m1.json": "[1]" }), paths, adminBaseUrl: ADMIN });
    expect(bad.user.state).toBe("invalid");
    expect(bad.managed.state).toBe("invalid");
    expect((await readMachineSettings({ readFile: async () => Promise.reject(new Error("EACCES")), paths, adminBaseUrl: ADMIN })).user.state).toBe("invalid");
  });

  it("managed: file đầu tiên present thắng; không có URL → none; BOM được bỏ", async () => {
    const r = await readMachineSettings({ readFile: fsOf({ "/m1.json": "\uFEFF" + JSON.stringify({ env: {} }), "/m2.json": "{bad" }), paths, adminBaseUrl: ADMIN });
    expect(r.managed).toMatchObject({ state: "present", baseUrl: "none", envNames: [], forceLoginOrgUUID: "unset", apiKeyHelper: false });
  });

  it("đường dẫn theo nền tảng (Windows đọc cả hai chỗ managed)", () => {
    const w = machineSettingsPaths("win32", { USERPROFILE: "C:\\Users\\a" }, "C:\\Users\\b");
    expect(w.user).toBe("C:\\Users\\a\\.claude\\settings.json");
    expect(w.managed).toEqual(["C:\\Program Files\\ClaudeCode\\managed-settings.json", "C:\\ProgramData\\ClaudeCode\\managed-settings.json"]);
    expect(machineSettingsPaths("linux", {}, "/home/a").managed).toEqual(["/etc/claude-code/managed-settings.json"]);
  });
});
