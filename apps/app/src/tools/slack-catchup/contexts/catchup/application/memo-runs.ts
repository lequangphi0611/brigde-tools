import type { ChangeSignals } from "../../../../../shared/ports/change-signals.port.ts";
import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { ErrorReporter } from "../../../../../shared/ports/error-reporter.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { vnDaysBetween, parseVnDate } from "../../../../../shared/vn-date.ts";
import type { MemoSelection, MemoSelectionInput } from "../domain/memo-selection.ts";
import type { ChannelReadStatus, MemoStatus } from "../domain/memo-run.ts";
import type { SlackCheckFailure } from "../domain/slack-connection.ts";
import { parseCallNames } from "../domain/summary-prompt.ts";
import type { AllowedWorkspaceRepository } from "./allowed-workspace-repository.port.ts";
import type { CatchupChannels, SelectionProblem } from "./catchup-channels.ts";
import type { CatchupCredentialReason, CatchupGatewayReason } from "./catchup-ai.port.ts";
import { catchupLine } from "./catchup-line.ts";
import { createMemo, type CreateMemoDeps, type MemoDraft, type MemoProgress } from "./create-memo.ts";
import type { MemoAiCallStat } from "./memo-ai-calls.ts";
import type { MemoAiSource } from "./memo-ai-source.port.ts";
import { memoErrorsOf } from "./memo-errors.ts";
import { memoDetailOf, type MemoDetail } from "./memo-detail.ts";
import type { MemoChannel, MemoRecord, MemoRepository, MemoResult } from "./memo-repository.port.ts";
import type { SlackCredentials } from "./slack-credentials.ts";

/** Chủ đề đẩy (052): memo của người nhận đổi trạng thái hoặc tiến độ. */
export const CATCHUP_MEMO_TOPIC = "slack-catchup.memo";
/** `reason` của memo `cancelled` khi admin gỡ workspace (178); chủ memo tự huỷ thì `null`. */
export const WORKSPACE_REMOVED_REASON = "workspace_removed";

export interface MemoRunsDeps extends CreateMemoDeps {
  readonly channels: Pick<CatchupChannels, "checkSelection">;
  readonly credentials: Pick<SlackCredentials, "forUser" | "verify" | "reportFailure">;
  readonly workspaces: Pick<AllowedWorkspaceRepository, "list">;
  readonly ai: MemoAiSource;
  readonly memos: MemoRepository;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  readonly signals: ChangeSignals;
  /** Báo memo hỏng, hoặc xong một phần vì Slack hay AI (221). */
  readonly errors?: ErrorReporter;
  readonly classifyStorageError: (e: unknown) => { sqliteCode?: number } | undefined;
  /** Chỉ nhận dòng dựng từ `catchupLine`. */
  readonly log: (line: string) => void;
}

export interface NewMemoInput extends MemoSelectionInput {
  readonly callNames: readonly string[];
}

export interface MemoChannelView extends Pick<MemoChannel, "label" | "workspaceId" | "workspaceName" | "channelId" | "name" | "isPrivate"> {
  /** `null` khi chưa có kết quả. */
  readonly read: ChannelReadStatus | null;
  /** Workspace đã bị admin gỡ (178): memo vẫn đọc được, nhưng không chạy lại được với channel này. */
  readonly workspaceRemoved: boolean;
}

export interface MemoView extends Pick<MemoRecord, "id" | "reason" | "from" | "to" | "callNames" | "createdAt" | "finishedAt" | "ai"> {
  readonly status: MemoStatus;
  readonly channels: readonly MemoChannelView[];
  /** Chỉ khi `running`. */
  readonly progress: MemoProgress | null;
}

export type StartMemoRefusal =
  | { readonly error: "invalid_call_names" | "memo_running" | "request_closed" }
  | { readonly error: "ai_unavailable"; readonly reason: CatchupCredentialReason | CatchupGatewayReason }
  | { readonly error: "selection_invalid"; readonly problem: SelectionProblem }
  | { readonly error: "slack_check_failed"; readonly workspaceId: number; readonly check: SlackCheckFailure };

export type StartMemoResult = { readonly ok: true; readonly memo: MemoView } | ({ readonly ok: false } & StartMemoRefusal);
export type CancelMemoResult = { readonly ok: true; readonly memo: MemoView } | { readonly ok: false; readonly error: "memo_not_found" | "memo_not_running" };

export type DeleteMemoResult = { readonly ok: true } | { readonly ok: false; readonly error: "memo_not_found" | "memo_running" };

/** Lần chạy đang giữ chỗ. `id` có từ khi mọi bước kiểm đạt. */
interface Run {
  readonly userId: number;
  readonly controller: AbortController;
  readonly workspaceIds: ReadonlySet<number>;
  id: number | null;
  progress: MemoProgress;
}

const refused = (refusal: StartMemoRefusal): StartMemoResult => ({ ok: false, ...refusal });

/**
 * Tạo memo chạy nền trong process (176, ADR-0073): cả app một memo mỗi lúc, không hàng đợi. Tiến độ chỉ ở bộ nhớ; kết quả ghi một lần lúc
 * xong. Request tạo memo trả lời ngay sau khi kiểm xong; đóng trang không dừng memo.
 */
export class MemoRuns {
  private current: Run | null = null;
  private stopped = false;

  constructor(private readonly deps: MemoRunsDeps) {}

  /** Memo còn `running` từ lần chạy trước của app là memo dở: đánh dấu gián đoạn. Gọi một lần sau khi app lên. Không ném. */
  recover(): void {
    const { memos, unitOfWork, clock, log } = this.deps;
    try {
      const count = unitOfWork.run(() => memos.interruptRunning(clock.now().toISOString()));
      if (count > 0) log(catchupLine.memosInterrupted(count));
    } catch (e) {
      this.logFailure("memo_recover", e);
    }
  }

  /** App đang tắt: dừng memo đang chạy và đánh dấu gián đoạn trước khi DB đóng. Không ném, không nhận memo mới. */
  stop(): void {
    this.stopped = true;
    const run = this.current;
    if (run === null) return;
    this.current = null;
    run.controller.abort();
    if (run.id !== null) this.recover();
  }

  /** Kiểm mọi thứ rồi bắt đầu chạy nền. `opts.signal` là của request: đóng trang trong lúc kiểm thì không tạo memo. */
  async start(userId: number, input: NewMemoInput, opts: { readonly signal?: AbortSignal } = {}): Promise<StartMemoResult> {
    const callNames = parseCallNames(input.callNames);
    if (callNames === null) return refused({ error: "invalid_call_names" });
    if (this.current !== null || this.stopped) return refused({ error: "memo_running" });
    const run: Run = { userId, controller: new AbortController(), workspaceIds: new Set(input.channels.map((c) => c.workspaceId)), id: null, progress: { step: "reading", done: 0, total: input.channels.length, waiting: null } };
    // Giữ chỗ trước mọi `await`: hai request cùng lúc thì chỉ một được chạy.
    this.current = run;
    try {
      const checked = await this.check(userId, input, opts.signal);
      if ("error" in checked) return refused(checked);
      if (opts.signal?.aborted || this.stopped) return refused({ error: "request_closed" });
      const { selection } = checked;
      const names = new Map(this.deps.workspaces.list().map((w) => [w.id, w]));
      const channels = selection.channels.flatMap((c, i): MemoChannel[] => {
        const workspace = names.get(c.workspaceId);
        return workspace === undefined
          ? []
          : [{ label: `ch${i + 1}`, workspaceId: c.workspaceId, workspaceName: workspace.name, workspaceHost: workspace.host, channelId: c.channelId, name: c.name, isPrivate: c.isPrivate }];
      });
      if (channels.length < selection.channels.length) {
        const gone = selection.channels.find((c) => !names.has(c.workspaceId));
        return refused({ error: "selection_invalid", problem: { reason: "workspace_not_found", workspaceId: gone?.workspaceId ?? 0 } });
      }
      const { memos, unitOfWork, clock, log } = this.deps;
      const createdAt = clock.now().toISOString();
      run.id = unitOfWork.run(() => {
        // Hàng `running` sót lại (lần đánh dấu lúc khởi động bị lỗi) không được chặn memo mới.
        memos.interruptRunning(createdAt);
        return memos.create({ userId, from: selection.from, to: selection.to, callNames, channels, createdAt });
      });
      log(catchupLine.memoStarted(userId, run.id, channels.length, daysOf(selection.from, selection.to)));
      void this.execute(run, run.id, { from: selection.from, to: selection.to, callNames, channels });
      return { ok: true, memo: this.requireView(userId, run.id) };
    } finally {
      if (run.id === null && this.current === run) this.current = null;
    }
  }

  /** Huỷ memo đang chạy của chính người gọi. Có hiệu lực ngay: memo mới tạo được liền, nội dung đã đọc bị bỏ. */
  cancel(userId: number, id: number): CancelMemoResult {
    const run = this.current;
    if (run === null || run.id !== id || run.userId !== userId) {
      return { ok: false, error: this.deps.memos.of(userId, id) === null ? "memo_not_found" : "memo_not_running" };
    }
    this.deps.unitOfWork.run(() => this.deps.memos.close(id, "cancelled", this.deps.clock.now().toISOString()));
    this.current = null;
    run.controller.abort();
    this.deps.log(catchupLine.memoCancelled(userId, id));
    return { ok: true, memo: this.requireView(userId, id) };
  }

  /** Có memo đang chạy, của bất kỳ ai, đọc channel ở workspace này không (178). Memo còn ở bước kiểm thì chưa tính. */
  isRunningIn(workspaceId: number): boolean {
    const run = this.current;
    return run !== null && run.id !== null && run.workspaceIds.has(workspaceId);
  }

  /**
   * Workspace vừa bị gỡ (178): dừng memo đang chạy có channel ở đó, của bất kỳ ai, như chủ memo tự huỷ nhưng ghi lý do. Memo còn ở bước kiểm
   * thì `start` tự từ chối vì workspace không còn. Không ném: token đã xoá rồi, DB lỗi ở đây thì hàng đọc ra là gián đoạn.
   */
  stopIn(workspaceId: number): void {
    const run = this.current;
    if (run === null || run.id === null || !run.workspaceIds.has(workspaceId)) return;
    const { id, userId } = run;
    const { memos, unitOfWork, clock, signals, log } = this.deps;
    this.current = null;
    run.controller.abort();
    try {
      unitOfWork.run(() => memos.close(id, "cancelled", clock.now().toISOString(), WORKSPACE_REMOVED_REASON));
      log(catchupLine.memoStopped(userId, id, workspaceId));
    } catch (e) {
      this.logFailure("memo_stop", e);
    }
    signals.signal([CATCHUP_MEMO_TOPIC], { userId });
  }

  /**
   * Memo mới nhất của người gọi, app có đang bận với memo của người khác không, và AI của người gọi còn thiếu gì (chỉ đọc cấu hình, không gọi
   * AI hay Slack).
   */
  latest(userId: number): { readonly memo: MemoView | null; readonly busy: boolean; readonly aiUnavailable: CatchupCredentialReason | CatchupGatewayReason | null } {
    const record = this.deps.memos.latestOf(userId);
    return {
      memo: record === null ? null : this.viewOf(record),
      busy: this.current !== null && this.current.userId !== userId,
      aiUnavailable: this.deps.ai.unavailableFor(userId),
    };
  }

  /** Mọi memo của người gọi, mới nhất trước, không kèm nội dung (177). */
  list(userId: number): readonly MemoView[] {
    const allowed = this.allowedWorkspaceIds();
    return this.deps.memos.listOf(userId).map((record) => this.viewOf(record, allowed));
  }

  /** Một memo của người gọi kèm nội dung (177); không có, hoặc của người khác → `null`. */
  read(userId: number, id: number): { readonly memo: MemoView; readonly detail: MemoDetail | null } | null {
    const { memos } = this.deps;
    const record = memos.of(userId, id);
    const stored = record === null ? null : memos.resultOf(userId, id);
    return record === null || stored === null ? null : { memo: this.viewOf(record), detail: memoDetailOf(record, stored) };
  }

  /** Xoá hẳn một memo của người gọi (177). Memo đang chạy phải huỷ trước. */
  delete(userId: number, id: number): DeleteMemoResult {
    const { memos, unitOfWork, log } = this.deps;
    if (this.current !== null && this.current.id === id && this.current.userId === userId) return { ok: false, error: "memo_running" };
    if (!unitOfWork.run(() => memos.remove(userId, id))) return { ok: false, error: "memo_not_found" };
    log(catchupLine.memoDeleted(userId, id));
    return { ok: true };
  }

  /** Mọi điều kiện để bắt đầu, từ rẻ tới đắt. Lựa chọn trả về là danh sách thật của token, không phải mã trình duyệt gửi. */
  private async check(userId: number, input: NewMemoInput, signal: AbortSignal | undefined): Promise<StartMemoRefusal | { readonly selection: MemoSelection }> {
    const { ai, channels, credentials } = this.deps;
    const opts = signal ? { signal } : {};
    // Kiểm AI trước vì không tốn lời gọi nào ra ngoài.
    const reason = ai.unavailableFor(userId);
    if (reason !== null) return { error: "ai_unavailable", reason };
    const checked = await channels.checkSelection(userId, { channels: input.channels, from: input.from, to: input.to }, opts);
    if (!checked.ok) return { error: "selection_invalid", problem: checked.problem };
    // Kiểm lại scope và workspace của từng token trước khi đọc tin (ADR-0070).
    const ids = [...new Set(checked.selection.channels.map((c) => c.workspaceId))];
    const results = await Promise.all(ids.map((id) => credentials.verify(userId, id, opts)));
    for (const [i, result] of results.entries()) {
      const workspaceId = ids[i] as number;
      if (result.kind === "failed") return { error: "slack_check_failed", workspaceId, check: result.failure };
      if (result.kind === "unusable") {
        const problem: SelectionProblem =
          result.reason === "workspace_not_found"
            ? { reason: "workspace_not_found", workspaceId }
            : { reason: "workspace_unavailable", workspaceId, source: { state: result.reason === "not_connected" ? "not_connected" : "needs_reentry" } };
        return { error: "selection_invalid", problem };
      }
    }
    return { selection: checked.selection };
  }

  private async execute(run: Run, id: number, draft: MemoDraft): Promise<void> {
    const { memos, unitOfWork, clock, signals, log, now } = this.deps;
    const { userId } = run;
    const startedAt = now();
    const live = (): boolean => this.current === run;
    const onProgress = (progress: MemoProgress): void => {
      if (!live()) return;
      run.progress = progress;
      signals.signal([CATCHUP_MEMO_TOPIC], { userId });
    };
    try {
      const { result, aiCalls } = await this.make(userId, draft, run.controller.signal, onProgress);
      // App đang tắt: `stop()` đã ghi trạng thái, DB có thể đã đóng.
      if (this.stopped) return;
      const applied = unitOfWork.run(() => {
        const finished = result !== null && memos.finish(id, { ...result, finishedAt: clock.now().toISOString() });
        // Memo bị huỷ vẫn đã tốn token: giữ số đo, không giữ nội dung.
        memos.addAiCalls(id, aiCalls);
        return finished;
      });
      if (applied && result !== null) for (const error of memoErrorsOf(userId, result)) this.deps.errors?.report(error);
      if (applied && result !== null) log(catchupLine.memoFinished(userId, id, { ...result, aiCalls, ms: Math.round(now() - startedAt) }));
    } catch (e) {
      // Không ghi được kết quả: hàng còn `running`, đọc ra là gián đoạn (`viewOf`), lần tạo memo sau hoặc lần khởi động sau dọn.
      this.logFailure("memo_save", e);
      this.deps.errors?.report({ kind: "system", tool: "slack-catchup", code: "memo_failed", detail: "storage", source: "memo", userId });
    } finally {
      if (live()) this.current = null;
      if (!this.stopped) signals.signal([CATCHUP_MEMO_TOPIC], { userId });
    }
  }

  private async make(userId: number, draft: MemoDraft, signal: AbortSignal, onProgress: (progress: MemoProgress) => void): Promise<{ readonly result: Omit<MemoResult, "finishedAt"> | null; readonly aiCalls: readonly MemoAiCallStat[] }> {
    try {
      return await createMemo(this.deps, { userId, draft, signal, onProgress });
    } catch (e) {
      if (!this.stopped) this.logFailure("memo_run", e);
      return { result: { status: "failed", reason: "internal", content: null, channels: [] }, aiCalls: [] };
    }
  }

  private logFailure(op: string, e: unknown): void {
    this.deps.log(catchupLine.fail(op, this.deps.classifyStorageError(e)?.sqliteCode));
  }

  private requireView(userId: number, id: number): MemoView {
    const record = this.deps.memos.of(userId, id);
    if (record === null) throw new Error("memo vừa ghi không đọc lại được");
    return this.viewOf(record);
  }

  private allowedWorkspaceIds(): ReadonlySet<number> {
    return new Set(this.deps.workspaces.list().map((w) => w.id));
  }

  private viewOf(record: MemoRecord, allowed = this.allowedWorkspaceIds()): MemoView {
    const running = this.current !== null && this.current.id === record.id ? this.current : null;
    // Hàng ghi `running` mà không ai đang chạy: app đã tắt giữa chừng.
    const status = record.status === "running" && running === null ? "interrupted" : record.status;
    const { id, reason, from, to, callNames, createdAt, finishedAt, ai } = record;
    return {
      id,
      status,
      reason,
      from,
      to,
      callNames,
      createdAt,
      finishedAt,
      channels: record.channels.map(({ label, workspaceId, workspaceName, channelId, name, isPrivate }, i) => ({ label, workspaceId, workspaceName, channelId, name, isPrivate, read: record.reads[i] ?? null, workspaceRemoved: !allowed.has(workspaceId) })),
      progress: status === "running" && running !== null ? running.progress : null,
      ai,
    };
  }
}

/** Số ngày của khoảng, gồm cả hai đầu; chỉ cho dòng log. */
function daysOf(from: string, to: string): number {
  const a = parseVnDate(from);
  const b = parseVnDate(to);
  return a === null || b === null ? 0 : vnDaysBetween(a, b) + 1;
}
