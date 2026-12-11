import type { AiGatewayModels, GatewayListOptions, GatewayModelsOutcome, GatewayTarget, GatewayUnreachable } from "../application/ai-gateway-models.port.ts";
import type { AiAuthHeader } from "../domain/ai-key.ts";

/** Kịch bản của gateway giả (068, D-6); harness `POST /__test__/ai-secrets/gateway` đặt. */
export type FakeAiGatewayScript =
  | { readonly models: readonly string[]; readonly acceptToken?: string }
  | { readonly status: number }
  | { readonly unreachable: GatewayUnreachable }
  | { readonly badResponse: true };

export const DEFAULT_FAKE_AI_GATEWAY_SCRIPT: FakeAiGatewayScript = { models: [] };

/**
 * Gateway LiteLLM giả (068, D-6): trả theo kịch bản (id nguyên văn, không gộp trùng hay sắp xếp; `acceptToken` → token khác 401),
 * đếm MỌI lần gọi (kể cả lần bị 401), ghi kiểu header và base URL của lần cuối. Đặt kịch bản không xoá bộ đếm; `reset` xoá hết.
 */
export class FakeAiGateway implements AiGatewayModels {
  private script: FakeAiGatewayScript = DEFAULT_FAKE_AI_GATEWAY_SCRIPT;
  private calls = 0;
  private last: { readonly authHeader: AiAuthHeader; readonly baseUrl: string } | null = null;

  setScript(script: FakeAiGatewayScript): void {
    this.script = script;
  }

  reset(): void {
    this.script = DEFAULT_FAKE_AI_GATEWAY_SCRIPT;
    this.calls = 0;
    this.last = null;
  }

  /** Số lần gọi và kiểu header lần cuối (không token, không URL): cho `GET /__test__/ai-secrets/gateway`. */
  stats(): { readonly calls: number; readonly lastAuthHeader: AiAuthHeader | null } {
    return { calls: this.calls, lastAuthHeader: this.last?.authHeader ?? null };
  }

  /** Chỉ cho unit test: base URL của lần gọi cuối. */
  lastBaseUrl(): string | null {
    return this.last?.baseUrl ?? null;
  }

  async list(target: GatewayTarget, opts: GatewayListOptions): Promise<GatewayModelsOutcome> {
    this.calls++;
    this.last = { authHeader: target.authHeader, baseUrl: target.baseUrl };
    if (opts.signal?.aborted) return { kind: "unreachable", reason: "network", cause: null };
    const s = this.script;
    if ("models" in s) {
      if (s.acceptToken !== undefined && s.acceptToken !== target.token) return { kind: "http", status: 401 };
      return { kind: "ok", ids: [...s.models] };
    }
    if ("status" in s) return { kind: "http", status: s.status };
    if ("unreachable" in s) return { kind: "unreachable", reason: s.unreachable, cause: null }; // (072) fake không có mã Node
    return { kind: "bad_response" };
  }
}
