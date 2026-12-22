import * as shared from "../ai-connection/ai-connection-logic.ts";
import type { AiConnectionCheck, AiKeyView, AppCallFailure, CheckOutcome, CredentialUnavailable, SecretState } from "../ai-connection/ai-connection-types.ts";
import { sharedKeyFeatureLabel } from "../ai-connection/shared-key-features.ts";
import { aiKeyCopy } from "./account-ai-key-copy.ts";

/** Quyết định thuần của trang "Key AI của bạn" (073): logic chung 068 gắn bộ copy 073, trạng thái nút theo `appBaseUrl` và key. */

export type AppBaseUrlState = "not_set" | "set" | "needs_reentry";

/** `GET /api/account/ai-key` (073 D-4): key của chính người dùng + trạng thái base URL của app (không URL, không dạng che). */
export interface AccountAiKeyView {
  readonly key: AiKeyView;
  readonly appBaseUrl: AppBaseUrlState;
}

/**
 * `GET /api/account/ai-key/in-use` (114 D-3): key các tool AI của app đang dùng cho chính người dùng. Không dạng che, model hay base URL
 * của key app. 115 D-3: `excludedFeatures` (mã tính năng, thứ tự danh mục) chỉ có khi `source = "app"` và admin tắt key chung cho ít
 * nhất một tính năng.
 */
export type AiKeyInUse =
  | { readonly source: "user" }
  | { readonly source: "app"; readonly excludedFeatures?: readonly string[] }
  | { readonly source: "none"; readonly reason: CredentialUnavailable };

/** Phần tử "key đang dùng" (`account-ai-key-in-use`): thuộc tính, kiểu Notice và copy theo nguồn / lý do. */
export interface InUseView {
  readonly source: AiKeyInUse["source"];
  /** Chỉ khi `none` (thành `data-reason`). */
  readonly reason: CredentialUnavailable | null;
  readonly variant: "default" | "warning";
  readonly title: string;
  readonly body: string;
  /** 115 UI-3: đoạn thứ hai `account-ai-key-in-use-excluded` (tính năng không dùng key chung); `null` = phần tử đúng như 114. */
  readonly excluded: string | null;
}

export function inUseView(inUse: AiKeyInUse): InUseView {
  const c = aiKeyCopy.inUse;
  if (inUse.source === "none") return { source: "none", reason: inUse.reason, variant: "warning", title: c.noneTitle, body: c.none[inUse.reason], excluded: null };
  if (inUse.source === "user") return { source: "user", reason: null, variant: "default", ...c.user, excluded: null };
  return { source: "app", reason: null, variant: "default", ...c.app, excluded: excludedText(inUse.excludedFeatures ?? []) };
}

/** Câu tính năng không dùng key chung (115 UI-3): nhãn theo mã (mã lạ = chính mã), một hay nhiều tính năng; rỗng → `null`. */
export function excludedText(features: readonly string[]): string | null {
  if (features.length === 0) return null;
  const labels = features.map((f) => sharedKeyFeatureLabel(f).text);
  return features.length === 1 ? aiKeyCopy.inUse.excludedOne(labels.join(", ")) : aiKeyCopy.inUse.excludedMany(labels.join(", "));
}

/** Trạng thái hiện của phần tử: có dữ liệu thì luôn hiện (lỗi làm mới nền giữ bản cũ); chưa có thì lỗi tải hoặc đang tải. */
export type InUseDisplay = { readonly kind: "loading" } | { readonly kind: "error" } | { readonly kind: "ready"; readonly view: InUseView };

export function inUseDisplay(data: AiKeyInUse | undefined, isError: boolean): InUseDisplay {
  if (data !== undefined) return { kind: "ready", view: inUseView(data) };
  return isError ? { kind: "error" } : { kind: "loading" };
}

/** Notice base URL (`account-ai-key-base-url-note`): chỉ khi admin chưa đặt / cần nhập lại; `null` = không hiện. */
export const baseUrlNote = (view: AccountAiKeyView): Exclude<AppBaseUrlState, "set"> | null => (view.appBaseUrl === "set" ? null : view.appBaseUrl);

/**
 * Nút "Kiểm thử" (luôn kiểm key đã lưu): base URL của app chưa dùng được → vô hiệu, lý do là Notice base URL (không có kết quả chặn);
 * key chưa có / cần nhập lại → vô hiệu kèm kết quả chặn dưới nút; còn lại bấm được.
 */
export type CheckRunState = { readonly kind: "base_url" } | { readonly kind: "key"; readonly reason: Extract<CredentialUnavailable, "key_not_set" | "key_needs_reentry"> } | { readonly kind: "ready" };

export function checkRunState(view: AccountAiKeyView): CheckRunState {
  if (view.appBaseUrl !== "set") return { kind: "base_url" };
  if (view.key.state === "not_set") return { kind: "key", reason: "key_not_set" };
  if (view.key.state === "needs_reentry") return { kind: "key", reason: "key_needs_reentry" };
  return { kind: "ready" };
}

/** "Lấy danh sách model" chỉ vô hiệu vì base URL của app (chưa có key vẫn bấm được: dùng token đang gõ). */
export const fetchModelsBlocked = (view: AccountAiKeyView): boolean => view.appBaseUrl !== "set";

/** Chữ ký cho phần Kiểm thử: key hoặc base URL của app đổi thì kết quả cũ bỏ. */
export const checkSignature = (view: AccountAiKeyView): string => `${view.appBaseUrl}|${shared.keySignature(view.key)}`;

export const keyErrorMessage = (code: string, keyState: SecretState): string => shared.keyErrorMessage(code, keyState, aiKeyCopy.errors);
export const blockedCheckView = (reason: CredentialUnavailable): shared.CheckResultView => shared.blockedCheckView(reason, aiKeyCopy.check);
export const checkResultView = (check: AiConnectionCheck | AppCallFailure, keyModel: string | null, at: Date): shared.CheckResultView =>
  shared.checkResultView(check, keyModel, at, aiKeyCopy.check);
export const modelsMessageView = (outcome: CheckOutcome): shared.ModelsMessageView => shared.modelsMessageView(outcome, aiKeyCopy.models, aiKeyCopy.check);

/** Mã lỗi lưu → ô cần focus và gắn `aria-invalid`. */
export function invalidField(code: string | null): "token" | "model" | null {
  if (code === "invalid_token" || code === "token_required") return "token";
  if (code === "invalid_model") return "model";
  return null;
}
