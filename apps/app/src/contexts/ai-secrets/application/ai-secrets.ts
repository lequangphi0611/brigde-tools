import type { Clock } from "../../../shared/ports/clock.port.ts";
import { parseAiBaseUrl, maskAiBaseUrl, type AiBaseUrlRejection } from "../domain/ai-base-url.ts";
import { APP_OWNER, DEFAULT_AI_AUTH_HEADER, maskAiToken, parseAiKeyModel, parseAiToken, userAiKeyOwner, type AiAuthHeader, type AiKeyOwner, type StoredAiKey } from "../domain/ai-key.ts";
import { aiKeyInUseOf, credentialDecision, userAiKeyDecision, type AiKeySource, type CredentialUnavailable, type SecretState, type SharedKeyFeatureId } from "../domain/secret-state.ts";
import type { AiCredentialSource, ResolveCredentialResult } from "./ai-credential-source.port.ts";
import type { AiProviderSetting } from "./ai-provider-setting.ts";
import type { AiSecretRepository } from "./ai-secret-repository.port.ts";
import type { ResolveUserCredentialResult, UserAiCredentialSource } from "./user-ai-credential-source.port.ts";
import type { SharedKeyScopeSetting } from "./shared-key-scope.ts";
import { aiSecretsLine } from "./ai-secrets-line.ts";
import { MasterKeyStoreError } from "../../../shared/ports/master-key-store.port.ts";
import type { OpenFailure, SealContext, SealOutcome, SecretCipher, SecretKind } from "../../../shared/ports/secret-cipher.port.ts";

export interface AiSecretsDeps {
  readonly repository: AiSecretRepository;
  readonly cipher: SecretCipher;
  readonly clock: Clock;
  /** Chỉ nhận dòng dựng từ `aiSecretsLine`. */
  readonly log: (line: string) => void;
}

/**
 * Loại bí mật của Kho bí mật AI trong kernel (087, ADR-0043): không gian tên `ai`, AAD `bt-ai:v1:<field>:<owner>`
 * giữ đúng byte 067 (khoá bằng fixture `infrastructure/testing/sealed-067.fixture.ts`).
 */
const AI_TOKEN: SecretKind = { namespace: "ai", field: "token" };
const AI_BASE_URL: SecretKind = { namespace: "ai", field: "base_url" };

export const BASE_URL_CONTEXT: SealContext = { kind: AI_BASE_URL, subject: APP_OWNER };
/** Ngữ cảnh niêm phong token của một chủ (073 dùng lại). */
export const tokenContext = (owner: AiKeyOwner): SealContext => ({ kind: AI_TOKEN, subject: owner });

export type BaseUrlRead =
  | { readonly state: "not_set" }
  | { readonly state: "set"; readonly url: string; readonly updatedAt: string }
  | { readonly state: "needs_reentry"; readonly reason: OpenFailure; readonly updatedAt: string };

type KeyRead =
  | { readonly state: "not_set" }
  | { readonly state: "set"; readonly record: StoredAiKey; readonly token: string }
  | { readonly state: "needs_reentry"; readonly record: StoredAiKey; readonly reason: OpenFailure };

/** Đọc + mở base URL đã lưu (dùng chung với `CheckAiConnection`, 068). */
export function readBaseUrl({ repository, cipher }: AiSecretsDeps): BaseUrlRead {
  const stored = repository.baseUrl();
  if (stored === null) return { state: "not_set" };
  const opened = cipher.open(stored.sealedUrl, BASE_URL_CONTEXT);
  return opened.ok ? { state: "set", url: opened.plain, updatedAt: stored.updatedAt } : { state: "needs_reentry", reason: opened.reason, updatedAt: stored.updatedAt };
}

function readKey({ repository, cipher }: AiSecretsDeps, owner: AiKeyOwner): KeyRead {
  const record = repository.keyOf(owner);
  if (record === null) return { state: "not_set" };
  const opened = cipher.open(record.sealedToken, tokenContext(owner));
  return opened.ok ? { state: "set", record, token: opened.plain } : { state: "needs_reentry", record, reason: opened.reason };
}

/** Trạng thái hai bí mật của app (071: chọn được `anthropic-api` không). Không log. */
export function readCredentialStates(deps: AiSecretsDeps): { readonly baseUrl: SecretState; readonly key: SecretState } {
  return { baseUrl: readBaseUrl(deps).state, key: readKey(deps, APP_OWNER).state };
}

/** Niêm phong; ghi log tạo/dời khoá chủ; lỗi ghi khoá chủ → `null` (đã ghi dòng FAIL). */
function seal(deps: AiSecretsDeps, plain: string, context: SealContext): SealOutcome | null {
  try {
    const outcome = deps.cipher.seal(plain, context);
    if (outcome.masterKey.setAside) deps.log(aiSecretsLine.masterKeySetAside());
    if (outcome.masterKey.created) deps.log(aiSecretsLine.masterKeyCreated(outcome.masterKey.keyId));
    return outcome;
  } catch (e) {
    deps.log(aiSecretsLine.fail(e instanceof MasterKeyStoreError ? e.code : "unknown"));
    return null;
  }
}

/** Dạng che của một key đã lưu (067 `appKey`, 073 `AccountAiKeyView.key`): không token, chỉ đuôi che. */
export type AiKeyView =
  | { readonly state: "not_set" }
  | { readonly state: "set" | "needs_reentry"; readonly masked: string; readonly model: string; readonly authHeader: AiAuthHeader; readonly updatedAt: string };

function keyViewOf(key: KeyRead): AiKeyView {
  return key.state === "not_set"
    ? { state: "not_set" }
    : { state: key.state, masked: key.record.tokenHint, model: key.record.model, authHeader: key.record.authHeader, updatedAt: key.record.updatedAt };
}

export type AiSettings = {
  readonly baseUrl:
    | { readonly state: "not_set" }
    | { readonly state: "set"; readonly masked: string; readonly fingerprint: string; readonly updatedAt: string }
    | { readonly state: "needs_reentry"; readonly updatedAt: string };
  readonly appKey: AiKeyView;
};

/** Cài đặt AI ở dạng che (không bản rõ). */
export class GetAiSettings {
  constructor(
    private readonly deps: AiSecretsDeps,
    /** Dấu vân base URL (hạ tầng: sha256), tiêm vào để application không import node:crypto. */
    private readonly fingerprintOf: (normalizedUrl: string) => string,
  ) {}

  read(): AiSettings {
    const base = readBaseUrl(this.deps);
    const key = readKey(this.deps, APP_OWNER);
    return {
      baseUrl:
        base.state === "not_set"
          ? { state: "not_set" }
          : base.state === "set"
            ? { state: "set", masked: maskAiBaseUrl(base.url), fingerprint: this.fingerprintOf(base.url), updatedAt: base.updatedAt }
            : { state: "needs_reentry", updatedAt: base.updatedAt },
      appKey: keyViewOf(key),
    };
  }
}

export type SaveAiBaseUrlResult = { readonly ok: true } | { readonly ok: false; readonly error: "invalid_base_url"; readonly reason: AiBaseUrlRejection } | { readonly ok: false; readonly error: "secret_store_unavailable" };

export class SaveAiBaseUrl {
  constructor(private readonly deps: AiSecretsDeps) {}

  save(raw: string, by: number): SaveAiBaseUrlResult {
    const parsed = parseAiBaseUrl(raw);
    if (!parsed.ok) return { ok: false, error: "invalid_base_url", reason: parsed.reason };
    const sealed = seal(this.deps, parsed.url, BASE_URL_CONTEXT);
    if (sealed === null) return { ok: false, error: "secret_store_unavailable" };
    this.deps.repository.saveBaseUrl(sealed.sealed, this.deps.clock.now().toISOString(), by);
    this.deps.log(aiSecretsLine.baseUrlSaved(by));
    return { ok: true };
  }
}

export interface SaveAiKeyInput {
  readonly token?: string;
  readonly model: string;
  readonly authHeader?: AiAuthHeader;
}
export type SaveAppAiKeyInput = SaveAiKeyInput;

export type SaveAiKeyResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: "invalid_token" | "invalid_model" | "token_required" | "secret_store_unavailable" };
export type SaveAppAiKeyResult = SaveAiKeyResult;

/**
 * Lõi lưu key theo chủ key (067 D-3; 073 D-2), dùng chung cho key của app và key cá nhân. Thứ tự kiểm: `invalid_token` →
 * `invalid_model` → `token_required` (vắng token khi chưa có key hoặc cần nhập lại) → `secret_store_unavailable`.
 * Kiểu header: body ?? giá trị đang lưu của CHÍNH chủ key đó ?? `bearer`. Niêm phong với AAD gắn chủ key.
 */
function saveKeyFor(deps: AiSecretsDeps, owner: AiKeyOwner, input: SaveAiKeyInput, by: number): SaveAiKeyResult {
  const { repository, clock, log } = deps;
  const token = input.token === undefined ? undefined : parseAiToken(input.token);
  if (token !== undefined && !token.ok) return { ok: false, error: "invalid_token" };
  const model = parseAiKeyModel(input.model);
  if (!model.ok) return { ok: false, error: "invalid_model" };

  const current = readKey(deps, owner);
  const now = clock.now().toISOString();
  const existing = current.state === "not_set" ? null : current.record;
  const authHeader = input.authHeader ?? existing?.authHeader ?? DEFAULT_AI_AUTH_HEADER;

  if (token === undefined) {
    if (current.state !== "set") return { ok: false, error: "token_required" };
    repository.saveKey({ ...current.record, model: model.model, authHeader, updatedAt: now, updatedBy: by });
    log(aiSecretsLine.keySaved(by, "kept", owner));
    return { ok: true };
  }
  const sealed = seal(deps, token.token, tokenContext(owner));
  if (sealed === null) return { ok: false, error: "secret_store_unavailable" };
  repository.saveKey({
    owner,
    sealedToken: sealed.sealed,
    tokenHint: maskAiToken(token.token),
    model: model.model,
    authHeader,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    updatedBy: by,
  });
  log(aiSecretsLine.keySaved(by, "replaced", owner));
  return { ok: true };
}

export class SaveAppAiKey {
  constructor(private readonly deps: AiSecretsDeps) {}

  save(input: SaveAppAiKeyInput, by: number): SaveAppAiKeyResult {
    return saveKeyFor(this.deps, APP_OWNER, input, by);
  }
}

export type DeleteAppAiKeyResult = { readonly ok: true; readonly deleted: boolean } | { readonly ok: false; readonly error: "provider_in_use" };

export class DeleteAppAiKey {
  constructor(
    private readonly deps: AiSecretsDeps,
    /** (071, D-5) Provider AI của app: đang `anthropic-api` thì không xoá. */
    private readonly provider: AiProviderSetting,
  ) {}

  /** Idempotent; chỉ ghi log khi có hàng bị xoá. (071) Provider = `anthropic-api` → `provider_in_use`, key giữ nguyên; kiểm và xoá đồng bộ. */
  delete(by: number): DeleteAppAiKeyResult {
    if (this.provider.read() === "anthropic-api") {
      this.deps.log(aiSecretsLine.keyDeleteRejected(by));
      return { ok: false, error: "provider_in_use" };
    }
    const deleted = this.deps.repository.deleteKey(APP_OWNER);
    if (deleted) this.deps.log(aiSecretsLine.keyDeleted(by, APP_OWNER));
    return { ok: true, deleted };
  }
}

/** Cài `AiCredentialSource`: đọc DB + mở mỗi lần gọi, không cache, không log. */
export class ResolveAiCredential implements AiCredentialSource {
  constructor(private readonly deps: AiSecretsDeps) {}

  resolve(owner: AiKeyOwner): ResolveCredentialResult {
    const base = readBaseUrl(this.deps);
    const key = readKey(this.deps, owner);
    const reason = credentialDecision(base.state, key.state);
    if (reason !== null) return { ok: false, reason };
    if (base.state !== "set" || key.state !== "set") return { ok: false, reason: "key_not_set" }; // không xảy ra: credentialDecision đã loại
    return { ok: true, credential: { token: key.token, baseUrl: base.url, model: key.record.model, authHeader: key.record.authHeader } };
  }
}

/**
 * (073, D-5; 114, ADR-0052; 115, D-3) Cài `UserAiCredentialSource`: đọc key `user:<userId>`, key của app (chỉ khi key cá nhân `not_set`
 * VÀ tính năng trong phạm vi key chung) và base URL, rồi áp luật key chung có phạm vi (`userAiKeyDecision`). Chỉ có `resolveForUser`,
 * nên người giữ port không chọn được chủ key.
 */
export class ResolveUserAiCredential implements UserAiCredentialSource {
  constructor(
    private readonly deps: AiSecretsDeps,
    private readonly scope: SharedKeyScopeSetting,
  ) {}

  resolveForUser(userId: number, feature: SharedKeyFeatureId): ResolveUserCredentialResult {
    const shared = this.scope.isShared(feature); // mã ngoài danh mục → ném trước khi đọc gì
    const user = readKey(this.deps, userAiKeyOwner(userId));
    // Key của app chỉ được mở khi luật có thể chọn nó (key cá nhân `not_set`, tính năng trong phạm vi key chung).
    const app: KeyRead = user.state === "not_set" && shared ? readKey(this.deps, APP_OWNER) : { state: "not_set" };
    const base = readBaseUrl(this.deps);
    const decision = userAiKeyDecision(base.state, user.state, app.state, shared);
    if (decision.source === "none") return { ok: false, reason: decision.reason };
    const key = decision.source === "user" ? user : app;
    if (base.state !== "set" || key.state !== "set") return { ok: false, reason: "key_not_set" }; // không xảy ra: userAiKeyDecision đã loại
    return { ok: true, credential: { token: key.token, baseUrl: base.url, model: key.record.model, authHeader: key.record.authHeader }, keySource: decision.source };
  }
}

/**
 * (114, D-2; 115, D-3) Key đang dùng của chính người gọi (trang Key AI, body `GET /api/account/ai-key/in-use`): nguồn key hoặc lý do,
 * theo KEY (luật key chung 114, `aiKeyInUseOf`, không xét phạm vi). (115) `excludedFeatures` (thứ tự danh mục) chỉ khi nguồn là key
 * của app và có tính năng bị tắt. Không bản rõ, không dạng che, không model của key app. Không log.
 */
export type AiKeyInUseView =
  | { readonly source: "user" }
  | { readonly source: "app"; readonly excludedFeatures?: readonly SharedKeyFeatureId[] }
  | { readonly source: "none"; readonly reason: CredentialUnavailable };

export class GetAiKeyInUse {
  constructor(
    private readonly deps: AiSecretsDeps,
    private readonly scope: SharedKeyScopeSetting,
  ) {}

  read(userId: number): AiKeyInUseView {
    const user = readKey(this.deps, userAiKeyOwner(userId));
    const app: SecretState = user.state === "not_set" ? readKey(this.deps, APP_OWNER).state : "not_set";
    const inUse = aiKeyInUseOf(readBaseUrl(this.deps).state, user.state, app);
    if (inUse.source !== "app") return inUse.source === "none" ? inUse : { source: inUse.source satisfies AiKeySource };
    const excludedFeatures = this.scope.excluded();
    return excludedFeatures.length === 0 ? { source: "app" } : { source: "app", excludedFeatures };
  }
}

/**
 * Body của `GET|PUT|DELETE /api/account/ai-key` (073, D-4): key cá nhân ở dạng che + chỉ TRẠNG THÁI base URL của app
 * (không dạng che, không dấu vân, không host: host nội bộ).
 */
export type AccountAiKeyView = {
  readonly key: AiKeyView;
  readonly appBaseUrl: SecretState;
};

/**
 * Key AI cá nhân của người dùng (073, D-2). Mọi use case dưới đây chỉ nhận `userId` của người gọi (HTTP lấy từ phiên) và tự dựng
 * chủ `user:<userId>`: không có tham số chủ key từ bên ngoài, không bao giờ đọc/ghi key của app.
 */
export class GetUserAiKey {
  constructor(private readonly deps: AiSecretsDeps) {}

  read(userId: number): AccountAiKeyView {
    return { key: keyViewOf(readKey(this.deps, userAiKeyOwner(userId))), appBaseUrl: readBaseUrl(this.deps).state };
  }
}

export class SaveUserAiKey {
  constructor(private readonly deps: AiSecretsDeps) {}

  /** Cùng quy tắc với key của app (`saveKeyFor`); `by` = chính `userId`. Lưu được cả khi admin chưa đặt base URL. */
  save(userId: number, input: SaveAiKeyInput): SaveAiKeyResult {
    return saveKeyFor(this.deps, userAiKeyOwner(userId), input, userId);
  }
}

export class DeleteUserAiKey {
  constructor(private readonly deps: AiSecretsDeps) {}

  /** Idempotent; chỉ ghi log khi có hàng bị xoá. Không kiểm `provider_in_use` (chỉ key của app, 071). */
  delete(userId: number): { readonly deleted: boolean } {
    const owner = userAiKeyOwner(userId);
    const deleted = this.deps.repository.deleteKey(owner);
    if (deleted) this.deps.log(aiSecretsLine.keyDeleted(userId, owner));
    return { deleted };
  }
}

/** Lúc khởi động (nhánh thật): đọc trạng thái, ghi `STATE` và `NEEDS_REENTRY`. */
export class ReadAiSecretsState {
  constructor(private readonly deps: AiSecretsDeps) {}

  run(): { readonly baseUrl: SecretState; readonly appKey: SecretState } {
    const base = readBaseUrl(this.deps);
    const key = readKey(this.deps, APP_OWNER);
    this.deps.log(aiSecretsLine.state(base.state, key.state));
    if (base.state === "needs_reentry") this.deps.log(aiSecretsLine.needsReentry("base_url", base.reason));
    if (key.state === "needs_reentry") this.deps.log(aiSecretsLine.needsReentry("token", key.reason));
    return { baseUrl: base.state, appKey: key.state };
  }
}
