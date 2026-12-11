import { apiUnavailableReason, type AiProviderId } from "../domain/ai-provider.ts";
import type { CredentialUnavailable } from "../domain/secret-state.ts";
import type { AiProviderSetting } from "./ai-provider-setting.ts";
import { aiSecretsLine } from "./ai-secrets-line.ts";
import { readCredentialStates, type AiSecretsDeps } from "./ai-secrets.ts";

/** Provider đang chọn + chọn được `anthropic-api` không (071, D-1); cũng là body 200 của `GET|PUT /api/admin/ai-settings/provider`. */
export interface AiProviderView {
  readonly provider: AiProviderId;
  readonly api: { readonly available: true } | { readonly available: false; readonly reason: CredentialUnavailable };
}

function apiAvailability(deps: AiSecretsDeps): AiProviderView["api"] {
  const states = readCredentialStates(deps);
  const reason = apiUnavailableReason(states.baseUrl, states.key);
  return reason === null ? { available: true } : { available: false, reason };
}

/** Đọc provider AI của app và tình trạng credential (đọc lại mỗi lần, không log). */
export class GetAiProvider {
  constructor(
    private readonly deps: AiSecretsDeps,
    private readonly setting: AiProviderSetting,
  ) {}

  read(): AiProviderView {
    return { provider: this.setting.read(), api: apiAvailability(this.deps) };
  }
}

export type SelectAiProviderResult =
  | { readonly ok: true; readonly view: AiProviderView }
  | { readonly ok: false; readonly error: "provider_unavailable"; readonly reason: CredentialUnavailable };

/**
 * Chọn provider AI của app (071, D-1). `anthropic-api` chỉ khi credential của app giải được (base URL và key đều `set`, tương
 * đương `resolve("app")` ok); `claude-cli` luôn được. Kiểm và ghi đồng bộ, không `await` giữa hai bước (không đan xen với xoá key).
 * Chọn lại giá trị đang có vẫn ghi và log.
 */
export class SelectAiProvider {
  constructor(
    private readonly deps: AiSecretsDeps,
    private readonly setting: AiProviderSetting,
  ) {}

  select(provider: AiProviderId, by: number): SelectAiProviderResult {
    const api = apiAvailability(this.deps);
    if (provider === "anthropic-api" && !api.available) {
      this.deps.log(aiSecretsLine.providerRejected(by, api.reason));
      return { ok: false, error: "provider_unavailable", reason: api.reason };
    }
    this.setting.write(provider);
    this.deps.log(aiSecretsLine.providerSet(by, provider));
    return { ok: true, view: { provider, api } };
  }
}
