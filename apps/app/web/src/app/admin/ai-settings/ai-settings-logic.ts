import { copy } from "./ai-settings-copy.ts";
import * as shared from "../../ai-connection/ai-connection-logic.ts";
import type { KeyErrorCopy } from "../../ai-connection/ai-connection-copy.ts";
import type { AiConnectionCheck, AiSettingsView, CredentialUnavailable } from "./api.ts";
import type { AppCallFailure, CheckOutcome, SecretState } from "../../ai-connection/ai-connection-types.ts";

/**
 * Quyết định thuần của trang Cài đặt AI (068): nhãn, copy theo mã, trạng thái nút, thân request. Component chỉ render.
 * Logic chung với Key AI của bạn (073) ở `ai-connection/ai-connection-logic.ts`; hàm ở đây gắn bộ copy của 068.
 */

export type { SecretState, AppCallFailure };
export type { BadgeTone, CheckResultView, CheckTone, FailureCopy, ModelsMessageView } from "../../ai-connection/ai-connection-logic.ts";
export { stateTone, keyFormDefaults, fetchModelsBody, keySignature, lowerFirst, suggestionsOf } from "../../ai-connection/ai-connection-logic.ts";

/** Thân `PUT …/app-key`: ô token trống thì bỏ trường `token` (không gửi chuỗi rỗng) để server giữ key đang lưu. */
export const appKeyBody = shared.keyBody;

/** Tiêu đề Notice "Cần nhập lại" theo khối nào cần nhập lại; `null` = không hiện. */
export function reentryTitle(view: AiSettingsView): string | null {
  const base = view.baseUrl.state === "needs_reentry";
  const key = view.appKey.state === "needs_reentry";
  if (base && key) return copy.reentryTitleBoth;
  if (base) return copy.reentryTitleBaseUrl;
  if (key) return copy.reentryTitleKey;
  return null;
}

/** Câu lỗi khi lưu base URL: `invalid_base_url` theo `reason` (8 lý do của `parseAiBaseUrl`), kho bí mật, còn lại câu chung. */
export function baseUrlErrorMessage(code: string, reason?: string): string {
  if (code === "invalid_base_url" && reason !== undefined && Object.prototype.hasOwnProperty.call(copy.baseUrl.errors, reason)) return copy.baseUrl.errors[reason] ?? copy.baseUrl.failed;
  if (code === "secret_store_unavailable") return copy.secretStoreUnavailable;
  return copy.baseUrl.failed;
}

/** `data-reason` của lỗi base URL: lý do của server khi có, không thì mã lỗi. */
export const baseUrlErrorReason = (code: string, reason?: string): string => (code === "invalid_base_url" && reason !== undefined ? reason : code);

const keyErrors: KeyErrorCopy = { ...copy.key.errors, secret_store_unavailable: copy.secretStoreUnavailable, failed: copy.key.failed, extra: { provider_in_use: copy.key.errors.provider_in_use } };

/** Câu lỗi khi lưu key; `token_required` khác nhau khi key chưa có và khi cần nhập lại. */
export const keyErrorMessage = (code: string, keyState: SecretState): string => shared.keyErrorMessage(code, keyState, keyErrors);

/** Lý do nút "Kiểm thử" bị vô hiệu (AC-11, AC-14): base URL trước, key sau; `null` = kiểm thử được. */
export function checkBlockedReason(view: AiSettingsView): CredentialUnavailable | null {
  if (view.baseUrl.state === "not_set") return "base_url_not_set";
  if (view.baseUrl.state === "needs_reentry") return "base_url_needs_reentry";
  if (view.appKey.state === "not_set") return "key_not_set";
  if (view.appKey.state === "needs_reentry") return "key_needs_reentry";
  return null;
}

/** Chữ ký phần cấu hình đã lưu: đổi thì form/kết quả trên trang dựng lại từ giá trị mới (token xoá trống, kết quả cũ bỏ). */
export function savedSignature(view: AiSettingsView): string {
  const b = view.baseUrl;
  const base = b.state === "set" ? `set:${b.fingerprint}:${b.updatedAt}` : b.state === "needs_reentry" ? `reentry:${b.updatedAt}` : "none";
  return `${base}|${shared.keySignature(view.appKey)}`;
}

/** Tiêu đề + nội dung cho kết quả thất bại từ gateway (dùng chung cho Kiểm thử và gợi ý model). */
export const gatewayFailureCopy = (check: AiConnectionCheck): shared.FailureCopy | null => shared.gatewayFailureCopy(check, copy.check);

/** Trạng thái chặn của khối Kiểm thử (nút vô hiệu, một câu, tone `default`). */
export const blockedCheckView = (reason: CredentialUnavailable): shared.CheckResultView => shared.blockedCheckView(reason, copy.check);

/** Kết quả của nút "Kiểm thử" (bảng ở mục UI của 068). `keyModel`: model của key đã lưu. */
export const checkResultView = (check: AiConnectionCheck | AppCallFailure, keyModel: string | null, at: Date): shared.CheckResultView =>
  shared.checkResultView(check, keyModel, at, copy.check);

/** Thông báo dưới ô model sau "Lấy danh sách model" (`ai-key-models-message`). */
export const modelsMessageView = (outcome: CheckOutcome): shared.ModelsMessageView => shared.modelsMessageView(outcome, copy.models, copy.check);
