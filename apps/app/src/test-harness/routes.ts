import { Hono } from "hono";
import type { Database } from "../shared/infrastructure/sqlite/open-database.ts";
import { clearAllTables } from "./clear-storage.ts";
import type { PollRecorder } from "../contexts/tracking/application/poll-recorder.ts";
import type { TranslationWorker } from "../contexts/translation/application/translation-worker.ts";
import type { ToastDispatcher } from "../contexts/notification/application/toast-dispatcher.ts";
import type { ScriptedTranslator } from "./scripted-translator.ts";
import type { TranslationFailureReason } from "@app/core-translate";
import type { GitHubFailureReason } from "../shared/ports/github-gateway.port.ts";
import type { FakeGitHub, RecordingNotifier, ControllableClock } from "./fakes.ts";

/**
 * API điều khiển CHỈ dành cho e2e. Chỉ được mount khi APP_ADAPTERS=fake (xem main.ts).
 * E2E dùng nó để: nạp dữ liệu GitHub giả, chỉnh đồng hồ, đọc toast đã bắn, reset state.
 */
const FAILURE_REASONS: readonly TranslationFailureReason[] = ["not_configured", "input_too_large", "timeout", "process_failed", "bad_output"];

const GITHUB_FAILURE_REASONS: readonly GitHubFailureReason[] = [
  "gh_not_found", "not_authenticated", "scope_missing", "project_not_found", "projects_v2_unsupported", "network", "timeout", "process_failed", "bad_output",
];

export function testHarnessRoutes(deps: {
  storage: Database;
  github: FakeGitHub;
  notifier: RecordingNotifier;
  clock: ControllableClock;
  pollCycle: PollRecorder;
  translationWorker: TranslationWorker;
  scriptedTranslator: ScriptedTranslator;
  toastDispatcher: ToastDispatcher;
}) {
  const r = new Hono();
  r.post("/reset", (c) => {
    deps.github.reset();
    deps.notifier.sent.length = 0;
    deps.clock.reset();
    deps.scriptedTranslator.reset();
    clearAllTables(deps.storage);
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
  r.post("/clock", async (c) => {
    const { now } = await c.req.json<{ now: string }>();
    deps.clock.set(now);
    return c.json({ ok: true });
  });
  r.post("/poll", async (c) => c.json(await deps.pollCycle.run()));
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
