import type { JiraFlavor } from "../../shared/jira-flavor.ts";
import type { JiraLinkRow, JiraLinkTokenState, JiraServerCheck, RemoveLinkOutcome } from "./api.ts";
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
  /** `data-testid` của một dòng thân theo chữ của dòng (102: dòng nhắc chọn tay `worklog-jira-flavor-manual` ở `auth_required`). */
  readonly lineTestIds?: Readonly<Record<string, string>>;
}

/**
 * Loại Jira phát hiện từ một lần Kiểm tra (102 D-3): `ok` → `pat` `cloud` thì `cloud`, `supported`/`unsupported` thì `server`; kết quả
 * khác `ok` → `null` (không chọn sẵn, admin tự chọn).
 */
export function flavorFromCheck(outcome: CheckOutcome): JiraFlavor | null {
  if (outcome.kind !== "ok") return null;
  return outcome.pat === "cloud" ? "cloud" : "server";
}

/** Câu "chưa lưu" (`worklog-jira-flavor-unsaved`): loại đang chọn khác loại đang lưu. */
export const isFlavorUnsaved = (selected: JiraFlavor, saved: JiraFlavor): boolean => selected !== saved;

const p2 = (n: number): string => String(n).padStart(2, "0");
const hm = (d: Date): string => `${p2(d.getHours())}:${p2(d.getMinutes())}`;

function headOf(outcome: CheckOutcome): Pick<CheckResultView, "tone" | "role" | "title"> & { readonly text: string } {
  const r = copy.result;
  switch (outcome.kind) {
    case "ok":
      if (outcome.pat === "supported") return { tone: "success", role: "status", title: r.supportedTitle(outcome.version), text: r.supportedBody };
      if (outcome.pat === "unsupported") return { tone: "warning", role: "status", title: r.unsupportedTitle(outcome.version), text: r.unsupportedBody };
      return { tone: "success", role: "status", title: r.cloudTitle, text: r.cloudBody };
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
 * trước nó "Địa chỉ vừa kiểm tra chưa được lưu." khi `unsaved`. `ok` có `data-flavor` (loại phát hiện, 102); `auth_required` thêm dòng nhắc
 * chọn tay Loại Jira trước dòng giờ. Không câu nào chứa địa chỉ, host hay thân response.
 */
export function checkResultView(outcome: CheckOutcome, at: Date, unsaved: boolean): CheckResultView {
  const { text, ...head } = headOf(outcome);
  const attrs: Record<`data-${string}`, string> = { "data-kind": outcome.kind };
  if (outcome.kind === "ok") {
    attrs["data-pat"] = outcome.pat;
    attrs["data-flavor"] = outcome.pat === "cloud" ? "cloud" : "server";
  }
  if (outcome.kind === "http") attrs["data-status"] = String(outcome.status);
  if (outcome.kind === "unreachable") attrs["data-reason"] = outcome.reason;
  const manual = outcome.kind === "auth_required" ? [copy.flavor.manual] : [];
  const body = [text, ...(unsaved ? [copy.result.unsaved] : []), ...manual, copy.result.at(hm(at))];
  return { ...head, body, attrs, ...(manual.length > 0 ? { lineTestIds: { [copy.flavor.manual]: "worklog-jira-flavor-manual" } } : {}) };
}

// ---- Liên kết Jira của thành viên (089 UI-2) ----

export type LinksState = "loading" | "error" | "empty" | "list";

/** `data-state` của khối Liên kết: chưa có dữ liệu → loading/error; có dữ liệu (kể cả khi tải lại nền lỗi) → empty/list. */
export function linksState(rows: readonly JiraLinkRow[] | undefined, isError: boolean): LinksState {
  if (rows === undefined) return isError ? "error" : "loading";
  return rows.length === 0 ? "empty" : "list";
}

/** Hàng xếp theo username a→z (cùng tên thì theo id). Server xếp theo thời điểm liên kết. */
export function sortLinks(rows: readonly JiraLinkRow[]): readonly JiraLinkRow[] {
  return [...rows].sort((a, b) => (a.username < b.username ? -1 : a.username > b.username ? 1 : a.userId - b.userId));
}

/** Nhãn trạng thái token của một hàng: chữ + tone (trạng thái luôn có chữ). */
export function linkTokenBadge(token: JiraLinkTokenState): { readonly tone: "ok" | "warning" | "neutral"; readonly text: string } {
  const tone = token === "connected" ? "ok" : token === "needs_reentry" ? "warning" : "neutral";
  return { tone, text: copy.links.tokenStates[token] };
}

/** Ô "Tài khoản Jira": displayName, hoặc chữ muted khi Jira không trả tên. */
export function linkNameView(displayName: string | null): { readonly text: string; readonly empty: boolean } {
  return displayName === null ? { text: copy.links.noDisplayName, empty: true } : { text: displayName, empty: false };
}

/** Tiêu đề + thân hộp Gỡ liên kết (displayName null → "đã liên kết"). */
export function removeDialogText(row: Pick<JiraLinkRow, "username" | "displayName">): { readonly title: string; readonly body: string } {
  const d = copy.links.removeDialog;
  return { title: d.title(row.username), body: d.body(row.username, row.displayName ?? d.noDisplayName) };
}

/** Câu lỗi trong hộp gỡ (`data-error`): `link_not_found` có câu riêng, còn lại `failed`. Gỡ xong thì không có câu. */
export function removeErrorView(outcome: RemoveLinkOutcome): { readonly error: "failed" | "link_not_found"; readonly message: string } | null {
  if (outcome === "removed") return null;
  return { error: outcome, message: copy.links.removeDialog.errors[outcome] };
}
