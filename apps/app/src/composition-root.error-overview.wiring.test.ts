import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, it } from "vitest";
import { buildDeps } from "./composition-root.ts";
import { SqliteErrorLogRepository } from "./contexts/monitoring/infrastructure/sqlite-error-log-repository.ts";
import { vnDateOf } from "./shared/vn-date.ts";
import { startup } from "./startup.ts";
import { setupFakeGh } from "./tools/translator/contexts/tracking/infrastructure/gh-cli/testing/fake-gh-setup.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

it("225 AC-2 nhánh thật: sự cố GitHub ghép theo chu kỳ quét trong config.json", () => {
  const dataDir = mkdtempSync(path.join(tmpdir(), "error-overview-wiring-"));
  dirs.push(dataDir);
  writeFileSync(path.join(dataDir, "config.json"), JSON.stringify({ pollIntervalMin: 60 }));
  const started = startup({ env: { GH_HOST: "ghe.test", APP_DATA_DIR: dataDir }, platform: process.platform, homedir: dataDir });
  if (!started.ok) throw new Error(started.lines.join("\n"));
  try {
    const gh = setupFakeGh({ project: { owner: "o", ownerType: "org", number: 1, title: "P" }, statusField: { name: "Status", kind: "single_select", options: [] }, items: [] }, "ok", {}, { GH_HOST: "ghe.test" }).config;
    const deps = buildDeps("real", { config: started.config, storage: started.storage, dataDir, gh, ghHost: "ghe.test", log: () => {} });
    const errors = new SqliteErrorLogRepository(started.storage);
    for (const minutesAgo of [72, 2]) {
      const at = new Date(Date.now() - minutesAgo * 60_000);
      errors.addEvent({ userId: null, tool: "translator", kind: "external", code: "github_failed:network", source: "poll", day: vnDateOf(at), firstAt: at.toISOString(), lastAt: at.toISOString(), count: 1 });
    }
    expect(deps.errorOverview.overview.execute().outages).toMatchObject([{ service: "github", failures: 2, ongoing: true, people: [] }]);
  } finally {
    started.storage.close();
    started.instanceLock.release();
  }
});
