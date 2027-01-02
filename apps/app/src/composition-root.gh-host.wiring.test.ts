import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildDeps } from "./composition-root.ts";
import { wireMain } from "./main-wiring.ts";
import { startup } from "./startup.ts";
import { setupFakeGh } from "./tools/translator/contexts/tracking/infrastructure/gh-cli/testing/fake-gh-setup.ts";

// 181 AC-1, AC-2: máy chủ đã chọn lúc khởi động đi tới mọi lần gọi `gh`, kể cả khi process app không có `GH_HOST`.
let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "gh-host-wire-"));
  vi.stubEnv("GH_HOST", undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

async function ghHostSeenByGh(config: Record<string, unknown>, GH_HOST?: string) {
  writeFileSync(path.join(dir, "config.json"), JSON.stringify({ project: { owner: "o", number: 1 }, claudeCliConfig: path.join(dir, "no.json"), ...config }));
  const fake = setupFakeGh({ project: { owner: "o", ownerType: "org", number: 1, title: "P" }, statusField: { name: "Status", kind: "single_select", options: [] }, items: [] });
  if (GH_HOST) vi.stubEnv("GH_HOST", GH_HOST);
  const wired = wireMain({
    mode: undefined,
    port: 4317,
    startup: () => startup({ env: { GH_HOST, APP_DATA_DIR: dir }, platform: process.platform, homedir: "/unused", acquireLock: () => ({ ok: true, release: () => {} }) }),
    createFileLog: () => ({ filePath: path.join(dir, "app.log"), write: () => {} }),
    clock: { now: () => new Date("2026-12-01T00:00:00Z") },
    buildInfo: { version: "dev", commit: null },
    out: () => {},
    buildDeps: (mode, real) => buildDeps(mode, { ...real!, gh: fake.config }),
  });
  if (!wired.ok) throw new Error(wired.lines.join("\n"));
  await wired.deps.pollCycle!.run();
  wired.deps.storage.close();
  const calls = fake.calls();
  expect(calls.length).toBeGreaterThan(0);
  return [...new Set(calls.map((c) => c.env["GH_HOST"]))];
}

describe("composition root: GH_HOST cho gh (181)", () => {
  it("AC-1: chỉ có config.json: mọi lần gọi gh nhận GH_HOST bằng ghHost", async () => {
    expect(await ghHostSeenByGh({ ghHost: "ghes.config.test" })).toEqual(["ghes.config.test"]);
  });

  it("AC-2: biến môi trường thắng config.json", async () => {
    expect(await ghHostSeenByGh({ ghHost: "ghes.config.test" }, "ghes.env.test")).toEqual(["ghes.env.test"]);
  });
});
