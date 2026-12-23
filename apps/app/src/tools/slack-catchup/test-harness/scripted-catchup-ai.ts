import type { CatchupAi, CatchupAiCall, CatchupAiFailureReason, CatchupAiRequest } from "../contexts/catchup/application/catchup-ai.port.ts";

/** Một bước kịch bản: đầu ra (chưa kiểm), lỗi, hoặc hàm dựng đầu ra từ request (vd. trả lời theo mã tin trong nội dung). */
export type ScriptedCatchupStep = { readonly output: unknown; readonly model?: string } | { readonly fail: CatchupAiFailureReason } | ((request: CatchupAiRequest) => CatchupAiCall);

/**
 * Bản giả của port `CatchupAi` (146): trả lần lượt theo kịch bản, ghi lại mọi request. Hết kịch bản → `failed`. Signal đã huỷ →
 * `aborted` (không tiêu bước). Không gọi AI thật.
 */
export class ScriptedCatchupAi implements CatchupAi {
  readonly requests: CatchupAiRequest[] = [];
  private readonly steps: ScriptedCatchupStep[];

  constructor(steps: readonly ScriptedCatchupStep[] = []) {
    this.steps = [...steps];
  }

  async call(request: CatchupAiRequest, options: { readonly signal?: AbortSignal }): Promise<CatchupAiCall> {
    if (options.signal?.aborted) return { ok: false, reason: "aborted" };
    this.requests.push(request);
    const step = this.steps.shift();
    if (step === undefined) return { ok: false, reason: "failed" };
    if (typeof step === "function") return step(request);
    if ("fail" in step) return { ok: false, reason: step.fail };
    return { ok: true, output: step.output, model: step.model ?? "fake-model" };
  }
}
