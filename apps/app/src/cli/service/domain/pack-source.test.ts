import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { moveCommand, PACK_REQUIRED_FILES, PACK_SOURCE_ROOTS, shouldPackSource } from "./pack-source.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../../..");

describe("shouldPackSource (183, AC-1b)", () => {
  it.each([
    "config/claude-cli.local.json",
    "config\\claude-cli.local.json",
    "config/khac.json",
    ".env",
    ".claude/settings.local.json",
    ".git/config",
    ".npmrc",
    "build-info.json",
    "docs/README.md",
    "apps/app/.env",
    "apps/app/.env.production",
    "apps/app/.npmrc",
    "apps/app/.claude/settings.local.json",
    "apps/app/test.local.json",
    "apps/app/Test.LOCAL.json",
    "apps/app/ghi-chu.local",
    "apps/app/node_modules/x/index.js",
    "apps/app/Node_Modules/x/index.js",
    "apps/app/web/dist/index.html",
    "packages/ai-core/dist/index.js",
    "apps/app/logs/app.log",
    "apps/app/debug.log",
    "apps/app/debug.log.1",
    "apps/app/app.db",
    "apps/app/app.db-wal",
    "apps/app/app.db3",
    "apps/app/app.sqlite",
    "apps/app/ai-master.key",
    "apps/app/ai-master.key.invalid-20261224T101500Z",
    "scripts/ca.pem",
    "",
  ])("loại %s", (file) => expect(shouldPackSource(file)).toBe(false));

  it.each(["package.json", "config", "config/claude-cli.example.json", "apps", "apps\\app\\src\\main.ts", "scripts/service/setup-mac.sh", "apps/app/src/shared/infrastructure/secrets/file-master-key-store.ts"])("nhận %s", (file) =>
    expect(shouldPackSource(file)).toBe(true),
  );

  it("không bỏ sót file nào của repo trong các thư mục được phép", () => {
    const tracked = execFileSync("git", ["ls-files", "-z", "--", ...PACK_SOURCE_ROOTS], { cwd: REPO, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).split("\0").filter(Boolean);
    expect(tracked.length).toBeGreaterThan(1000);
    expect(tracked.filter((file) => !shouldPackSource(file))).toEqual([]);
    expect(PACK_REQUIRED_FILES.filter((file) => !tracked.includes(file))).toEqual([]);
  });
});

describe("moveCommand (183, AC-1)", () => {
  const sha = "a".repeat(64);
  it("một dòng, kiểm SHA-256 trước khi giải nén", () => {
    const name = "bridge-tools-move-20270102-030405";
    expect(moveCommand(name, sha)).toBe(`cd ~/Downloads && echo '${sha}  ${name}.tar.gz' | shasum -a 256 -c && tar -xzf ${name}.tar.gz -C ~ && sh ~/${name}/setup-mac.sh`);
  });
  it("tên hay mã sai dạng thì ném, không in ra lệnh lạ", () => {
    expect(() => moveCommand("x; rm -rf ~", sha)).toThrow();
    expect(() => moveCommand("bridge-tools-move-20270102-030405", "$(id)")).toThrow();
  });
});
