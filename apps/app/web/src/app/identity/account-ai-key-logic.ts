import * as shared from "../ai-connection/ai-connection-logic.ts";
import type { AiConnectionCheck, AiKeyView, AppCallFailure, CheckOutcome, CredentialUnavailable, SecretState } from "../ai-connection/ai-connection-types.ts";
import { aiKeyCopy } from "./account-ai-key-copy.ts";

/** Quyết định thuần của trang "Key AI của bạn" (073): logic chung 068 gắn bộ copy 073, trạng thái nút theo `appBaseUrl` và key. */

export type AppBaseUrlState = "not_set" | "set" | "needs_reentry";

/** `GET /api/account/ai-key` (073 D-4): key của chính người dùng + trạng thái base URL của app (không URL, không dạng che). */
export interface AccountAiKeyView {
  readonly key: AiKeyView;
  readonly appBaseUrl: AppBaseUrlState;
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
