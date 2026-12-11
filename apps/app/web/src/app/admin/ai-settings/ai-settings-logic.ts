import { copy } from "./ai-settings-copy.ts";
import type { AiAppKeyView, AiAuthHeader, AiConnectionCheck, AiSettingsView, AppKeyBody, CheckBody, CredentialUnavailable } from "./api.ts";

/** Quyết định thuần của trang Cài đặt AI (068): nhãn, copy theo mã, trạng thái nút, thân request. Component chỉ render. */

export type SecretState = "not_set" | "set" | "needs_reentry";
export type BadgeTone = "neutral" | "ok" | "warning";

export const stateTone = (state: SecretState): BadgeTone => (state === "set" ? "ok" : state === "needs_reentry" ? "warning" : "neutral");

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

/** Câu lỗi khi lưu key; `token_required` khác nhau khi key chưa có và khi cần nhập lại. */
export function keyErrorMessage(code: string, keyState: SecretState): string {
  switch (code) {
    case "invalid_token":
      return copy.key.errors.invalid_token;
    case "invalid_model":
      return copy.key.errors.invalid_model;
    case "token_required":
      return keyState === "needs_reentry" ? copy.key.errors.token_required_reentry : copy.key.errors.token_required_new;
    case "secret_store_unavailable":
      return copy.secretStoreUnavailable;
    case "provider_in_use":
      return copy.key.errors.provider_in_use;
    default:
      return copy.key.failed;
  }
}

/** Giá trị mặc định của form key: model đang lưu (giữ token khi chỉ đổi model, AC-12) và kiểu header đang lưu, không thì Bearer. */
export function keyFormDefaults(appKey: AiAppKeyView): { readonly model: string; readonly authHeader: AiAuthHeader } {
  return appKey.state === "not_set" ? { model: "", authHeader: "bearer" } : { model: appKey.model, authHeader: appKey.authHeader };
}

/** Thân `PUT …/app-key`: ô token trống thì bỏ trường `token` (không gửi chuỗi rỗng) để server giữ key đang lưu. */
export function appKeyBody(form: { readonly token: string; readonly model: string; readonly authHeader: AiAuthHeader }): AppKeyBody {
  return form.token === "" ? { model: form.model, authHeader: form.authHeader } : { token: form.token, model: form.model, authHeader: form.authHeader };
}

/** Thân `POST …/check` của "Lấy danh sách model": có token đang gõ thì gửi kèm kiểu header của form; trống → key đã lưu (`{}`). */
export function fetchModelsBody(token: string, authHeader: AiAuthHeader): CheckBody {
  return token === "" ? {} : { token, authHeader };
}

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
  const k = view.appKey;
  const base = b.state === "set" ? `set:${b.fingerprint}:${b.updatedAt}` : b.state === "needs_reentry" ? `reentry:${b.updatedAt}` : "none";
  const key = k.state === "not_set" ? "none" : `${k.state}:${k.masked}:${k.model}:${k.authHeader}:${k.updatedAt}`;
  return `${base}|${key}`;
}
export function keySignature(appKey: AiAppKeyView): string {
  return appKey.state === "not_set" ? "none" : `${appKey.state}:${appKey.masked}:${appKey.model}:${appKey.authHeader}:${appKey.updatedAt}`;
}

const p2 = (n: number): string => String(n).padStart(2, "0");
const hm = (d: Date): string => `${p2(d.getHours())}:${p2(d.getMinutes())}`;

/** Viết thường đầu câu, trừ từ đầu là tên riêng có chữ hoa giữa từ (vd. "LiteLLM"). */
export function lowerFirst(s: string): string {
  const first = s.split(" ")[0] ?? "";
  if (/[A-Z]/.test(first.slice(1))) return s;
  return s.charAt(0).toLocaleLowerCase("vi") + s.slice(1);
}

/** Lỗi gọi app (mạng, 5xx lạ): không có kết quả từ gateway. */
export type AppCallFailure = { readonly result: "app_error" };

export interface FailureCopy {
  readonly title: string;
  readonly body: readonly string[];
}

/** Tiêu đề + nội dung cho kết quả thất bại từ gateway (dùng chung cho Kiểm thử và gợi ý model). */
export function gatewayFailureCopy(check: AiConnectionCheck): FailureCopy | null {
  switch (check.result) {
    case "key_rejected":
    case "access_denied":
    case "not_found":
    case "rate_limited":
    case "gateway_error": {
      const f = copy.check.failures[check.result];
      return { title: f.title(check.status), body: [f.body] };
    }
    case "bad_response":
      return { title: copy.check.badResponseTitle, body: [copy.check.badResponseBody] };
    case "unreachable":
      return { title: copy.check.unreachableTitle, body: [copy.check.unreachable[check.reason], copy.check.unreachableDetail] };
    default:
      return null;
  }
}

export type CheckTone = "default" | "success" | "warning" | "error";

export interface CheckResultView {
  readonly tone: CheckTone;
  readonly title?: string;
  readonly body: readonly string[];
  readonly attrs: Readonly<Record<`data-${string}`, string>>;
}

const isBlocked = (r: string): r is CredentialUnavailable => r === "base_url_not_set" || r === "base_url_needs_reentry" || r === "key_not_set" || r === "key_needs_reentry";

/** Trạng thái chặn của khối Kiểm thử (nút vô hiệu, một câu, tone `default`). */
export function blockedCheckView(reason: CredentialUnavailable): CheckResultView {
  return { tone: "default", body: [copy.check.blocked[reason]], attrs: { "data-result": reason } };
}

/**
 * Kết quả của nút "Kiểm thử" (bảng ở mục UI): ok (có/không model của key), thất bại theo mã, chưa đủ cấu hình, app không phản hồi.
 * Mọi kết quả từ gateway kết thúc bằng "Kiểm thử lúc HH:mm.". `keyModel`: model của key đã lưu.
 */
export function checkResultView(check: AiConnectionCheck | AppCallFailure, keyModel: string | null, at: Date): CheckResultView {
  if (check.result === "app_error") return { tone: "error", title: copy.check.appErrorTitle, body: [copy.check.appErrorBody], attrs: { "data-result": "app_error" } };
  if (isBlocked(check.result)) return blockedCheckView(check.result);
  const time = copy.check.at(hm(at));
  if (check.result === "ok" && "models" in check) {
    const n = check.models.length;
    const count = check.truncated ? copy.check.moreThan500 : String(n);
    if (check.modelListed === false) {
      const body = n === 0 && !check.truncated ? copy.check.notListedEmpty : copy.check.notListed(count, keyModel ?? "");
      return { tone: "warning", title: copy.check.notListedTitle, body: [body, time], attrs: { "data-result": "ok", "data-model-listed": "false" } };
    }
    const body = check.modelListed === true && keyModel !== null ? copy.check.okListed(count, keyModel) : copy.check.okCount(count);
    return {
      tone: "success",
      title: copy.check.okTitle,
      body: [body, time],
      attrs: { "data-result": "ok", ...(check.modelListed !== undefined ? { "data-model-listed": String(check.modelListed) } : {}) },
    };
  }
  const failure = gatewayFailureCopy(check);
  const attrs: Record<`data-${string}`, string> = { "data-result": check.result };
  if ("status" in check) attrs["data-status"] = String(check.status);
  if ("reason" in check) attrs["data-reason"] = check.reason;
  return { tone: "error", title: failure?.title ?? copy.check.appErrorTitle, body: [...(failure?.body ?? [copy.check.appErrorBody]), time], attrs };
}

export interface ModelsMessageView {
  readonly result: string;
  readonly tone?: "error" | "warning";
  /** Câu đậm đầu thông báo (chỉ khi thất bại từ gateway). */
  readonly strong?: string;
  readonly text: string;
}

/** Thông báo dưới ô model sau "Lấy danh sách model" (`ai-key-models-message`). */
export function modelsMessageView(outcome: AiConnectionCheck | AppCallFailure | { readonly result: "invalid_token" }): ModelsMessageView {
  if (outcome.result === "app_error") return { result: "app_error", tone: "error", text: copy.models.appError };
  if (outcome.result === "invalid_token") return { result: "invalid_token", tone: "error", text: copy.key.errors.invalid_token };
  if (isBlocked(outcome.result)) return { result: outcome.result, tone: "warning", text: copy.models.blocked[outcome.result] };
  if (outcome.result === "ok" && "models" in outcome) {
    if (outcome.truncated) return { result: "ok", text: copy.models.truncated };
    if (outcome.models.length === 0) return { result: "ok", tone: "warning", text: copy.models.empty };
    return { result: "ok", text: copy.models.ok(outcome.models.length) };
  }
  const failure = gatewayFailureCopy(outcome);
  if (failure === null) return { result: outcome.result, tone: "error", text: copy.models.appError };
  return { result: outcome.result, tone: "error", strong: copy.models.failedPrefix(lowerFirst(failure.title)), text: failure.body.join(" ") };
}

/** Danh sách gợi ý hiện dưới ô model: chỉ khi lần lấy gần nhất thành công. */
export const suggestionsOf = (outcome: AiConnectionCheck | null): readonly string[] => (outcome !== null && outcome.result === "ok" && "models" in outcome ? outcome.models : []);
