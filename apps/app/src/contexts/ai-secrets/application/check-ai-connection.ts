import { aiConnectionResultOf, gatewayModelSuggestions, isModelListed, type AiConnectionHttpFailure, type GatewayModelsOutcome, type GatewayUnreachable } from "../domain/ai-connection.ts";
import { APP_OWNER, DEFAULT_AI_AUTH_HEADER, parseAiToken, userAiKeyOwner, type AiAuthHeader, type AiKeyOwner } from "../domain/ai-key.ts";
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
  /** Token đang gõ (chưa lưu). Vắng → dùng key đã lưu của chủ key được kiểm. */
  readonly token?: string;
  /** Chỉ dùng với `token`; vắng → kiểu header của key đã lưu của chủ key được kiểm (kể cả khi cần nhập lại) → `bearer`. */
  readonly authHeader?: AiAuthHeader;
}

export interface CheckAiConnectionOptions {
  readonly signal?: AbortSignal;
  /**
   * (073, D-3) Key của ai được kiểm: `app` (mặc định: nút 068, kiểm môi trường 072) hoặc `user:<id>` (chỉ qua
   * `CheckUserAiConnection`, chủ key dựng từ userId của phiên). Base URL luôn là base URL đã lưu của app.
   */
  readonly keyOwner?: AiKeyOwner;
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

  async check(input: CheckAiConnectionInput, by: AiCheckRequester, opts: CheckAiConnectionOptions = {}): Promise<CheckAiConnectionResult> {
    const parsedToken = input.token === undefined ? undefined : parseAiToken(input.token);
    if (parsedToken !== undefined && !parsedToken.ok) return { ok: false, error: "invalid_token" };
    const source: AiConnectionSource = parsedToken === undefined ? "saved" : "form";
    const keyOwner = opts.keyOwner ?? APP_OWNER;
    const line = { by, source, key: keyOwner === APP_OWNER ? "app" : "user" } as const;
    const start = this.monotonic();

    const prepared = this.prepare(keyOwner, source, parsedToken?.token, input.authHeader);
    if (!prepared.ok) return this.finish(line, start, { result: prepared.reason }, 0);

    const outcome = await this.call(prepared.target, opts.signal);
    const classified = aiConnectionResultOf(outcome);
    if (classified.result !== "ok") return this.finish(line, start, classified, 0, outcome.kind === "unreachable" ? outcome.cause : undefined);
    const suggestions = gatewayModelSuggestions(classified.ids);
    const check: AiConnectionCheck = {
      result: "ok",
      source,
      models: suggestions.models,
      truncated: suggestions.truncated,
      ...(prepared.model !== undefined ? { modelListed: isModelListed(prepared.model, classified.ids) } : {}),
    };
    return this.finish(line, start, check, suggestions.total);
  }

  /** Tiền kiểm: base URL trước, rồi nguồn key (của `keyOwner`; người dùng chưa có key → `key_not_set`, không đọc key của app). */
  private prepare(
    keyOwner: AiKeyOwner,
    source: AiConnectionSource,
    formToken: string | undefined,
    formAuthHeader: AiAuthHeader | undefined,
  ): { readonly ok: true; readonly target: GatewayTarget; readonly model?: string } | { readonly ok: false; readonly reason: CredentialUnavailable } {
    const base = readBaseUrl(this.deps);
    if (base.state === "not_set") return { ok: false, reason: "base_url_not_set" };
    if (base.state === "needs_reentry") return { ok: false, reason: "base_url_needs_reentry" };
    if (source === "form" && formToken !== undefined) {
      const authHeader = formAuthHeader ?? this.deps.repository.keyOf(keyOwner)?.authHeader ?? DEFAULT_AI_AUTH_HEADER;
      return { ok: true, target: { baseUrl: base.url, token: formToken, authHeader } };
    }
    const resolved = this.deps.credentials.resolve(keyOwner);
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
    line: { readonly by: AiCheckRequester; readonly source: AiConnectionSource; readonly key: "app" | "user" },
    start: number,
    check: AiConnectionCheck,
    models: number,
    cause?: string | null,
  ): CheckAiConnectionResult {
    this.deps.log(
      aiSecretsLine.check({
        by: line.by,
        source: line.source,
        result: check.result,
        ...("status" in check ? { status: check.status } : {}),
        ...("reason" in check ? { reason: check.reason } : {}),
        models,
        listed: check.result === "ok" && check.modelListed !== undefined ? (check.modelListed ? "yes" : "no") : "-",
        ms: Math.max(0, Math.round(this.monotonic() - start)),
        ...(check.result === "unreachable" ? { cause: cause ?? null } : {}),
        key: line.key,
      }),
    );
    return check.result === "unreachable" ? { ok: true, check, cause: cause ?? null } : { ok: true, check };
  }
}

/**
 * (073, D-3) Kiểm thử key AI cá nhân của người gọi: luôn chủ `user:<userId>` (userId từ phiên), `by=<userId>`, dòng `CHECK … key=user`.
 * Không có tham số chọn chủ key: chưa có key + `saved` → `key_not_set`, không gọi gateway, không bao giờ dùng key của app.
 */
export class CheckUserAiConnection {
  constructor(private readonly connection: Pick<CheckAiConnection, "check">) {}

  check(userId: number, input: CheckAiConnectionInput, opts: { readonly signal?: AbortSignal } = {}): Promise<CheckAiConnectionResult> {
    return this.connection.check(input, userId, { ...(opts.signal ? { signal: opts.signal } : {}), keyOwner: userAiKeyOwner(userId) });
  }
}
