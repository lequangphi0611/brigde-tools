import { listLiteLlmModels, type FetchLike, type ModelsListResult, type SdkLoader } from "@app/ai-core/anthropic-api";
import type { AiGatewayModels, GatewayListOptions, GatewayModelsOutcome, GatewayTarget } from "../application/ai-gateway-models.port.ts";

export interface AnthropicApiGatewayModelsOptions {
  /** Chỉ test tiêm; mặc định `globalThis.fetch`. */
  readonly fetch?: FetchLike;
  /** Chỉ test tiêm; mặc định nạp `@anthropic-ai/sdk`. */
  readonly loadSdk?: SdkLoader;
}

function outcomeOf(r: ModelsListResult): GatewayModelsOutcome {
  switch (r.outcome) {
    case "ok":
      return { kind: "ok", ids: r.ids };
    case "http":
      return r.errorCode === "bad_output" ? { kind: "bad_response" } : { kind: "http", status: r.status };
    case "network":
      return { kind: "unreachable", reason: r.kind, cause: r.cause };
    case "sdk_missing":
      return { kind: "unreachable", reason: "network", cause: null };
  }
}

/**
 * Adapter thật của `AiGatewayModels` (068, D-1): `listLiteLlmModels` của entry phụ `@app/ai-core/anthropic-api` (client có rào
 * của 064: khoá origin của base URL, lọc header, không redirect, không retry, không đọc credential/base URL từ env).
 * Không ném; không mang `message` lỗi. (072) `unreachable` mang `cause` = mã Node an toàn của `classifyNetworkError` (hoặc `null`).
 */
export class AnthropicApiGatewayModels implements AiGatewayModels {
  constructor(private readonly options: AnthropicApiGatewayModelsOptions = {}) {}

  async list(target: GatewayTarget, opts: GatewayListOptions): Promise<GatewayModelsOutcome> {
    try {
      const r = await listLiteLlmModels({
        baseUrl: target.baseUrl,
        token: target.token,
        authHeader: target.authHeader,
        timeoutMs: opts.timeoutMs,
        ...(this.options.fetch ? { fetch: this.options.fetch } : {}),
        ...(this.options.loadSdk ? { loadSdk: this.options.loadSdk } : {}),
        ...(opts.signal ? { signal: opts.signal } : {}),
      });
      return outcomeOf(r);
    } catch {
      return { kind: "unreachable", reason: "network", cause: null };
    }
  }
}
