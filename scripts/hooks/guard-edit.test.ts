import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
// @ts-expect-error — module .mjs không có khai báo kiểu
import { denyReason } from "../../.claude/hooks/guard-edit.mjs";

const REPO = resolve(fileURLToPath(import.meta.url), "../../..");
const HOOK = join(REPO, ".claude/hooks/guard-edit.mjs");
const MIGRATIONS = "/repo/apps/app/src/shared/infrastructure/sqlite/migrations";
const deny = (filePath: string, agentType?: string, merged = true): string | null => denyReason({ agentType, filePath, isMerged: () => merged });

describe("hook guard-edit (ADR-0074)", () => {
  it("implementer không sửa được e2e/specs và file khoá, kể cả đường dẫn Windows", () => {
    expect(deny("/repo/e2e/specs/001-x.spec.ts", "implementer")).toContain("e2e/specs");
    expect(deny("/repo/e2e/specs.lock.json", "implementer")).not.toBeNull();
    expect(deny("C:\\repo\\e2e\\specs\\001-x.spec.ts", "implementer")).not.toBeNull();
    expect(deny("C:\\repo\\E2E\\Specs\\001-x.spec.ts", "implementer")).not.toBeNull();
  });

  it("e2e-writer và phiên chính sửa được spec; implementer sửa được harness và code", () => {
    expect(deny("/repo/e2e/specs/001-x.spec.ts", "e2e-writer")).toBeNull();
    expect(deny("/repo/e2e/specs/001-x.spec.ts")).toBeNull();
    expect(deny("/repo/e2e/support/harness.ts", "implementer")).toBeNull();
    expect(deny("/repo/apps/app/src/main.ts", "implementer")).toBeNull();
  });

  it("chặn migration đã merge, cho migration mới", () => {
    expect(deny(`${MIGRATIONS}/0001-a.sql`)).toContain("ADR-0008");
    expect(deny(`${MIGRATIONS}/0099-moi.sql`, undefined, false)).toBeNull();
  });

  it("chặn tokens.css, cho tokens.json", () => {
    expect(deny("/repo/apps/app/web/src/styles/tokens.css")).toContain("pnpm tokens");
    expect(deny("/repo/apps/app/web/src/styles/tokens.json")).toBeNull();
  });

  const run = (input: string) => spawnSync(process.execPath, [HOOK], { input, encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: REPO } });

  it("process: in quyết định deny đúng dạng; đầu vào hỏng thì im lặng cho qua", () => {
    const out = run(JSON.stringify({ tool_name: "Edit", agent_type: "implementer", tool_input: { file_path: join(REPO, "e2e/specs/x.spec.ts") } }));
    expect(out.status).toBe(0);
    expect(JSON.parse(out.stdout).hookSpecificOutput).toMatchObject({ hookEventName: "PreToolUse", permissionDecision: "deny" });
    for (const bad of ["", "null", "{}", "khong-phai-json"]) expect(run(bad)).toMatchObject({ status: 0, stdout: "" });
  });

  it("process: vẫn chặn khi dự án được mở qua symlink", () => {
    const dir = mkdtempSync(join(tmpdir(), "guard-"));
    try {
      const link = join(dir, "repo");
      symlinkSync(REPO, link, "junction");
      const input = JSON.stringify({ tool_name: "Write", tool_input: { file_path: join(link, "apps/app/web/src/styles/tokens.css") } });
      const out = spawnSync(process.execPath, [join(link, ".claude/hooks/guard-edit.mjs")], { input, encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: link } });
      expect(out.stdout).toContain('"deny"');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("settings.json nối hook cho Edit và Write; file hook tồn tại", () => {
    const settings = JSON.parse(readFileSync(join(REPO, ".claude/settings.json"), "utf8"));
    const entry = settings.hooks.PreToolUse.find((e: { matcher: string }) => e.matcher === "Edit|Write");
    expect(entry.hooks[0]).toMatchObject({ type: "command", command: "node", args: ["${CLAUDE_PROJECT_DIR}/.claude/hooks/guard-edit.mjs"] });
    expect(existsSync(HOOK)).toBe(true);
  });
});
