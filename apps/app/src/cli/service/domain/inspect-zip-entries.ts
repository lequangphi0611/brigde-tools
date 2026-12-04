import { parseMigrationFileNames } from "../../../shared/infrastructure/sqlite/migration-file-names.ts";
import { commitFromSource } from "./commit-from-source.ts";

export type ZipInspection =
  | { readonly ok: true; readonly topDir: string; readonly commit: string | null; readonly maxMigration: number }
  | { readonly ok: false; readonly error: "zip_layout" };

const REQUIRED = ["package.json", "pnpm-lock.yaml", "apps/app/src/main.ts", "apps/app/src/cli/service/main.ts", "scripts/service/launcher.mjs"];
const MIGRATIONS_PREFIX = "apps/app/src/shared/infrastructure/sqlite/migrations/";
const bad = { ok: false, error: "zip_layout" } as const;

/** AC-5: kiểm cấu trúc zip từ danh sách mục `tar -tf` (phân tách `/` hoặc `\`). Thuần. */
export function inspectZipEntries(rawEntries: readonly string[]): ZipInspection {
  const entries = rawEntries.map((e) => e.replaceAll("\\", "/")).filter((e) => e !== "");
  if (entries.length === 0) return bad;
  const tops = new Set<string>();
  const files = new Set<string>();
  for (const entry of entries) {
    if (entry.startsWith("/") || /^[A-Za-z]:/.test(entry)) return bad;
    const segments = entry.split("/");
    if (segments.includes("..")) return bad;
    const [top, ...rest] = segments;
    if (!top) return bad;
    tops.add(top);
    const relative = rest.filter((s) => s !== "").join("/");
    if (relative !== "") files.add(relative);
  }
  if (tops.size !== 1) return bad;
  const topDir = [...tops][0]!;
  if (!REQUIRED.every((r) => files.has(r))) return bad;

  const names = [...files].filter((f) => f.startsWith(MIGRATIONS_PREFIX) && !f.slice(MIGRATIONS_PREFIX.length).includes("/")).map((f) => f.slice(MIGRATIONS_PREFIX.length));
  let maxMigration: number;
  try {
    const parsed = parseMigrationFileNames(names);
    if (parsed.length === 0) return bad;
    maxMigration = parsed[parsed.length - 1]!.number;
  } catch {
    return bad;
  }
  const commit = commitFromSource(topDir, undefined);
  return { ok: true, topDir, commit: commit.ok ? commit.commit : null, maxMigration };
}
