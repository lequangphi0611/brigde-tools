import { aiConnectionResultOf, gatewayModelSuggestions, isModelListed, type AiConnectionHttpFailure, type GatewayModelsOutcome, type GatewayUnreachable } from "../domain/ai-connection.ts";
import { APP_OWNER, DEFAULT_AI_AUTH_HEADER, parseAiToken, type AiAuthHeader } from "../domain/ai-key.ts";
import type { CredentialUnavailable } from "../domain/secret-state.ts";
import type { AiCredentialSource } from "./ai-credential-source.port.ts";
import type { AiGatewayModels, GatewayTarget } from "./ai-gateway-models.port.ts";
import { aiSecretsLine } from "./ai-secrets-line.ts";
import { readBaseUrl, type AiSecretsDeps } from "./ai-secrets.ts";

/** Thời gian chờ cố định của một lần kiểm thử (068, D-5). */
export const AI_CHECK_TIMEOUT_MS = 15_000;

export type AiConnectionSource = "saved" | "form";

/** Kết quả kiểm thử kết nối AI (068, D-2); cũng là body 200 của `POST /api/admin/ai-settings/check`. Không chứa token, URL, dấu vân. */
export type AiConnectionCheck =
  | { readonly result: "ok"; readonly source: AiConnectionSource; readonly models: string[]; readonly truncated: boolean; readonly modelListed?: boolean }
  | { readonly result: CredentialUnavailable }
  | { readonly result: AiConnectionHttpFailure; readonly status: number }
  | { readonly result: "bad_response" }
  | { readonly result: "unreachable"; readonly reason: GatewayUnreachable };

export interface CheckAiConnectionInput {
  /** Token đang gõ (chưa lưu). Vắng → dùng key của app đã lưu. */
  readonly token?: string;
  /** Chỉ dùng với `token`; vắng → kiểu header của key đã lưu (kể cả khi cần nhập lại) → `bearer`. */
  readonly authHeader?: AiAuthHeader;
}

/**
 * `cause` (072, D-7) chỉ có khi `check.result = unreachable`: mã Node an toàn (`classifyNetworkError`), `other` hoặc `null`.
 * Chỉ cho người gọi nội bộ (lệnh chẩn đoán); HTTP 068 chỉ trả `check`.
 */
export type CheckAiConnectionResult =
  | { readonly ok: true; readonly check: AiConnectionCheck; readonly cause?: string | null }
  | { readonly ok: false; readonly error: "invalid_token" };

/** Ai gọi kiểm thử: userId của admin (nút "Kiểm thử" 068) hoặc `system` (kiểm môi trường của app, 072). */
export type AiCheckRequester = number | "system";

export interface CheckAiConnectionDeps extends AiSecretsDeps {
  readonly credentials: AiCredentialSource;
  readonly gateway: AiGatewayModels;
  /** Đồng hồ đơn điệu (ms) để đo `ms` của dòng log; mặc định `performance.now`. */
  readonly monotonicMs?: () => number;
}

/**
 * Kiểm thử kết nối AI (068, D-2/D-5): gọi danh sách model của gateway bằng base URL ĐÃ LƯU và key đã lưu (`saved`) hoặc token
 * đang gõ (`form`). Không lưu gì, không đổi trạng thái bí mật. Tiền kiểm không đạt → không gọi gateway. Mỗi lần (trừ `invalid_token`)
 * ghi đúng một dòng `[ai-secrets] CHECK`.
 */
export class CheckAiConnection {
  private readonly monotonic: () => number;

  constructor(private readonly deps: CheckAiConnectionDeps) {
    this.monotonic = deps.monotonicMs ?? (() => performance.now());
  }

  async check(input: CheckAiConnectionInput, by: AiCheckRequester, opts: { readonly signal?: AbortSignal } = {}): Promise<CheckAiConnectionResult> {
    const parsedToken = input.token === undefined ? undefined : parseAiToken(input.token);
    if (parsedToken !== undefined && !parsedToken.ok) return { ok: false, error: "invalid_token" };
    const source: AiConnectionSource = parsedToken === undefined ? "saved" : "form";
    const start = this.monotonic();

    const prepared = this.prepare(source, parsedToken?.token, input.authHeader);
    if (!prepared.ok) return this.finish(by, source, start, { result: prepared.reason }, 0);

    const outcome = await this.call(prepared.target, opts.signal);
    const classified = aiConnectionResultOf(outcome);
    if (classified.result !== "ok") return this.finish(by, source, start, classified, 0, outcome.kind === "unreachable" ? outcome.cause : undefined);
    const suggestions = gatewayModelSuggestions(classified.ids);
    const check: AiConnectionCheck = {
      result: "ok",
      source,
      models: suggestions.models,
      truncated: suggestions.truncated,
      ...(prepared.model !== undefined ? { modelListed: isModelListed(prepared.model, classified.ids) } : {}),
    };
    return this.finish(by, source, start, check, suggestions.total);
  }

  /** Tiền kiểm: base URL trước, rồi nguồn key. */
  private prepare(
    source: AiConnectionSource,
    formToken: string | undefined,
    formAuthHeader: AiAuthHeader | undefined,
  ): { readonly ok: true; readonly target: GatewayTarget; readonly model?: string } | { readonly ok: false; readonly reason: CredentialUnavailable } {
    const base = readBaseUrl(this.deps);
    if (base.state === "not_set") return { ok: false, reason: "base_url_not_set" };
    if (base.state === "needs_reentry") return { ok: false, reason: "base_url_needs_reentry" };
    if (source === "form" && formToken !== undefined) {
      const authHeader = formAuthHeader ?? this.deps.repository.keyOf(APP_OWNER)?.authHeader ?? DEFAULT_AI_AUTH_HEADER;
      return { ok: true, target: { baseUrl: base.url, token: formToken, authHeader } };
    }
    const resolved = this.deps.credentials.resolve(APP_OWNER);
    if (!resolved.ok) return { ok: false, reason: resolved.reason };
    const { token, baseUrl, authHeader, model } = resolved.credential;
    return { ok: true, target: { baseUrl, token, authHeader }, model };
  }

  private async call(target: GatewayTarget, signal: AbortSignal | undefined): Promise<GatewayModelsOutcome> {
    try {
      return await this.deps.gateway.list(target, { timeoutMs: AI_CHECK_TIMEOUT_MS, ...(signal ? { signal } : {}) });
    } catch {
      return { kind: "unreachable", reason: "network", cause: null }; // port không ném cho ca dự kiến; không để lỗi (có thể chứa URL) đi tiếp
    }
  }

  private finish(
    by: AiCheckRequester,
    source: AiConnectionSource,
    start: number,
    check: AiConnectionCheck,
    models: number,
    cause?: string | null,
  ): CheckAiConnectionResult {
    this.deps.log(
      aiSecretsLine.check({
        by,
        source,
        result: check.result,
        ...("status" in check ? { status: check.status } : {}),
        ...("reason" in check ? { reason: check.reason } : {}),
        models,
        listed: check.result === "ok" && check.modelListed !== undefined ? (check.modelListed ? "yes" : "no") : "-",
        ms: Math.max(0, Math.round(this.monotonic() - start)),
        ...(check.result === "unreachable" ? { cause: cause ?? null } : {}),
      }),
    );
    return check.result === "unreachable" ? { ok: true, check, cause: cause ?? null } : { ok: true, check };
  }
}
