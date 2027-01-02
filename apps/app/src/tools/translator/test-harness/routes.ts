import { Hono } from "hono";
import { z } from "zod";
import { CLI_CONFIG_FIELDS, type TranslationFailureReason } from "@app/core-translate";
import type { PollRecorder } from "../contexts/tracking/application/poll-recorder.ts";
import type { CleanIssueContents } from "../contexts/tracking/application/clean-issue-contents.ts";
import type { TranslationWorker } from "../contexts/translation/application/translation-worker.ts";
import type { ToastDispatcher } from "../contexts/notification/application/toast-dispatcher.ts";
import type { EnvironmentChecks } from "../contexts/operations/application/environment-checks.ts";
import type { GitHubFailureReason } from "../shared/ports/github-gateway.port.ts";
import type { FakeGitHub, RecordingNotifier } from "./fakes.ts";
import type { HarnessProjects } from "./harness-projects.ts";
import type { ScriptedClaudeCliProbe } from "./scripted-claude-cli-probe.ts";
import type { ScriptedTranslator } from "./scripted-translator.ts";
import type { EngineCallLog } from "./recording-engine.ts";

/**
 * Route `/__test__` riêng của tool translator (GitHub giả, poll, dịch, toast, project, probe Claude CLI). URL tương đối;
 * `apps/app/src/test-harness/routes.ts` mount chúng ở gốc `/__test__` (028b D-5).
 */
const FAILURE_REASONS: readonly TranslationFailureReason[] = ["not_configured", "input_too_large", "timeout", "process_failed", "bad_output", "output_too_large"];
/** 116 (D-9): `detail` nhận được của `/translator/failures`: các lý do AI mà `AiTranslator` giữ ở `detail` (`DETAIL_REASONS`). */
const FAILURE_DETAILS: readonly string[] = ["key_rejected", "access_denied", "rate_limited", "unreachable", "credential_unsupported"];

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
  /** 054a: node id con theo thứ tự GitHub (`GitHubFixture.subIssues`). */
  subIssues: z.array(z.string()).optional(),
  /** 135: tên label theo thứ tự GitHub (`GitHubFixture.labels`). */
  labels: z.array(z.string()).optional(),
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


/** 104: tập login của GitHub giả (mỗi login 1–100 ký tự, tối đa 100 login). */
const githubUsersSchema = z.object({ logins: z.array(z.string().min(1).max(100)).max(100) }).strict();

export interface TranslatorHarnessDeps {
  github: FakeGitHub;
  notifier: RecordingNotifier;
  pollCycle: PollRecorder;
  contentCleanup: CleanIssueContents;
  claudeCliProbe: ScriptedClaudeCliProbe;
  projects: HarnessProjects;
  environmentChecks: EnvironmentChecks;
  translationWorker: TranslationWorker;
  scriptedTranslator: ScriptedTranslator;
  /** Sổ lần gọi engine theo provider (071, D-9). */
  engineCalls: EngineCallLog;
  toastDispatcher: ToastDispatcher;
}

export interface TranslatorHarness {
  routes: Hono;
  /** Phần của `/reset` chạy trước khi xoá bảng (FakeGitHub, toast, ScriptedTranslator, chờ worker, probe, EnvironmentChecks). */
  resetBeforeStorage(): Promise<void>;
  /** Phần của `/reset` chạy sau khi xoá bảng: nạp lại project mặc định `org:fake/1` (013a). */
  resetAfterStorage(): void;
}

export function translatorHarness(deps: TranslatorHarnessDeps): TranslatorHarness {
  const r = new Hono();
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
  /** 104 (D-4): thay toàn bộ tập login mà `FakeGitHub.findUser` biết; body `{ logins: string[] }`, sai dạng → 400; `/reset` xoá. */
  r.post("/github/users", async (c) => {
    const body = githubUsersSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "bad_request" }, 400);
    deps.github.setUsers(body.data.logins);
    return c.json({ ok: true });
  });
  /** 104 (D-4): `count` lần gọi `findUser` kế tiếp ném `GitHubFailure(reason)`; công tắc riêng, không chung với `/github/failures`. */
  r.post("/github/user-lookup-failures", async (c) => {
    const body = await c.req.json<{ count: number; reason: GitHubFailureReason }>().catch(() => null);
    if (!body || !Number.isInteger(body.count) || body.count < 0 || !GITHUB_FAILURE_REASONS.includes(body.reason)) return c.json({ error: "bad_request" }, 400);
    deps.github.failNextUserLookup(body.count, body.reason);
    return c.json({ ok: true });
  });
  /** 104 (D-4): số lần app gọi `findUser` từ lần `/reset` gần nhất (không trả login). */
  r.get("/github/user-lookups", (c) => c.json({ lookups: deps.github.userLookups }));
  /** Đặt kết quả cho mọi lần kiểm Claude CLI kế tiếp (009); body là một `ClaudeCliCheck`, sai dạng → 400; `/reset` xoá. */
  r.post("/claude-cli/probe", async (c) => {
    const body = claudeCliCheckSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "bad_request" }, 400);
    deps.claudeCliProbe.set(body.data as Parameters<ScriptedClaudeCliProbe["set"]>[0]);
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
  /** Chạy một lượt dọn nội dung issue đã đóng (230); trả `{ run }`, `run` là `CleanupRun`, hoặc `null` khi đang tắt. */
  r.post("/issue-cleanup", async (c) => c.json({ run: await deps.contentCleanup.run() }));
  /** Chạy hàng đợi dịch tới khi hết job chạy được tại giờ hiện tại (006), rồi gửi hết toast đang chờ (007); trả `TranslationReport`. */
  r.post("/translate", async (c) => {
    const report = await deps.translationWorker.drain();
    await deps.toastDispatcher.drain();
    return c.json(report);
  });
  /** Nạp lỗi cho `count` lần dịch kế tiếp. */
  r.post("/translator/failures", async (c) => {
    const { count, reason, detail } = await c.req.json<{ count: number; reason: TranslationFailureReason; detail?: unknown }>();
    if (!Number.isInteger(count) || count < 0 || !FAILURE_REASONS.includes(reason)) return c.json({ error: "bad_request" }, 400);
    // 116 (D-9): `detail` tuỳ chọn = lý do AI mà `AiTranslator` giữ khi gộp lỗi gateway vào `TranslationFailure`.
    if (detail !== undefined && !FAILURE_DETAILS.includes(detail as string)) return c.json({ error: "bad_request" }, 400);
    deps.scriptedTranslator.failNext(count, reason, detail as string | undefined);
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
  /**
   * Lần gọi engine theo thứ tự (071, D-9): `{ calls: [{ provider, model }] }`, ghi khi engine được gọi (lần trượt cache), trước lỗi
   * nạp và `hold`; `model` = model của key với `anthropic-api`, `null` với `claude-cli`. Không token, không URL. `/reset` xoá.
   */
  r.get("/translator/engine-calls", (c) => c.json({ calls: deps.engineCalls.list() }));
  /** Bắt đầu dịch (bơm worker) mà không chờ xong. */
  r.post("/translate/start", (c) => {
    deps.translationWorker.pump();
    return c.json({ ok: true });
  });
  r.get("/toasts", (c) => c.json(deps.notifier.sent));
  return {
    routes: r,
    async resetBeforeStorage() {
      deps.github.reset();
      deps.notifier.sent.length = 0;
      deps.scriptedTranslator.reset();
      // Lần dịch đang treo vừa được thả: chờ job cũ chạy xong (027). Không chờ thì `finally → pump()` của nó có thể
      // nhận job của test sau trước khi test đó kịp `hold`.
      await deps.translationWorker.settle();
      deps.engineCalls.reset(); // sau `settle`: lần gọi của job cũ vừa được thả không lọt sang test sau
      deps.claudeCliProbe.reset();
      deps.environmentChecks.reset();
    },
    resetAfterStorage() {
      deps.projects.reset(); // bảng project vừa bị xoá: nạp lại org:fake/1 (013a)
    },
  };
}
