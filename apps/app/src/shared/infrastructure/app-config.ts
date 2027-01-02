import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { isAbsoluteFor } from "./data-dir.ts";
import { parseLanConfig, type NetworkMode } from "./network-mode.ts";
import { parseTranslationApiLimits } from "./translation-api-limits.ts";

/** Cấu hình app ở `<dataDir>/config.json` (005c); từ 013a là một nguồn nhập project, bảng `tracked_project` là nguồn sự thật. */
export const CONFIG_FILE_NAME = "config.json";

export const DEFAULT_CLAUDE_CLI_CONFIG = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../../config/claude-cli.local.json",
);

/** Một project trong cấu hình (005c; 013a: `projects` là mảng các phần tử này). */
export interface ProjectConfigEntry {
  readonly owner: string;
  readonly ownerType: "org" | "user";
  readonly number: number;
  readonly statusField: string;
  readonly closedStatuses: readonly string[];
}

export interface AppConfig {
  /**
   * Project trong cấu hình (013a): khoá `projects` (mảng) hoặc khoá `project` cũ (mảng một phần tử); rỗng khi không có
   * (022: chưa có project, poller nằm im). Là nguồn nhập của `SyncConfiguredProjects`, không phải nguồn sự thật.
   */
  readonly projects: readonly ProjectConfigEntry[];
  readonly pollIntervalMin: number;
  readonly claudeCliConfig: string;
  /** Hàng đợi dịch (006c); khớp `RetryPolicy` của context Translation. Đọc một lần khi khởi động. */
  readonly translationQueue: {
    readonly maxAttempts: number;
    readonly retryBaseDelaySec: number;
    readonly retryMaxDelaySec: number;
  };
  /** Chế độ mạng (032): khoá `lan`; thiếu hoặc `enabled: false` → loopback. Đọc một lần khi khởi động. */
  readonly network: NetworkMode;
  /** (181) Máy chủ GitHub; biến `GH_HOST` thắng khoá này (`resolveGhHost`). */
  readonly ghHost?: string;
  /** (181) Tên cũ của máy chủ GitHub khi máy chủ chỉ đổi tên. */
  readonly ghHostRenamedFrom?: string;
}

export type AppConfigError =
  | { readonly code: "config_missing"; readonly path: string }
  | { readonly code: "config_invalid"; readonly field: string };

export type AppConfigResult = { readonly ok: true; readonly config: AppConfig } | { readonly ok: false; readonly error: AppConfigError };

// Khoá lạ bị bỏ qua (zod object mặc định strip) để thêm khoá ở story sau không làm hỏng file cũ.
const translationQueueSchema = z
  .object({
    maxAttempts: z.number().int().min(1).max(10).default(3),
    retryBaseDelaySec: z.number().int().min(10).max(3600).default(60),
    retryMaxDelaySec: z.number().int().min(60).max(86400).default(1800),
  })
  .superRefine((q, ctx) => {
    if (q.retryMaxDelaySec < q.retryBaseDelaySec) ctx.addIssue({ code: "custom", path: ["retryMaxDelaySec"], message: "retryMaxDelaySec < retryBaseDelaySec" });
  });

const projectSchema = z.object({
  owner: z.string().min(1),
  ownerType: z.enum(["org", "user"]).default("org"),
  number: z.number().int().positive(),
  statusField: z.string().min(1).default("Status"),
  closedStatuses: z.array(z.string().min(1)).default([]),
});

// 181: tên máy chủ, có thể kèm cổng.
const ghHostSchema = z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9._-]*(:\d{1,5})?$/);

const schema = z.object({
  ghHost: ghHostSchema.optional(),
  // Chỉ để so với máy chủ đã ghi nhận, giá trị đó có thể đến từ biến GH_HOST không được kiểm định dạng.
  ghHostRenamedFrom: z.string().trim().min(1).optional(),
  project: projectSchema.optional(),
  projects: z.array(projectSchema).optional(),
  pollIntervalMin: z.number().int().min(1).max(60).default(5),
  claudeCliConfig: z.string().min(1).optional(),
  translationQueue: translationQueueSchema.prefault({}),
  // 032: kiểm riêng ở `parseLanConfig` để field lỗi chính xác (`lan.hosts.<i>`).
  lan: z.unknown().optional(),
  // 121: kiểm riêng ở `parseTranslationApiLimits` (field chính xác); giá trị được đọc lại mỗi job, không giữ trong AppConfig.
  translator: z.unknown().optional(),
});

export interface LoadAppConfigOptions {
  dataDir: string;
  /** Đọc file UTF-8; ném lỗi có `code` (ENOENT = không có file). */
  readFile: (filePath: string) => string;
  defaultClaudeCliConfig?: string;
  /** Mặc định `process.platform`; quyết định "tuyệt đối" cho `claudeCliConfig`. */
  platform?: string;
}

export type ConfigGhHost = { readonly kind: "set"; readonly host: string } | { readonly kind: "invalid" } | { readonly kind: "absent" };

/** (181) Chỉ đọc khoá `ghHost`, không kiểm phần còn lại: cho lệnh chẩn đoán và khi cả file không đọc được. */
export function readConfigGhHost(dataDir: string, readFile: (filePath: string) => string): ConfigGhHost {
  let raw: unknown;
  try {
    raw = JSON.parse(readFile(path.join(dataDir, CONFIG_FILE_NAME)).replace(/^\uFEFF/, ""));
  } catch {
    return { kind: "absent" };
  }
  if (typeof raw !== "object" || raw === null || !("ghHost" in raw)) return { kind: "absent" };
  const parsed = ghHostSchema.safeParse(raw.ghHost);
  return parsed.success ? { kind: "set", host: parsed.data } : { kind: "invalid" };
}

/** Đọc + kiểm `<dataDir>/config.json`. Lỗi chỉ có mã và đường dẫn field, không bao giờ chứa giá trị đã nhập. */
export function loadAppConfig(options: LoadAppConfigOptions): AppConfigResult {
  const file = path.join(options.dataDir, CONFIG_FILE_NAME);
  let text: string;
  try {
    text = options.readFile(file);
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "ENOENT" || code === "ENOTDIR") return { ok: false, error: { code: "config_missing", path: file } };
    return { ok: false, error: { code: "config_invalid", field: "(root)" } };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^﻿/, ""));
  } catch {
    return { ok: false, error: { code: "config_invalid", field: "(root)" } };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issuePath = parsed.error.issues[0]?.path ?? [];
    return { ok: false, error: { code: "config_invalid", field: issuePath.length === 0 ? "(root)" : issuePath.join(".") } };
  }
  const d = parsed.data;
  if (d.project !== undefined && d.projects !== undefined) return { ok: false, error: { code: "config_invalid", field: "projects" } };
  const projects = d.projects ?? (d.project ? [d.project] : []);
  const seen = new Set<string>();
  for (const [i, p] of projects.entries()) {
    const key = `${p.ownerType}:${p.owner}/${p.number}`;
    if (seen.has(key)) return { ok: false, error: { code: "config_invalid", field: `projects.${i}` } };
    seen.add(key);
  }
  const lan = parseLanConfig(d.lan);
  if (!lan.ok) return { ok: false, error: { code: "config_invalid", field: lan.field } };
  const limits = parseTranslationApiLimits(d.translator);
  if (!limits.ok) return { ok: false, error: { code: "config_invalid", field: limits.field } };
  const platform = options.platform ?? process.platform;
  const claude = d.claudeCliConfig ?? options.defaultClaudeCliConfig ?? DEFAULT_CLAUDE_CLI_CONFIG;
  return {
    ok: true,
    config: {
      projects,
      pollIntervalMin: d.pollIntervalMin,
      translationQueue: d.translationQueue,
      network: lan.mode,
      ...(d.ghHost !== undefined ? { ghHost: d.ghHost } : {}),
      ...(d.ghHostRenamedFrom !== undefined ? { ghHostRenamedFrom: d.ghHostRenamedFrom } : {}),
      // Đường dẫn tương đối tính từ dataDir (không phụ thuộc cwd).
      claudeCliConfig: isAbsoluteFor(platform, claude) ? claude : (platform === "win32" ? path.win32 : path.posix).resolve(options.dataDir, claude),
    },
  };
}
