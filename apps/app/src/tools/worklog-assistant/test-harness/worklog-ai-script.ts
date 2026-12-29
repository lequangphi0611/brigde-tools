/** Lý do lỗi mà kịch bản AI của harness ném (095 D-10): composition root đổi thành `AiCallFailure` của AI core. */
export const WORKLOG_AI_FAIL_REASONS = ["timeout", "key_rejected", "access_denied", "rate_limited", "unreachable", "bad_output", "process_failed"] as const;
export type WorklogAiFailReason = (typeof WORKLOG_AI_FAIL_REASONS)[number];

/** Một bước kịch bản: trả `output` (đầu ra AI chưa kiểm) hoặc ném lỗi `fail`. */
export type WorklogAiStep = { readonly output: unknown } | { readonly fail: WorklogAiFailReason };

/**
 * Kịch bản AI soạn nháp của app fake (095 D-10), do harness điều khiển. Không import `@app/ai-core` (L17): composition root đọc bước tiếp
 * theo trong hàm `script` của `FakeAiProvider` và đổi `{ fail }` thành `AiCallFailure`, hàng đợi rỗng thành `process_failed`.
 * Chỉ giữ trong bộ nhớ: không bao giờ ghi token; `lastModel` là model của key (không bí mật, e2e kiểm key cá nhân được dùng).
 * (099 D-8) `lastExamples`: mảng `examples` trong JSON `content` của lần gọi gần nhất (giữ nguyên văn, chỉ trong bộ nhớ, không log);
 * `null` khi chưa gọi từ lần reset, `content` không phải JSON object, không có khoá `examples` hoặc `examples` không phải mảng.
 */
export class WorklogAiScript {
  private queue: WorklogAiStep[] = [];
  private calls = 0;
  private lastModel: string | null = null;
  private lastExamples: unknown[] | null = null;

  /** Thay cả hàng đợi; không đổi bộ đếm. */
  set(steps: readonly WorklogAiStep[]): void {
    this.queue = [...steps];
  }

  /**
   * Một lần gọi provider: tăng `calls`, nhớ model và mảng `examples` của `content` (099, ghi trước khi lấy bước), lấy bước đầu hàng đợi
   * (`null` = hết kịch bản).
   */
  next(model: string | null, content: string): WorklogAiStep | null {
    this.calls += 1;
    this.lastModel = model;
    this.lastExamples = examplesOf(content);
    return this.queue.shift() ?? null;
  }

  stats(): { readonly calls: number; readonly lastModel: string | null; readonly lastExamples: unknown[] | null } {
    return { calls: this.calls, lastModel: this.lastModel, lastExamples: this.lastExamples };
  }

  reset(): void {
    this.queue = [];
    this.calls = 0;
    this.lastModel = null;
    this.lastExamples = null;
  }
}

/** Khoá `examples` của `content` nếu `content` là JSON object và khoá đó là mảng; khác → `null`. */
function examplesOf(content: string): unknown[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const examples = (parsed as Record<string, unknown>)["examples"];
  return Array.isArray(examples) ? examples : null;
}
