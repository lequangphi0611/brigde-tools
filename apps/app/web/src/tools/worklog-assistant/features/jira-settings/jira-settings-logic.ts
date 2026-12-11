import type { JiraServerCheck } from "./api.ts";
import { copy } from "./jira-settings-copy.ts";

/** Quyết định thuần của trang Cài đặt Jira (088): câu lỗi theo lý do, nút Kiểm tra, kết quả Kiểm tra. Component chỉ render. */

/** Câu lỗi địa chỉ (`worklog-jira-url-error`): `invalid_jira_url` theo `reason` đã biết, còn lại `failed`. */
export function urlError(code: string, reason: string | undefined): { readonly reason: string; readonly message: string } {
  if (code === "invalid_jira_url" && reason !== undefined && reason !== "failed" && Object.prototype.hasOwnProperty.call(copy.urlErrors, reason)) {
    return { reason, message: copy.urlErrors[reason] ?? copy.urlErrors.failed! };
  }
  return { reason: "failed", message: copy.urlErrors.failed! };
}

/** Nút Kiểm tra dùng địa chỉ trong ô: vô hiệu khi ô trống sau trim (UI không đi nhánh 409). */
export const canCheck = (input: string): boolean => input.trim() !== "";

const comparable = (url: string): string => {
  const t = url.trim();
  try {
    return new URL(t).href.replace(/\/+$/, "");
  } catch {
    return t.replace(/\/+$/, "");
  }
};

/** Địa chỉ vừa kiểm tra khác địa chỉ đang lưu (so như server chuẩn hoá: `URL.href` — host chữ thường, bỏ cổng mặc định — rồi bỏ `/` cuối). */
export const isUnsaved = (checked: string, saved: string | null): boolean => saved === null || comparable(checked) !== comparable(saved);

/** Kết quả hiện được: DTO của server, hoặc app không phản hồi. */
export type CheckOutcome = JiraServerCheck | { readonly kind: "app_error" };

export interface CheckResultView {
  readonly tone: "default" | "success" | "warning" | "error";
  readonly role: "status" | "alert";
  readonly title: string;
  readonly body: readonly string[];
  readonly attrs: Readonly<Record<`data-${string}`, string>>;
}

const p2 = (n: number): string => String(n).padStart(2, "0");
const hm = (d: Date): string => `${p2(d.getHours())}:${p2(d.getMinutes())}`;

function headOf(outcome: CheckOutcome): Pick<CheckResultView, "tone" | "role" | "title"> & { readonly text: string } {
  const r = copy.result;
  switch (outcome.kind) {
    case "ok":
      if (outcome.pat === "supported") return { tone: "success", role: "status", title: r.supportedTitle(outcome.version), text: r.supportedBody };
      if (outcome.pat === "unsupported") return { tone: "warning", role: "status", title: r.unsupportedTitle(outcome.version), text: r.unsupportedBody };
      return { tone: "warning", role: "status", title: r.cloudTitle, text: r.cloudBody };
    case "auth_required":
      return { tone: "default", role: "status", title: r.authTitle, text: r.authBody };
    case "redirect":
      return { tone: "error", role: "alert", title: r.redirectTitle, text: r.redirectBody };
    case "http":
      return outcome.status === 404
        ? { tone: "error", role: "alert", title: r.notFoundTitle, text: r.notFoundBody }
        : { tone: "error", role: "alert", title: r.httpTitle(outcome.status), text: r.httpBody };
    case "not_jira":
      return { tone: "error", role: "alert", title: r.notJiraTitle, text: r.notJiraBody };
    case "unreachable":
      return { tone: "error", role: "alert", title: r.unreachableTitle, text: r.unreachable[outcome.reason] ?? r.unreachable.network };
    default:
      return { tone: "error", role: "alert", title: r.appErrorTitle, text: r.appErrorBody };
  }
}

/**
 * Kết quả nút Kiểm tra (`worklog-jira-check-result`): tone/role theo loại, tiêu đề bằng chữ, thân; dòng cuối "Kiểm tra lúc HH:mm.",
 * trước nó "Địa chỉ vừa kiểm tra chưa được lưu." khi `unsaved`. Không câu nào chứa địa chỉ, host hay thân response.
 */
export function checkResultView(outcome: CheckOutcome, at: Date, unsaved: boolean): CheckResultView {
  const { text, ...head } = headOf(outcome);
  const attrs: Record<`data-${string}`, string> = { "data-kind": outcome.kind };
  if (outcome.kind === "ok") attrs["data-pat"] = outcome.pat;
  if (outcome.kind === "http") attrs["data-status"] = String(outcome.status);
  if (outcome.kind === "unreachable") attrs["data-reason"] = outcome.reason;
  return { ...head, body: [text, ...(unsaved ? [copy.result.unsaved] : []), copy.result.at(hm(at))], attrs };
}
