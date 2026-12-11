import type { GatewayModelsOutcome } from "../domain/ai-connection.ts";
import type { AiAuthHeader } from "../domain/ai-key.ts";

export type { GatewayModelsOutcome, GatewayUnreachable } from "../domain/ai-connection.ts";

/** Đích một lần gọi: base URL đã lưu (đã qua `parseAiBaseUrl`) và token (đã lưu hoặc đang gõ). Bản rõ, không log. */
export interface GatewayTarget {
  readonly baseUrl: string;
  readonly token: string;
  readonly authHeader: AiAuthHeader;
}

export interface GatewayListOptions {
  readonly timeoutMs: number;
  readonly signal?: AbortSignal;
}

/**
 * Port tới hệ ngoài LiteLLM `GET /v1/models` một trang (068, D-1). Adapter thật qua `@app/ai-core/anthropic-api`
 * (client có rào của 064), fake `FakeAiGateway`. Không ném cho ca dự kiến; kết quả không mang `message` lỗi, token hay URL.
 */
export interface AiGatewayModels {
  list(target: GatewayTarget, opts: GatewayListOptions): Promise<GatewayModelsOutcome>;
}
