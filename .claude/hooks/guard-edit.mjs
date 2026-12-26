#!/usr/bin/env node
/**
 * Hook PreToolUse cho Edit/Write (ADR-0074): chặn trước khi sửa những file mà luật đã cấm sửa tay.
 *   1. Agent `implementer` không sửa e2e (hợp đồng hành vi do user duyệt).
 *   2. Không ai sửa tay migration đã có trên main, hay tokens.css (file sinh).
 * Chỉ thấy Edit/Write, không thấy sửa qua Bash: chốt thật là `pnpm verify` và CI. Không đọc được đầu vào hay git thì cho qua.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const MIGRATION = /(?:^|\/)(apps\/app\/src\/shared\/infrastructure\/sqlite\/migrations\/[^/]+\.sql)$/i;

/** Lý do chặn, hoặc null. `isMerged(path)`: file (tương đối gốc repo) đã có trên main chưa. */
export function denyReason({ agentType, filePath, isMerged }) {
  const path = filePath.replaceAll("\\", "/");
  if (agentType === "implementer" && /(?:^|\/)e2e\/(?:specs\/|specs\.lock\.json$)/i.test(path)) {
    return "implementer không sửa e2e/specs: đó là hợp đồng hành vi user đã duyệt. Thấy test sai hoặc AC bất khả thi thì dừng và báo orchestrator kèm lý do.";
  }
  if (/(?:^|\/)apps\/app\/web\/src\/styles\/tokens\.css$/i.test(path)) {
    return "tokens.css là file sinh: sửa apps/app/web/src/styles/tokens.json rồi chạy `pnpm tokens`.";
  }
  const migration = MIGRATION.exec(path)?.[1];
  if (migration && isMerged(migration)) {
    return `${migration} đã có trên main nên không được sửa (ADR-0008): thêm file migration mới.`;
  }
  return null;
}

function mergedOnMain(cwd) {
  return (path) =>
    ["origin/main", "main"].some((ref) => {
      try {
        execFileSync("git", ["cat-file", "-e", `${ref}:${path}`], { cwd, stdio: "ignore" });
        return true;
      } catch {
        return false;
      }
    });
}

// realpath: mở dự án qua symlink hay junction thì argv[1] khác đường dẫn thật của module, hook sẽ im lặng không chặn.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  let input = {};
  try {
    input = JSON.parse(readFileSync(0, "utf8"));
  } catch {
    // đầu vào lạ: không chặn việc
  }
  const filePath = input?.tool_input?.file_path;
  const reason =
    typeof filePath === "string"
      ? denyReason({ agentType: input.agent_type, filePath: resolve(filePath), isMerged: mergedOnMain(process.env.CLAUDE_PROJECT_DIR ?? process.cwd()) })
      : null;
  if (reason) {
    console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } }));
  }
}
