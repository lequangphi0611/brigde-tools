import { describe, expect, it } from "vitest";
import type { Deps } from "./composition-root.ts";
import { wireMain } from "./main-wiring.ts";
import { StorageError } from "./shared/infrastructure/sqlite/storage-error.ts";
import type { BuildInfo } from "./shared/infrastructure/build-info.ts";
import type { StartupResult } from "./startup.ts";

const clock = { now: () => new Date("2026-12-01T00:00:00.000Z") };
const checkEnvironment = async () => ({}) as never;
const environmentChecks = { run: async () => ({}) as never };
const STATE_LINE = "[auth] STATE setup_required — mở http://localhost:4317/setup trên máy này";
const fakeDeps = (extra: object = {}) => ({ storage: { close() {} }, environmentChecks, checkEnvironment, identity: { authState: { accountCount: () => 0 } }, networkMode: () => ({ kind: "loopback" }), ...extra }) as unknown as Deps;

function setup(mode: string | undefined, started?: StartupResult, buildInfo: BuildInfo = { version: "dev", commit: null }) {
  const created: string[] = [];
  const out: string[] = [];
  const written: string[] = [];
  const built: { mode: string | undefined; real: unknown }[] = [];
  const result = wireMain({
    mode,
    port: 4317,
    startup: () => started ?? { ok: false, lines: ["x"], exitCode: 1 },
    createFileLog: (o) => (created.push(o.dir), { filePath: `${o.dir}/app.log`, write: (l) => void written.push(l) }),
    clock,
    buildInfo,
    out: (l) => void out.push(l),
    buildDeps: ((m: string | undefined, real: unknown) => (built.push({ mode: m, real }), fakeDeps(m === "fake" ? { harness: {} } : {}))) as never,
  });
  return { result, created, out, written, built };
}

const okStart = { ok: true, dataDir: "/data", config: {}, storage: {}, instanceLock: { release() {} }, ghHost: { host: "ghes.example", source: "env", mismatch: false } } as unknown as StartupResult;

describe("wireMain [auth] STATE (029 AC-17)", () => {
  it("có tài khoản in ready accounts=<n>; fake không in", () => {
    const out: string[] = [];
    wireMain({
      mode: undefined, port: 4317, startup: () => okStart, createFileLog: (o) => ({ filePath: `${o.dir}/app.log`, write: () => {} }), clock, buildInfo: { version: "dev", commit: null }, out: (l) => void out.push(l),
      buildDeps: (() => fakeDeps({ identity: { authState: { accountCount: () => 2 } } })) as never,
    });
    expect(out).toContain("[auth] STATE ready accounts=2");
    const fakeOut: string[] = [];
    wireMain({ mode: "fake", port: 4317, startup: () => okStart, createFileLog: () => ({ filePath: "", write: () => {} }), clock, buildInfo: { version: "dev", commit: null }, out: (l) => void fakeOut.push(l), buildDeps: (() => fakeDeps({ harness: {} })) as never });
    expect(fakeOut).toEqual([]);
  });
});

describe("wireMain bind + dòng [startup] network (032 AC-5, AC-6)", () => {
  const lanDeps = () => fakeDeps({ networkMode: () => ({ kind: "lan", hosts: ["bridge-pc", "10.1.2.3", "x"] }) });
  const wire = (mode: string | undefined, deps: Deps, written: string[] = []) =>
    wireMain({
      mode, port: 4317, startup: () => okStart, createFileLog: (o) => ({ filePath: `${o.dir}/app.log`, write: (l) => void written.push(l) }), clock, buildInfo: { version: "dev", commit: null }, out: () => {},
      buildDeps: (() => deps) as never,
    });

  it("AC-5 loopback: bind 127.0.0.1, hai dòng đúng mẫu", () => {
    const r = wire(undefined, fakeDeps());
    expect(r.ok && r.bind).toBe("127.0.0.1");
    expect(r.ok && r.listenLines).toEqual(["[startup] network=loopback bind=127.0.0.1 port=4317", "listening on http://127.0.0.1:4317 (adapters=real)"]);
  });

  it("AC-5 lan: bind 0.0.0.0, dòng không chứa host/IP, ghi được vào app.log qua log", () => {
    const written: string[] = [];
    const r = wire(undefined, lanDeps(), written);
    if (!r.ok) throw new Error("wire");
    expect(r.bind).toBe("0.0.0.0");
    expect(r.listenLines).toEqual(["[startup] network=lan bind=0.0.0.0 port=4317 hosts=3", "listening on http://0.0.0.0:4317 (adapters=real)"]);
    for (const l of r.listenLines) {
      r.log(l);
      for (const secret of ["bridge-pc", "10.1.2.3"]) expect(l).not.toContain(secret);
    }
    expect(written).toEqual(expect.arrayContaining(r.listenLines as string[]));
  });

  it("AC-6 fake: luôn 127.0.0.1 dù deps (harness) đang ở chế độ lan", () => {
    const r = wire("fake", fakeDeps({ harness: {}, networkMode: () => ({ kind: "lan", hosts: ["bridge-pc"] }) }));
    if (!r.ok) throw new Error("wire");
    expect(r.bind).toBe("127.0.0.1");
    expect(r.listenLines).toEqual(["[startup] network=loopback bind=127.0.0.1 port=4317", "listening on http://127.0.0.1:4317 (adapters=fake)"]);
  });
});

describe("wireMain (009 AC-25…AC-29)", () => {
  it("fake: không tạo file log, không có kiểm môi trường khi khởi động", () => {
    const { result, created } = setup("fake");
    expect(created).toEqual([]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.lifecycleDeps).not.toHaveProperty("checkEnvironment");
    expect(result.lifecycleDeps).not.toHaveProperty("environmentChecks");
  });

  it("startup FAIL: không tạo file log, trả dòng lỗi và exitCode", () => {
    const { result, created, built } = setup(undefined);
    expect(created).toEqual([]);
    expect(built).toEqual([]);
    expect(result).toEqual({ ok: false, lines: ["x"], exitCode: 1 });
  });

  it("nhánh thật: tee log (stdout + file), logFile, kiểm khi khởi động, giữ khoá instance", () => {
    const { result, created, out, written, built } = setup(undefined, okStart);
    expect(created).toEqual(["/data/logs"]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    result.log("[poll] hi");
    expect(out).toEqual(["[startup] version=dev commit=none", "[startup] gh_host=env", STATE_LINE, "[poll] hi"]);
    expect(written).toEqual(["[startup] version=dev commit=none", "[startup] gh_host=env", STATE_LINE, "[poll] hi"]);
    expect((built[0]?.real as { logFile: string }).logFile).toBe("/data/logs/app.log");
    expect(result.lifecycleDeps.checkEnvironment).toBe(checkEnvironment);
    expect(result.lifecycleDeps.instanceLock).toBeDefined();
  });

  it("022: truyền configFile = <dataDir>/config.json cho nhánh thật", () => {
    const { built } = setup(undefined, okStart);
    expect((built[0]?.real as { configFile: string }).configFile).toBe("/data/config.json");
  });

  it("022 AC-3: config không có project vẫn lắp được (wireMain ok)", () => {
    const { result } = setup(undefined, { ...okStart, config: { project: null } } as unknown as StartupResult);
    expect(result.ok).toBe(true);
  });

  it("013a: StorageError khi lắp nhánh thật (đồng bộ project) → dòng [storage] FAIL, đóng DB, nhả khoá, exit 1", () => {
    const calls: string[] = [];
    const started = { ok: true, dataDir: "/data", config: {}, ghHost: { host: "ghes.example", source: "env", mismatch: false }, storage: { close: () => void calls.push("close") }, instanceLock: { release: () => void calls.push("release") } } as unknown as StartupResult;
    const result = wireMain({
      mode: undefined,
      port: 4317,
      startup: () => started,
      createFileLog: (o) => ({ filePath: `${o.dir}/app.log`, write: () => {} }),
      clock,
      buildInfo: { version: "dev", commit: null },
      out: () => {},
      buildDeps: (() => {
        throw new StorageError("open_failed", "ghi project lỗi", { sqliteCode: 13 });
      }) as never,
    });
    expect(result).toEqual({ ok: false, lines: ["[storage] FAIL open_failed sqlite=13: ghi project lỗi", expect.stringMatching(/^\[storage\] db=.*app\.db$/)], exitCode: 1 });
    expect(calls).toEqual(["close", "release"]);
  });

  it("013a: lỗi không phải StorageError được ném tiếp (sau khi nhả tài nguyên)", () => {
    const calls: string[] = [];
    const started = { ok: true, dataDir: "/data", config: {}, ghHost: { host: "ghes.example", source: "env", mismatch: false }, storage: { close: () => void calls.push("close") }, instanceLock: { release: () => void calls.push("release") } } as unknown as StartupResult;
    expect(() =>
      wireMain({ mode: undefined, port: 1, startup: () => started, createFileLog: (o) => ({ filePath: o.dir, write: () => {} }), clock, buildInfo: { version: "dev", commit: null }, out: () => {}, buildDeps: (() => { throw new Error("boom"); }) as never }),
    ).toThrow("boom");
    expect(calls).toEqual(["close", "release"]);
  });
});

describe("wireMain dòng phiên bản (020a AC-2)", () => {
  it("là dòng đầu tiên, sau khi mở file log và trước khi dựng deps; commit cắt 7 ký tự", () => {
    const order: string[] = [];
    const out: string[] = [];
    const written: string[] = [];
    wireMain({
      mode: undefined,
      port: 4317,
      startup: () => okStart,
      createFileLog: (o) => (order.push("open-log"), { filePath: `${o.dir}/app.log`, write: (l) => void (order.push("write"), written.push(l)) }),
      clock,
      buildInfo: { version: "20261203-101500", commit: "abc1234def" },
      out: (l) => void out.push(l),
      buildDeps: (() => (order.push("build"), fakeDeps())) as never,
    });
    expect(out).toEqual(["[startup] version=20261203-101500 commit=abc1234", "[startup] gh_host=env", STATE_LINE]);
    expect(written).toEqual(out);
    expect(order).toEqual(["open-log", "write", "write", "build", "write"]); // version, gh_host (181), rồi build
  });

  it("commit null → none", () => {
    const { out } = setup(undefined, okStart, { version: "20261203-101500", commit: null });
    expect(out).toEqual(["[startup] version=20261203-101500 commit=none", "[startup] gh_host=env", STATE_LINE]);
  });

  it("startup FAIL: không in dòng version, không mở file log", () => {
    const { out, written, created } = setup(undefined, undefined, { version: "20261203-101500", commit: "abc1234" });
    expect(out).toEqual([]);
    expect(written).toEqual([]);
    expect(created).toEqual([]);
  });

  it("fake: không in dòng version", () => {
    const { out } = setup("fake");
    expect(out).toEqual([]);
  });
});

describe("wireMain máy chủ GitHub (181 AC-1, AC-2)", () => {
  const wire = (ghHost: { host: string; source: "env" | "config"; mismatch: boolean }) =>
    setup(undefined, { ...okStart, ghHost } as StartupResult);

  it("nguồn config: một dòng gh_host=config, không in tên máy chủ; giao máy chủ cho buildDeps", () => {
    const { out, built } = wire({ host: "secret.example", source: "config", mismatch: false });
    expect(out).toContain("[startup] gh_host=config");
    expect(out.join("\n")).not.toContain("secret.example");
    expect(built[0]!.real).toMatchObject({ ghHost: "secret.example" });
  });

  it("biến khác config: thêm WARN gh_host_mismatch, không in giá trị", () => {
    const { out } = wire({ host: "secret.example", source: "env", mismatch: true });
    expect(out).toContain("[startup] gh_host=env");
    expect(out).toContain("[startup] WARN gh_host_mismatch");
    expect(out.join("\n")).not.toContain("secret.example");
  });
});
