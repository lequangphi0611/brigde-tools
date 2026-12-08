import { Hono } from "hono";
import type { Database } from "../shared/infrastructure/sqlite/open-database.ts";
import { clearAllTables } from "../shared/testing/clear-storage.ts";
import type { PollRecorder } from "../tools/translator/contexts/tracking/application/poll-recorder.ts";
import type { TranslationWorker } from "../tools/translator/contexts/translation/application/translation-worker.ts";
import type { ToastDispatcher } from "../tools/translator/contexts/notification/application/toast-dispatcher.ts";
import { z } from "zod";
import { CLI_CONFIG_FIELDS } from "@app/core-translate";
import type { EnvironmentChecks } from "../tools/translator/contexts/operations/application/environment-checks.ts";
import type { HarnessBuildInfo } from "./harness-build-info.ts";
import type { HarnessProjects } from "../tools/translator/test-harness/harness-projects.ts";
import type { ScriptedClaudeCliProbe } from "../tools/translator/test-harness/scripted-claude-cli-probe.ts";
import type { ScriptedTranslator } from "../tools/translator/test-harness/scripted-translator.ts";
import type { TranslationFailureReason } from "@app/core-translate";
import type { GitHubFailureReason } from "../tools/translator/shared/ports/github-gateway.port.ts";
import type { FakeGitHub, RecordingNotifier } from "../tools/translator/test-harness/fakes.ts";
import type { ControllableClock } from "../shared/testing/controllable-clock.ts";

/**
 * API điều khiển CHỈ dành cho e2e. Chỉ được mount khi APP_ADAPTERS=fake (xem main.ts).
 * E2E dùng nó để: nạp dữ liệu GitHub giả, chỉnh đồng hồ, đọc toast đã bắn, reset state.
 */
const FAILURE_REASONS: readonly TranslationFailureReason[] = ["not_configured", "input_too_large", "timeout", "process_failed", "bad_output"];

const GITHUB_FAILURE_REASONS: readonly GitHubFailureReason[] = [
  "gh_not_found", "not_authenticated", "scope_missing", "project_not_found", "projects_v2_unsupported", "network", "timeout", "process_failed", "bad_output",
];

const projectSpecSchema = z.object({
  owner: z.string().min(1),
  number: z.number().int().positive(),
  ownerType: z.enum(["org", "user"]).default("org"),
  statusField: z.string().min(1).default("Status"),
  closedStatuses: z.array(z.string().min(1)).default([]),
});

const boardIssueSchema = z.object({
  nodeId: z.string().min(1),
  repo: z.string(),
  number: z.number().int(),
  url: z.string(),
  title: z.string(),
  body: z.string(),
  assignees: z.array(z.string()),
  updatedAt: z.string().min(1),
  comments: z.array(z.object({ nodeId: z.string(), author: z.string().nullable(), body: z.string(), createdAt: z.string(), updatedAt: z.string() })).optional(),
  state: z.enum(["OPEN", "CLOSED"]).optional(),
  status: z.string().optional(),
  onBoard: z.boolean().optional(),
});

const boardSchema = z.object({
  project: z.object({ owner: z.string().min(1), number: z.number().int().positive(), ownerType: z.enum(["org", "user"]).default("org") }),
  title: z.string(),
  issues: z.array(boardIssueSchema),
  statusOptions: z.array(z.string().min(1)).optional(),
}).strict();

const claudeCliCheckSchema = z.union([
  z.object({ status: z.literal("ok"), version: z.string().nullable() }).strict(),
  z
    .object({
      status: z.literal("config_problem"),
      code: z.enum(["config_missing", "config_not_json", "config_invalid", "forbidden_flag", "command_cmd_bat"]),
      field: z.enum(CLI_CONFIG_FIELDS as [string, ...string[]]).optional(),
    })
    .strict(),
  z.object({ status: z.literal("not_runnable"), reason: z.enum(["not_found", "timeout", "process_failed"]) }).strict(),
]);

const buildInfoSchema = z.object({ version: z.string().min(1), commit: z.string().min(1).nullable() }).strict();

export function testHarnessRoutes(deps: {
  storage: Database;
  github: FakeGitHub;
  notifier: RecordingNotifier;
  clock: ControllableClock;
  pollCycle: PollRecorder;
  claudeCliProbe: ScriptedClaudeCliProbe;
  projects: HarnessProjects;
  environmentChecks: EnvironmentChecks;
  translationWorker: TranslationWorker;
  scriptedTranslator: ScriptedTranslator;
  toastDispatcher: ToastDispatcher;
  buildInfo: HarnessBuildInfo;
}) {
  const r = new Hono();
  r.post("/reset", async (c) => {
    deps.github.reset();
    deps.notifier.sent.length = 0;
    deps.clock.reset();
    deps.scriptedTranslator.reset();
    // Lần dịch đang treo vừa được thả: chờ job cũ chạy xong (027). Không chờ thì `finally → pump()` của nó có thể
    // nhận job của test sau trước khi test đó kịp `hold`.
    await deps.translationWorker.settle();
    deps.claudeCliProbe.reset();
    deps.environmentChecks.reset();
    clearAllTables(deps.storage);
    deps.buildInfo.reset();
    deps.projects.reset(); // bảng project vừa bị xoá: nạp lại org:fake/1 (013a)
    return c.json({ ok: true });
  });
  r.post("/github/issues", async (c) => {
    deps.github.seedIssues(await c.req.json());
    return c.json({ ok: true });
  });
  /** `count` lần gọi `GitHubGateway` kế tiếp ném `GitHubFailure(reason)` (011); `/reset` xoá. */
  r.post("/github/failures", async (c) => {
    const { count, reason } = await c.req.json<{ count: number; reason: GitHubFailureReason }>();
    if (!Number.isInteger(count) || count < 0 || !GITHUB_FAILURE_REASONS.includes(reason)) return c.json({ error: "bad_request" }, 400);
    deps.github.failNext(count, reason);
    return c.json({ ok: true });
  });
  /** Đặt kết quả cho mọi lần kiểm Claude CLI kế tiếp (009); body là một `ClaudeCliCheck`, sai dạng → 400; `/reset` xoá. */
  r.post("/claude-cli/probe", async (c) => {
    const body = claudeCliCheckSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "bad_request" }, 400);
    deps.claudeCliProbe.set(body.data as Parameters<ScriptedClaudeCliProbe["set"]>[0]);
    return c.json({ ok: true });
  });
  /** Đặt BuildInfo của app fake (020a): body `{ version, commit }` hoặc `null`/rỗng (về `dev`); sai dạng → 400; `/reset` về `dev`. */
  r.post("/build-info", async (c) => {
    const text = await c.req.text();
    let raw: unknown = null;
    if (text.trim() !== "") {
      try {
        raw = JSON.parse(text);
      } catch {
        return c.json({ error: "invalid_json" }, 400);
      }
    }
    if (raw === null) {
      deps.buildInfo.set(null);
      return c.json({ ok: true });
    }
    const body = buildInfoSchema.safeParse(raw);
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    deps.buildInfo.set(body.data);
    return c.json({ ok: true });
  });
  r.post("/clock", async (c) => {
    const { now } = await c.req.json<{ now: string }>();
    deps.clock.set(now);
    return c.json({ ok: true });
  });
  /**
   * Bật/tắt "project đã cấu hình" (022): `false` = đồng bộ với danh sách rỗng, `true` = đồng bộ lại `[org:fake/1]`
   * (013a: qua `SyncConfiguredProjects`); `/reset` nạp lại mặc định. Sai dạng → 400.
   */
  r.post("/project", async (c) => {
    const body = z.object({ configured: z.boolean() }).strict().safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "bad_request" }, 400);
    if (body.data.configured) deps.projects.reset();
    else deps.projects.sync([]);
    return c.json({ ok: true });
  });
  /** Đồng bộ danh sách project như khi khởi động (013a, `SyncConfiguredProjects`); mặc định ownerType "org", statusField "Status", closedStatuses []. Sai dạng → 400. */
  r.post("/projects", async (c) => {
    const body = z.object({ projects: z.array(projectSpecSchema) }).strict().safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "bad_request" }, 400);
    return c.json({ ok: true, ...deps.projects.sync(body.data.projects) });
  });
  /** Nạp board riêng của một project (013a); board chưa nạp là rỗng. `/github/issues` vẫn là board của org:fake/1. Sai dạng → 400. */
  r.post("/github/board", async (c) => {
    const body = boardSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "bad_request" }, 400);
    const { project, title, issues, statusOptions } = body.data;
    deps.github.seedBoard({ owner: project.owner, ownerType: project.ownerType, number: project.number }, { title, issues: issues as Parameters<FakeGitHub["seedBoard"]>[1]["issues"], ...(statusOptions ? { statusOptions } : {}) });
    return c.json({ ok: true });
  });
  /** Chạy một vòng poll tuần tự mọi project (013a); trả `PollRoundReport` (gốc = `PollReport` của project nặng nhất, kèm `projects`). Chưa có project → 409 `no_project`, không ghi `PollRecord` (022). */
  r.post("/poll", async (c) => {
    if (deps.projects.list().length === 0) return c.json({ error: "no_project" }, 409);
    return c.json(await deps.pollCycle.run());
  });
  /** Chạy hàng đợi dịch tới khi hết job chạy được tại giờ hiện tại (006), rồi gửi hết toast đang chờ (007); trả `TranslationReport`. */
  r.post("/translate", async (c) => {
    const report = await deps.translationWorker.drain();
    await deps.toastDispatcher.drain();
    return c.json(report);
  });
  /** Nạp lỗi cho `count` lần dịch kế tiếp. */
  r.post("/translator/failures", async (c) => {
    const { count, reason } = await c.req.json<{ count: number; reason: TranslationFailureReason }>();
    if (!Number.isInteger(count) || count < 0 || !FAILURE_REASONS.includes(reason)) return c.json({ error: "bad_request" }, 400);
    deps.scriptedTranslator.failNext(count, reason);
    return c.json({ ok: true });
  });
  /** Bản dịch cố định theo text nguồn (010): body `{ outputs: Record<string, string> }`, thay toàn bộ bản đã nạp; sai dạng → 400; `/reset` xoá. */
  r.post("/translator/outputs", async (c) => {
    const body = z.object({ outputs: z.record(z.string(), z.string()) }).strict().safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "bad_request" }, 400);
    deps.scriptedTranslator.setOutputs(body.data.outputs);
    return c.json({ ok: true });
  });
  /** Giữ các lần dịch kế tiếp (treo tới `release`). */
  r.post("/translator/hold", (c) => {
    deps.scriptedTranslator.hold();
    return c.json({ ok: true });
  });
  r.post("/translator/release", (c) => {
    deps.scriptedTranslator.release();
    return c.json({ ok: true });
  });
  /** Bắt đầu dịch (bơm worker) mà không chờ xong. */
  r.post("/translate/start", (c) => {
    deps.translationWorker.pump();
    return c.json({ ok: true });
  });
  r.get("/toasts", (c) => c.json(deps.notifier.sent));
  return r;
}
