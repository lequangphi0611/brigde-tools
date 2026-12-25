import { describe, expect, it } from "vitest";
import { DEFAULT_CLAUDE_CLI_CONFIG, loadAppConfig, readConfigGhHost } from "./app-config.ts";

const load = (content: string | null, dataDir = "/data") =>
  loadAppConfig({
    dataDir,
    readFile: () => {
      if (content === null) throw Object.assign(new Error("x"), { code: "ENOENT" });
      return content;
    },
  });

const base = { project: { owner: "acme-secret", number: 12 } };
const failField = (v: unknown) => {
  const r = load(JSON.stringify(v));
  expect(r.ok).toBe(false);
  return r.ok ? "" : JSON.stringify(r.error);
};

describe("AppConfig (AC-1)", () => {
  it("mặc định khi chỉ khai owner và number", () => {
    const r = load(JSON.stringify(base));
    expect(r).toEqual({
      ok: true,
      config: {
        projects: [{ owner: "acme-secret", ownerType: "org", number: 12, statusField: "Status", closedStatuses: [] }],
        pollIntervalMin: 5,
        claudeCliConfig: DEFAULT_CLAUDE_CLI_CONFIG,
        translationQueue: { maxAttempts: 3, retryBaseDelaySec: 60, retryMaxDelaySec: 1800 },
        network: { kind: "loopback" },
      },
    });
  });

  it("032 AC-1/AC-2: khoá lan → network", () => {
    const net = (lan: unknown) => { const r = load(JSON.stringify({ ...base, lan })); return r.ok ? r.config.network : r; };
    expect(net(undefined)).toEqual({ kind: "loopback" });
    expect(net({ enabled: false, hosts: ["bridge-pc"] })).toEqual({ kind: "loopback" });
    expect(net({ enabled: true, hosts: [" Bridge-PC ", "192.168.1.20"] })).toEqual({ kind: "lan", hosts: ["bridge-pc", "192.168.1.20"] });
  });

  it("032 AC-3: lan sai → config_invalid field=lan…", () => {
    const err = (lan: unknown) => { const r = load(JSON.stringify({ ...base, lan })); return r.ok ? "ok" : r.error; };
    expect(err({ enabled: true })).toEqual({ code: "config_invalid", field: "lan.hosts" });
    expect(err({ enabled: "yes", hosts: ["a"] })).toEqual({ code: "config_invalid", field: "lan.enabled" });
    expect(err({ enabled: true, hosts: ["a", "A"] })).toEqual({ code: "config_invalid", field: "lan.hosts.1" });
    expect(err("x")).toEqual({ code: "config_invalid", field: "lan" });
  });

  it("ownerType user, khoá lạ bị bỏ qua, BOM được chấp nhận", () => {
    const r = load("﻿" + JSON.stringify({ ...base, project: { ...base.project, ownerType: "user" }, extra: 1 }));
    expect(r.ok && r.config.projects[0]?.ownerType).toBe("user");
  });

  it("claudeCliConfig tương đối tính từ dataDir", () => {
    const r = load(JSON.stringify({ ...base, claudeCliConfig: "c.json" }), "/data");
    expect(r.ok && r.config.claudeCliConfig).toBe("/data/c.json");
  });

  it("claudeCliConfig win32: tuyệt đối giữ nguyên, \\x.json (không ổ đĩa) coi là tương đối", () => {
    const at = (v: string) => loadAppConfig({ dataDir: "C:\\data", platform: "win32", readFile: () => JSON.stringify({ ...base, claudeCliConfig: v }) });
    const abs = at("D:\\cfg\\c.json");
    expect(abs.ok && abs.config.claudeCliConfig).toBe("D:\\cfg\\c.json");
    const rel = at("\\x.json");
    expect(rel.ok && rel.config.claudeCliConfig).toBe("C:\\x.json");
    const rel2 = at("sub\\c.json");
    expect(rel2.ok && rel2.config.claudeCliConfig).toBe("C:\\data\\sub\\c.json");
  });

  it("không có file: config_missing kèm đường dẫn", () => {
    expect(load(null)).toEqual({ ok: false, error: { code: "config_missing", path: "/data/config.json" } });
  });

  it("không phải JSON hoặc là mảng: field (root)", () => {
    expect(load("{nope")).toEqual({ ok: false, error: { code: "config_invalid", field: "(root)" } });
    expect(load("[]")).toEqual({ ok: false, error: { code: "config_invalid", field: "(root)" } });
  });

  it.each([
    [{ project: { owner: "secret-o", number: "12" } }, "project.number"],
    [{ ...base, pollIntervalMin: 0 }, "pollIntervalMin"],
    [{ ...base, pollIntervalMin: 61 }, "pollIntervalMin"],
    [{ ...base, pollIntervalMin: 2.5 }, "pollIntervalMin"],
    [{ project: { ...base.project, closedStatuses: [""] } }, "project.closedStatuses.0"],
    [{ project: { number: 3 } }, "project.owner"],
  ])("sai field %#", (v, field) => {
    const err = failField(v);
    expect(err).toContain(`"field":"${field}"`);
    expect(err).not.toContain("secret");
  });
});

describe("AppConfig không có project (022 AC-1, AC-2)", () => {
  it.each([[{}], [{ pollIntervalMin: 2 }], [{ translationQueue: { maxAttempts: 4 } }]])("project = null %#", (v) => {
    const r = load(JSON.stringify(v));
    expect(r.ok && r.config.projects).toEqual([]);
    expect(r.ok && r.config.pollIntervalMin).toBe((v as { pollIntervalMin?: number }).pollIntervalMin ?? 5);
    expect(r.ok && r.config.claudeCliConfig).toBe(DEFAULT_CLAUDE_CLI_CONFIG);
    expect(r.ok && r.config.translationQueue.maxAttempts).toBe((v as { translationQueue?: { maxAttempts: number } }).translationQueue?.maxAttempts ?? 3);
  });

  it.each([
    [{ project: null }, "project"],
    [{ project: "x" }, "project"],
    [{ project: [] }, "project"],
    [{ project: {} }, "project.owner"],
    [{ project: { owner: "o", number: "12" } }, "project.number"],
  ])("có project nhưng sai %#", (v, field) => {
    expect(failField(v)).toContain(`"field":"${field}"`);
  });

  it("thiếu file vẫn config_missing; JSON hỏng vẫn (root)", () => {
    expect(load(null)).toMatchObject({ ok: false, error: { code: "config_missing" } });
    expect(load("{x")).toEqual({ ok: false, error: { code: "config_invalid", field: "(root)" } });
  });
});

describe("AppConfig translationQueue (006c AC-1)", () => {
  const q = (translationQueue: unknown) => ({ ...base, translationQueue });
  it("chỉ có maxAttempts: hai trường còn lại theo mặc định", () => {
    const r = load(JSON.stringify(q({ maxAttempts: 5 })));
    expect(r.ok && r.config.translationQueue).toEqual({ maxAttempts: 5, retryBaseDelaySec: 60, retryMaxDelaySec: 1800 });
  });
  it("khối rỗng = mặc định", () => {
    const r = load(JSON.stringify(q({})));
    expect(r.ok && r.config.translationQueue).toEqual({ maxAttempts: 3, retryBaseDelaySec: 60, retryMaxDelaySec: 1800 });
  });
  it.each([
    [{ maxAttempts: 0 }, "maxAttempts"],
    [{ maxAttempts: 11 }, "maxAttempts"],
    [{ maxAttempts: 2.5 }, "maxAttempts"],
    [{ maxAttempts: "3" }, "maxAttempts"],
    [{ retryBaseDelaySec: 9 }, "retryBaseDelaySec"],
    [{ retryBaseDelaySec: 30.5 }, "retryBaseDelaySec"],
    [{ retryMaxDelaySec: 86401 }, "retryMaxDelaySec"],
    [{ retryBaseDelaySec: 600, retryMaxDelaySec: 300 }, "retryMaxDelaySec"],
  ])("%j → field translationQueue.%s, không chứa giá trị nhập", (input, field) => {
    const out = failField(q(input));
    expect(out).toContain(`"field":"translationQueue.${field}"`);
    for (const value of Object.values(input)) expect(out).not.toContain(String(value));
  });
  it("không phải object → field translationQueue", () => {
    expect(failField(q(5))).toContain('"field":"translationQueue"');
  });
});

describe("013a AC-1 projects là mảng", () => {
  const cfg = (v: unknown) => load(JSON.stringify(v));
  it("hai phần tử theo thứ tự, mặc định như 005c", () => {
    const r = cfg({ projects: [{ owner: "a", number: 1 }, { owner: "b", ownerType: "user", number: 2, closedStatuses: ["Done"] }] });
    expect(r.ok && r.config.projects).toEqual([
      { owner: "a", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [] },
      { owner: "b", ownerType: "user", number: 2, statusField: "Status", closedStatuses: ["Done"] },
    ]);
  });
  it("khoá project cũ = mảng một phần tử; {} hoặc projects [] = rỗng", () => {
    const r = cfg({ project: { owner: "a", number: 1 } });
    expect(r.ok && r.config.projects).toEqual([{ owner: "a", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [] }]);
    expect(cfg({})).toMatchObject({ ok: true, config: { projects: [] } });
    expect(cfg({ projects: [] })).toMatchObject({ ok: true, config: { projects: [] } });
  });
  it("lỗi: cả hai khoá, trùng, field con sai, project null, thiếu file", () => {
    expect(failField({ project: { owner: "a", number: 1 }, projects: [] })).toContain('"field":"projects"');
    expect(failField({ projects: [{ owner: "a", number: 1 }, { owner: "a", ownerType: "org", number: 1 }] })).toContain('"field":"projects.1"');
    expect(failField({ projects: [{ owner: "a", number: "1" }] })).toContain('"field":"projects.0.number"');
    expect(failField({ project: null })).toContain('"field":"project"');
    expect(load(null)).toMatchObject({ ok: false, error: { code: "config_missing" } });
  });
});

describe("121 AC-3: khối translator", () => {
  it("khối hợp lệ hoặc vắng thì nạp được", () => {
    expect(load(JSON.stringify({ ...base, translator: { maxOutputTokens: 40000, timeoutSeconds: 1200 } })).ok).toBe(true);
    expect(load(JSON.stringify(base)).ok).toBe(true);
  });
  it.each([
    [{ maxOutputTokens: 500 }, "translator.maxOutputTokens"],
    [{ maxOutputTokens: 64001 }, "translator.maxOutputTokens"],
    [{ maxOutputTokens: 1.5 }, "translator.maxOutputTokens"],
    [{ maxOutputTokens: "32768" }, "translator.maxOutputTokens"],
    [{ timeoutSeconds: 9 }, "translator.timeoutSeconds"],
    [{ timeoutSeconds: 1801 }, "translator.timeoutSeconds"],
    ["x", "translator"],
    [[], "translator"],
  ])("%j → config_invalid field=%s, không lộ giá trị", (translator, field) => {
    const r = load(JSON.stringify({ ...base, translator }));
    expect(r).toEqual({ ok: false, error: { code: "config_invalid", field } });
  });
});

describe("AppConfig ghHost (181 AC-4)", () => {
  it.each(["ghes.example", "ghes.example:8443", "  ghes.example  "])("hợp lệ %j (bỏ khoảng trắng hai đầu)", (value) => {
    const r = load(JSON.stringify({ ghHost: value, ghHostRenamedFrom: value }));
    expect(r.ok && r.config.ghHost).toBe(value.trim());
    expect(r.ok && r.config.ghHostRenamedFrom).toBe(value.trim());
  });

  it("không có khoá thì không có trường", () => {
    const r = load("{}");
    expect(r.ok && ("ghHost" in r.config || "ghHostRenamedFrom" in r.config)).toBe(false);
  });

  it.each(["https://secret.example", "secret.example/", "secret example", "", "   ", 7, null, "user@secret.example", "secret.example:", "secret.example:123456", "secret.example:x", "-secret.example", "secret.example?a", "secret\\example", "máy.example"])(
    "sai %j: field đúng khoá, không lộ giá trị",
    (value) => {
      expect(load(JSON.stringify({ ghHost: value }))).toEqual({ ok: false, error: { code: "config_invalid", field: "ghHost" } });
    },
  );

  it("ghHostRenamedFrom chỉ cần khác rỗng: giá trị cũ có thể đến từ biến GH_HOST không được kiểm", () => {
    const r = load(JSON.stringify({ ghHostRenamedFrom: " https://old.example/ " }));
    expect(r.ok && r.config.ghHostRenamedFrom).toBe("https://old.example/");
    for (const value of ["", "   ", 7]) expect(load(JSON.stringify({ ghHostRenamedFrom: value }))).toEqual({ ok: false, error: { code: "config_invalid", field: "ghHostRenamedFrom" } });
  });
});

describe("readConfigGhHost (181 AC-3, AC-6)", () => {
  const read = (content: string | null) =>
    readConfigGhHost("/data", () => {
      if (content === null) throw Object.assign(new Error("x"), { code: "ENOENT" });
      return content;
    });

  it("đọc riêng khoá ghHost, khoá khác sai cũng được", () => {
    expect(read('\uFEFF{"ghHost":" ghes.example ","pollIntervalMin":0}')).toEqual({ kind: "set", host: "ghes.example" });
  });
  it("thiếu file, JSON hỏng, không phải object, thiếu khoá: absent", () => {
    for (const c of [null, "{nope", "[]", "null", "{}"]) expect(read(c)).toEqual({ kind: "absent" });
  });
  it("khoá sai định dạng: invalid", () => {
    expect(read('{"ghHost":"https://x"}')).toEqual({ kind: "invalid" });
  });
});
