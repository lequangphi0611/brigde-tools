import { describe, expect, it } from "vitest";
import { shouldCopyToRelease } from "./release-copy-filter.ts";

describe("shouldCopyToRelease", () => {
  it.each([
    "node_modules",
    "apps\\app\\node_modules\\zod\\index.js",
    ".git",
    ".git\\config",
    "apps\\app\\web\\dist",
    "apps/app/web/dist/index.html",
    "test-results\\x",
    "playwright-report",
    "logs\\app.log",
    "app.db",
    "data\\x.db",
    "app.db-wal",
    "data\\app.db-shm",
  ])("bỏ %s", (p) => {
    expect(shouldCopyToRelease(p)).toBe(false);
  });
  it.each(["package.json", "apps\\app\\src\\main.ts", "config\\claude-cli.local.json", "apps\\app\\web\\src\\dist.ts", "web\\dist\\x", "docs\\db.md", "scripts\\service\\launcher.mjs"])("giữ %s", (p) => {
    expect(shouldCopyToRelease(p)).toBe(true);
  });
});
