import type { CheckCopy, KeyErrorCopy, ModelsCopy } from "./ai-connection-copy.ts";
import type { AiAuthHeader, AiConnectionCheck, AiKeyView, AppCallFailure, CheckBody, CheckOutcome, CredentialUnavailable, KeyBody, SecretState } from "./ai-connection-types.ts";

/**
 * Quyết định thuần dùng chung của key AI và kiểm thử kết nối (068, 073): nhãn, copy theo mã, thân request.
 * Mọi hàm chọn câu nhận bộ copy của nơi dùng (Cài đặt AI hay Key AI của bạn), không đọc copy cố định.
 */

export type BadgeTone = "neutral" | "ok" | "warning";

export const stateTone = (state: SecretState): BadgeTone => (state === "set" ? "ok" : state === "needs_reentry" ? "warning" : "neutral");

/** Câu lỗi khi lưu/xoá key; `token_required` khác nhau khi key chưa có và khi cần nhập lại. */
export function keyErrorMessage(code: string, keyState: SecretState, c: KeyErrorCopy): string {
  switch (code) {
    case "invalid_token":
      return c.invalid_token;
    case "invalid_model":
      return c.invalid_model;
    case "token_required":
      return keyState === "needs_reentry" ? c.token_required_reentry : c.token_required_new;
    case "secret_store_unavailable":
      return c.secret_store_unavailable;
    default:
      return c.extra !== undefined && Object.prototype.hasOwnProperty.call(c.extra, code) ? (c.extra[code] ?? c.failed) : c.failed;
  }
}

/** Mã lỗi lưu key thuộc ô nào (`null` = lỗi chung). */
export function invalidField(code: string | null): "token" | "model" | null {
  if (code === "invalid_token" || code === "token_required") return "token";
  if (code === "invalid_model") return "model";
  return null;
}

/** Giá trị mặc định của form key: model đang lưu (giữ token khi chỉ đổi model) và kiểu header đang lưu, không thì Bearer. */
export function keyFormDefaults(key: AiKeyView): { readonly model: string; readonly authHeader: AiAuthHeader } {
  return key.state === "not_set" ? { model: "", authHeader: "bearer" } : { model: key.model, authHeader: key.authHeader };
}

/** Thân `PUT` lưu key: ô token trống thì bỏ trường `token` (không gửi chuỗi rỗng) để server giữ key đang lưu. */
export function keyBody(form: { readonly token: string; readonly model: string; readonly authHeader: AiAuthHeader }): KeyBody {
  return form.token === "" ? { model: form.model, authHeader: form.authHeader } : { token: form.token, model: form.model, authHeader: form.authHeader };
}

/** Thân `POST …/check` của "Lấy danh sách model": có token đang gõ thì gửi kèm kiểu header của form; trống → key đã lưu (`{}`). */
export function fetchModelsBody(token: string, authHeader: AiAuthHeader): CheckBody {
  return token === "" ? {} : { token, authHeader };
}

/** Chữ ký key đã lưu: đổi thì form dựng lại từ giá trị mới (token xoá trống, lỗi và gợi ý cũ bỏ). */
export function keySignature(key: AiKeyView): string {
  return key.state === "not_set" ? "none" : `${key.state}:${key.masked}:${key.model}:${key.authHeader}:${key.updatedAt}`;
}

const p2 = (n: number): string => String(n).padStart(2, "0");
const hm = (d: Date): string => `${p2(d.getHours())}:${p2(d.getMinutes())}`;

/** Viết thường đầu câu, trừ từ đầu là tên riêng có chữ hoa giữa từ (vd. "LiteLLM"). */
export function lowerFirst(s: string): string {
  const first = s.split(" ")[0] ?? "";
  if (/[A-Z]/.test(first.slice(1))) return s;
  return s.charAt(0).toLocaleLowerCase("vi") + s.slice(1);
}

export interface FailureCopy {
  readonly title: string;
  readonly body: readonly string[];
}

/** Tiêu đề + nội dung cho kết quả thất bại từ gateway (dùng chung cho Kiểm thử và gợi ý model). */
export function gatewayFailureCopy(check: AiConnectionCheck, c: CheckCopy): FailureCopy | null {
  switch (check.result) {
    case "key_rejected":
    case "access_denied":
    case "not_found":
    case "rate_limited":
    case "gateway_error": {
      const f = c.failures[check.result];
      return { title: f.title(check.status), body: [f.body] };
    }
    case "bad_response":
      return { title: c.badResponseTitle, body: [c.badResponseBody] };
    case "unreachable":
      return { title: c.unreachableTitle, body: c.unreachableDetail !== undefined ? [c.unreachable[check.reason], c.unreachableDetail] : [c.unreachable[check.reason]] };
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

export const isCredentialUnavailable = (r: string): r is CredentialUnavailable =>
  r === "base_url_not_set" || r === "base_url_needs_reentry" || r === "key_not_set" || r === "key_needs_reentry";

/** Trạng thái chặn của phần Kiểm thử (nút vô hiệu, một câu, tone `default`). */
export function blockedCheckView(reason: CredentialUnavailable, c: CheckCopy): CheckResultView {
  return { tone: "default", body: [c.blocked[reason]], attrs: { "data-result": reason } };
}

/**
 * Kết quả của nút "Kiểm thử": ok (có/không model của key), thất bại theo mã, chưa đủ cấu hình, app không phản hồi.
 * Mọi kết quả từ gateway kết thúc bằng "Kiểm thử lúc HH:mm.". `keyModel`: model của key đã lưu.
 */
export function checkResultView(check: AiConnectionCheck | AppCallFailure, keyModel: string | null, at: Date, c: CheckCopy): CheckResultView {
  if (check.result === "app_error") return { tone: "error", title: c.appErrorTitle, body: [c.appErrorBody], attrs: { "data-result": "app_error" } };
  if (isCredentialUnavailable(check.result)) return blockedCheckView(check.result, c);
  const time = c.at(hm(at));
  if (check.result === "ok" && "models" in check) {
    const n = check.models.length;
    const count = check.truncated ? c.moreThan500 : String(n);
    if (check.modelListed === false) {
      const body = n === 0 && !check.truncated ? c.notListedEmpty : c.notListed(count, keyModel ?? "");
      return { tone: "warning", title: c.notListedTitle, body: [body, time], attrs: { "data-result": "ok", "data-model-listed": "false" } };
    }
    const body = check.modelListed === true && keyModel !== null ? c.okListed(count, keyModel) : c.okCount(count);
    return {
      tone: "success",
      title: c.okTitle,
      body: [body, time],
      attrs: { "data-result": "ok", ...(check.modelListed !== undefined ? { "data-model-listed": String(check.modelListed) } : {}) },
    };
  }
  const failure = gatewayFailureCopy(check, c);
  const attrs: Record<`data-${string}`, string> = { "data-result": check.result };
  if ("status" in check) attrs["data-status"] = String(check.status);
  if ("reason" in check) attrs["data-reason"] = check.reason;
  return { tone: "error", title: failure?.title ?? c.appErrorTitle, body: [...(failure?.body ?? [c.appErrorBody]), time], attrs };
}

export interface ModelsMessageView {
  readonly result: string;
  readonly tone?: "error" | "warning";
  /** Câu đậm đầu thông báo (chỉ khi thất bại từ gateway). */
  readonly strong?: string;
  readonly text: string;
}

/** Thông báo dưới ô model sau "Lấy danh sách model". Câu thất bại từ gateway lấy từ bộ copy Kiểm thử của cùng nơi dùng. */
export function modelsMessageView(outcome: CheckOutcome, m: ModelsCopy, c: CheckCopy): ModelsMessageView {
  if (outcome.result === "app_error") return { result: "app_error", tone: "error", text: m.appError };
  if (outcome.result === "invalid_token") return { result: "invalid_token", tone: "error", text: m.invalidToken };
  if (isCredentialUnavailable(outcome.result)) return { result: outcome.result, tone: "warning", text: m.blocked[outcome.result] };
  if (outcome.result === "ok" && "models" in outcome) {
    if (outcome.truncated) return { result: "ok", text: m.truncated };
    if (outcome.models.length === 0) return { result: "ok", tone: "warning", text: m.empty };
    return { result: "ok", text: m.ok(outcome.models.length) };
  }
  const failure = gatewayFailureCopy(outcome, c);
  if (failure === null) return { result: outcome.result, tone: "error", text: m.appError };
  return { result: outcome.result, tone: "error", strong: m.failedPrefix(lowerFirst(failure.title)), text: failure.body.join(" ") };
}

/** Danh sách gợi ý hiện dưới ô model: chỉ khi lần lấy gần nhất thành công. */
export const suggestionsOf = (outcome: AiConnectionCheck | null): readonly string[] => (outcome !== null && outcome.result === "ok" && "models" in outcome ? outcome.models : []);

/** Kết quả lần lấy model còn dùng làm gợi ý (bỏ lỗi gọi app và `invalid_token`). */
export const modelsOutcome = (outcome: CheckOutcome): AiConnectionCheck | null => (outcome.result === "app_error" || outcome.result === "invalid_token" ? null : outcome);
