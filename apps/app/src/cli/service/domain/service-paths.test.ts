import { describe, expect, it } from "vitest";
import { servicePaths } from "./service-paths.ts";

describe("servicePaths (020b)", () => {
  const root = "C:\\tools\\bridge-tools";
  it("đường dẫn deploy", () => {
    expect(servicePaths.deployJson(root)).toBe("C:\\tools\\bridge-tools\\deploy.json");
    expect(servicePaths.deployLock(root)).toBe("C:\\tools\\bridge-tools\\deploy.lock");
    expect(servicePaths.releaseLauncher(root, "20261204-030000")).toBe("C:\\tools\\bridge-tools\\releases\\20261204-030000\\scripts\\service\\launcher.mjs");
    expect(servicePaths.releaseMigrations(root, "x")).toBe("C:\\tools\\bridge-tools\\releases\\x\\apps\\app\\src\\shared\\infrastructure\\sqlite\\migrations");
    expect(servicePaths.backupFile("C:\\d", "app-1.db")).toBe("C:\\d\\backups\\app-1.db");
    expect(servicePaths.dbFile("C:\\d")).toBe("C:\\d\\app.db");
  });
});
