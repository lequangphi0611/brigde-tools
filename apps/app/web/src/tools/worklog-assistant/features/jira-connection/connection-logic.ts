import type { CheckOutcome, ConnectionData, ConnectionState, JiraConnectionView, JiraTokenCheck, SaveErrorCode } from "./api.ts";
import { copy } from "./connection-copy.ts";

/** Quyết định thuần của khối "Kết nối Jira của bạn" (089): trạng thái, chế độ form, thứ tự phần, câu lỗi, kết quả Kiểm tra. Component chỉ render. */

export type BlockState = "loading" | "error" | ConnectionState;

/** `data-state` của khối: chưa có dữ liệu → loading/error; `url_not_set` (đua với admin) → loading tới khi trang về trạng thái chưa đặt. */
export function blockState(data: ConnectionData | undefined, isError: boolean): BlockState {
  if (data === undefined) return isError ? "error" : "loading";
  return data.kind === "url_not_set" ? "loading" : data.view.state;
}

export type FormMode = "new" | "replace" | "reentry";

/** Chế độ form (`data-mode`): chưa kết nối → new (kể cả còn liên kết), đã kết nối → replace, cần nhập lại → reentry. */
export function formMode(state: ConnectionState): FormMode {
  return state === "connected" ? "replace" : state === "needs_reentry" ? "reentry" : "new";
}

export const badgeTone = (state: ConnectionState): "neutral" | "ok" | "warning" =>
  state === "connected" ? "ok" : state === "needs_reentry" ? "warning" : "neutral";

/** Nút lưu bật khi ô có chữ sau trim (chưa kiểm dạng: server trả `invalid_token`). */
export const canSave = (token: string): boolean => token.trim() !== "";

/** Chỗ của hướng dẫn tạo token: chưa từng liên kết → trước câu liên kết (mở sẵn); còn liên kết → sau câu liên kết; cần nhập lại → sau form; đã kết nối → không có. */
export type GuidePlacement = "before_note" | "after_note" | "after_form" | "none";

export interface BlockLayout {
  /** Câu mô tả (chỉ khi chưa kết nối và chưa từng liên kết). */
  readonly description: boolean;
  readonly linkNote: "unlinked" | "linked";
  readonly guide: GuidePlacement;
  readonly guideOpen: boolean;
  /** Hai dòng Token và Lưu lúc (khi có PAT). */
  readonly tokenFacts: boolean;
}

export function blockLayout(view: JiraConnectionView): BlockLayout {
  const linked = view.link !== null;
  const guide: GuidePlacement =
    view.state === "connected" ? "none" : view.state === "needs_reentry" ? "after_form" : linked ? "after_note" : "before_note";
  return {
    description: view.state === "not_connected" && !linked,
    linkNote: linked ? "linked" : "unlinked",
    guide,
    guideOpen: guide === "before_note",
    tokenFacts: view.state !== "not_connected" && view.masked !== undefined,
  };
}

/** Câu "Tài khoản Jira": displayName, hoặc câu thay khi Jira không trả tên (`data-empty="true"`). */
export function linkedNameView(displayName: string | null): { readonly text: string; readonly empty: boolean } {
  return displayName === null ? { text: copy.facts.noDisplayName, empty: true } : { text: displayName, empty: false };
}

export interface ResultHead {
  readonly title: string;
  readonly body: string;
}

/** Tiêu đề + thân theo bảng kết quả Jira (dùng chung cho lỗi Lưu và Kiểm tra). `ok`/`identity_changed` không thuộc bảng → `null`. */
export function jiraResultHead(check: JiraTokenCheck | { readonly kind: "app_error" }): ResultHead | null {
  const j = copy.jira;
  switch (check.kind) {
    case "unauthorized":
      return { title: j.unauthorizedTitle, body: j.unauthorizedBody };
    case "forbidden":
      return { title: j.forbiddenTitle, body: j.forbiddenBody };
    case "redirect":
      return { title: j.redirectTitle, body: j.redirectBody };
    case "http":
      return check.status === 404 ? { title: j.notFoundTitle, body: j.notFoundBody } : { title: j.httpTitle(check.status), body: j.httpBody };
    case "not_jira":
      return { title: j.notJiraTitle, body: j.notJiraBody };
    case "unreachable":
      return { title: j.unreachableTitle, body: j.unreachable[check.reason] ?? j.unreachable.network! };
    case "app_error":
      return { title: j.appErrorTitle, body: j.appErrorBody };
    default:
      return null;
  }
}

/** Thuộc tính phân loại của một kết quả Jira: `data-kind`, `data-status` (http), `data-reason` (unreachable). */
function checkAttrs(check: JiraTokenCheck | { readonly kind: "app_error" }): Record<`data-${string}`, string> {
  const attrs: Record<`data-${string}`, string> = { "data-kind": check.kind };
  if (check.kind === "http") attrs["data-status"] = String(check.status);
  if (check.kind === "unreachable") attrs["data-reason"] = check.reason;
  return attrs;
}

/** Lỗi khi Lưu, giữ tới lần Lưu kế tiếp. `stateAtSave` quyết câu đóng (khối lúc bấm Lưu). */
export interface SaveError {
  readonly error: SaveErrorCode;
  readonly check?: JiraTokenCheck;
  readonly stateAtSave: ConnectionState;
}

export interface SaveErrorView {
  readonly message: string;
  readonly attrs: Readonly<Record<`data-${string}`, string>>;
  /** `aria-invalid` của ô chỉ với `invalid_token`. */
  readonly invalidInput: boolean;
}

/** Câu lỗi khi Lưu = phần chính + câu đóng ("Chưa lưu token." / khi đã kết nối "Chưa lưu token mới, token đang lưu vẫn giữ nguyên."). */
export function saveErrorView(e: SaveError): SaveErrorView {
  const closing = e.stateAtSave === "connected" ? copy.closing.kept : copy.closing.notSaved;
  if (e.error === "jira_check_failed" && e.check !== undefined) {
    const head = jiraResultHead(e.check) ?? jiraResultHead({ kind: "app_error" })!;
    return { message: `${head.title}. ${head.body} ${closing}`, attrs: { "data-error": e.error, ...checkAttrs(e.check) }, invalidInput: false };
  }
  const code: Exclude<SaveErrorCode, "jira_check_failed"> = e.error === "jira_check_failed" ? "app_error" : e.error;
  return { message: `${copy.saveErrors[code]} ${closing}`, attrs: { "data-error": code }, invalidInput: code === "invalid_token" };
}

/** Dòng "đã lưu": thay token khi đã kết nối → "Đã lưu token mới."; lần đầu và sau cần nhập lại → "Đã kết nối Jira.". */
export const savedNoteOf = (stateAtSave: ConnectionState): string => (stateAtSave === "connected" ? copy.saved.replaced : copy.saved.first);

export interface CheckResultView {
  readonly tone: "success" | "error";
  readonly role: "status" | "alert";
  readonly title: string;
  readonly body: readonly string[];
  readonly attrs: Readonly<Record<`data-${string}`, string>>;
}

const p2 = (n: number): string => String(n).padStart(2, "0");
const hm = (d: Date): string => `${p2(d.getHours())}:${p2(d.getMinutes())}`;

/**
 * Notice kết quả Kiểm tra (`worklog-jira-token-check-result`). `null` khi không hiện kết quả: `unauthorized` / `identity_changed`
 * (khối tải lại, chuyển "Cần nhập lại") và 409 đua (`stale`, khối tải lại). Lỗi thêm "Token đã lưu vẫn giữ nguyên." trước dòng giờ.
 */
export function checkResultView(outcome: CheckOutcome, at: Date): CheckResultView | null {
  const time = copy.checkedAt(hm(at));
  if (outcome.kind === "stale") return null;
  if (outcome.kind === "result" && (outcome.result.kind === "unauthorized" || outcome.result.kind === "identity_changed")) return null;
  if (outcome.kind === "result" && outcome.result.kind === "ok") {
    const name = outcome.connection.link?.displayName ?? null;
    return { tone: "success", role: "status", title: copy.checkOk.title, body: [copy.checkOk.body(name), time], attrs: { "data-kind": "ok" } };
  }
  const check = outcome.kind === "app_error" ? ({ kind: "app_error" } as const) : outcome.result;
  const head = jiraResultHead(check);
  if (head === null) return null;
  return { tone: "error", role: "alert", title: head.title, body: [head.body, copy.checkKept, time], attrs: checkAttrs(check) };
}

/** Sau Kiểm tra, khối cần tải lại khi trạng thái có thể đã đổi: 401 / `identity_changed` (cần nhập lại), 409 đua, hoặc `ok` (tên Jira làm mới). */
export function checkNeedsReload(outcome: CheckOutcome): boolean {
  if (outcome.kind === "stale") return true;
  return outcome.kind === "result" && (outcome.result.kind === "ok" || outcome.result.kind === "unauthorized" || outcome.result.kind === "identity_changed");
}
