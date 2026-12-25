import { CATCHUP_AI_STOP_REASONS, type CatchupAi, type CatchupAiCall, type CatchupAiFailureReason, type CatchupAiRequest } from "./catchup-ai.port.ts";
import type { Wait } from "./slack-retry.ts";

/** Số lần gọi AI cùng lúc của một memo, tính chung mọi channel (176, user chốt 2026-12-24 theo đề xuất 2–3 ở spec 173). */
export const MEMO_AI_CONCURRENCY = 3;
/** Gateway bảo chờ lâu hơn mức này thì coi như bị từ chối, không chờ. */
export const MAX_GATEWAY_WAIT_SEC = 120;

export type MemoAiStep = "summarize" | "merge";

/** Số đo của một request tới gateway: chỉ mã và số, không nội dung Slack, không tên channel. */
export interface MemoAiCallStat {
  readonly step: MemoAiStep;
  /** Nhãn channel (`ch1`…); `null` ở bước gộp. */
  readonly channel: string | null;
  /** 1, hoặc 2 khi gọi lại sau khi chờ. */
  readonly attempt: 1 | 2;
  /** Số ký tự nội dung gửi đi (không tính system prompt và schema). */
  readonly contentChars: number;
  readonly result: "ok" | CatchupAiFailureReason;
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly ms: number;
}

export interface MemoAiCallsDeps {
  readonly wait: Wait;
  /** Mốc ms đơn điệu. */
  readonly now: () => number;
  /** Người dùng huỷ, hoặc app đang tắt. */
  readonly signal: AbortSignal;
  readonly concurrency?: number;
}

/**
 * Mọi lần gọi AI của **một** lần tạo memo (176). Bọc port `CatchupAi`, nên khoá gateway (ADR-0071) được kiểm lại ở từng request, kể cả lần
 * gọi song song và lần gọi lại.
 * - Tối đa `concurrency` request cùng lúc cho mọi channel.
 * - Gateway bị giới hạn hoặc quá tải **và** bảo chờ (≤ `MAX_GATEWAY_WAIT_SEC`): không request nào mới được gửi trong lúc chờ, phần còn lại
 *   của memo chạy từng request một, và request đó được gửi lại đúng một lần. Không bảo chờ bao lâu thì không gọi lại.
 * - Lỗi dừng (`CATCHUP_AI_STOP_REASONS`) hoặc bị huỷ: cắt các request đang chạy, không gửi thêm; mọi lần gọi còn lại nhận cùng một lý do.
 * Không log, không lưu; số đo ở `stats`.
 */
export class MemoAiCalls {
  readonly stats: MemoAiCallStat[] = [];
  /** Số lần gateway bảo chờ và tổng thời gian đã chờ. */
  readonly waits = { count: 0, ms: 0 };
  private readonly stop = new AbortController();
  private stopReason: CatchupAiFailureReason | null = null;
  private limit: number;
  private active = 0;
  private resumeAt = 0;
  private queue: Array<() => void> = [];

  constructor(
    private readonly ai: CatchupAi,
    private readonly deps: MemoAiCallsDeps,
  ) {
    this.limit = deps.concurrency ?? MEMO_AI_CONCURRENCY;
    if (deps.signal.aborted) this.stopWith("aborted");
    else deps.signal.addEventListener("abort", () => this.stopWith("aborted"), { once: true, signal: this.stop.signal });
  }

  /** Port cho một bước. `signal` của từng lần gọi bị bỏ qua: việc dừng là của cả memo (`deps.signal`). */
  of(step: MemoAiStep, channel: string | null): CatchupAi {
    return { call: (request) => this.call(step, channel, request) };
  }

  private async call(step: MemoAiStep, channel: string | null, request: CatchupAiRequest): Promise<CatchupAiCall> {
    for (const attempt of [1, 2] as const) {
      const stopped = await this.acquire();
      if (stopped !== null) return { ok: false, reason: stopped, ...(attempt === 1 ? { sent: false as const } : {}) };
      const result = await this.send(step, channel, request, attempt);
      const next = result.ok ? "return" : this.afterFailure(result, attempt);
      // Trả chỗ sau khi đã xét kết quả: request đang xếp hàng không được lọt ra khi memo phải chờ hoặc phải dừng.
      this.active--;
      this.wake();
      if (next === "retry") continue;
      // Request bị cắt vì request khác gặp lỗi dừng: báo lý do gốc, không phải `aborted`.
      return result.ok || this.stopReason === null ? result : { ok: false, reason: this.stopReason };
    }
    return { ok: false, reason: "failed" }; // không tới: lần 2 luôn trả ở trên
  }

  private afterFailure(failure: Extract<CatchupAiCall, { ok: false }>, attempt: 1 | 2): "return" | "retry" {
    if (this.stopReason !== null) return "return";
    const waitSec = failure.retryAfterSec;
    if (attempt === 1 && waitSec !== undefined && waitSec <= MAX_GATEWAY_WAIT_SEC) {
      this.limit = 1;
      this.waits.count++;
      this.resumeAt = Math.max(this.resumeAt, this.deps.now() + waitSec * 1000);
      return "retry";
    }
    if (CATCHUP_AI_STOP_REASONS.has(failure.reason)) this.stopWith(failure.reason);
    return "return";
  }

  private async send(step: MemoAiStep, channel: string | null, request: CatchupAiRequest, attempt: 1 | 2): Promise<CatchupAiCall> {
    const startedAt = this.deps.now();
    let result: CatchupAiCall;
    try {
      result = await this.ai.call(request, { signal: this.stop.signal });
    } catch {
      result = { ok: false, reason: "failed" };
    }
    this.stats.push({
      step,
      channel,
      attempt,
      contentChars: request.content.length,
      result: result.ok ? "ok" : result.reason,
      inputTokens: result.ok ? (result.usage?.inputTokens ?? null) : null,
      outputTokens: result.ok ? (result.usage?.outputTokens ?? null) : null,
      ms: Math.max(0, Math.round(this.deps.now() - startedAt)),
    });
    return result;
  }

  /** Giữ một chỗ để gửi; trả lý do khi memo đã dừng. */
  private async acquire(): Promise<CatchupAiFailureReason | null> {
    for (;;) {
      if (this.stopReason !== null) return this.stopReason;
      const waitMs = this.resumeAt - this.deps.now();
      if (this.active < this.limit && waitMs <= 0) {
        this.active++;
        return null;
      }
      if (this.active < this.limit) {
        // Một người chờ đồng hồ thay cho cả hàng: giữ chỗ trong lúc chờ rồi xét lại.
        this.active++;
        const before = this.deps.now();
        await this.deps.wait(waitMs, this.stop.signal);
        this.waits.ms += Math.max(0, Math.round(this.deps.now() - before));
        this.active--;
        continue;
      }
      await new Promise<void>((resolve) => this.queue.push(resolve));
    }
  }

  private wake(): void {
    for (const resolve of this.queue.splice(0)) resolve();
  }

  private stopWith(reason: CatchupAiFailureReason): void {
    if (this.stopReason !== null) return;
    this.stopReason = reason;
    this.stop.abort();
    this.wake();
  }
}
