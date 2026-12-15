import type { JiraFlavor } from "../../shared/jira-flavor.ts";
import type { CheckOutcome, ConnectionData, ConnectionState, JiraConnectionView, JiraTokenCheck, NeedsReentryReason, SaveErrorCode } from "./api.ts";
import { copy } from "./connection-copy.ts";

/**
 * Quyết định thuần của khối "Kết nối Jira của bạn" (089; biến thể Jira Cloud 102): trạng thái, chế độ form, thứ tự phần, câu lỗi, kết quả
 * Kiểm tra, copy theo loại Jira. Mọi hàm nhận `flavor` mặc định `server` (câu 089 nguyên văn). Component chỉ render.
 */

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

/** Ô của form Cloud có chữ sau trim (cờ giữ trong state; giá trị không nằm trong state). */
export const hasText = (value: string): boolean => value.trim() !== "";

/** Form Cloud (102): nút lưu bật khi cả hai ô (Email, API token) có chữ. Dạng do server kiểm (`invalid_email` trước `invalid_token`). */
export const canSaveCloud = (hasEmail: boolean, hasToken: boolean): boolean => hasEmail && hasToken;

/** Một bước hướng dẫn tạo token; bước có link tách thành phần trước, link (ra ngoài) và phần sau. */
export interface GuideStep {
  readonly text: string;
  readonly link?: { readonly before: string; readonly text: string; readonly href: string; readonly after: string };
}

/** Copy của khối theo loại Jira (102): Server = câu 089 nguyên văn; Cloud = mục `cloud`, chỗ không nêu dùng chung câu 089. */
export interface FormCopy {
  readonly description: string;
  readonly shortTtl: string;
  readonly guideSummary: string;
  readonly guideSteps: readonly GuideStep[];
  readonly linkNote: Readonly<Record<LinkNoteVariant, string>>;
  readonly commitment: string;
  readonly replaceTitle: string;
  readonly labels: Readonly<Record<FormMode, string>>;
  readonly hints: Readonly<Record<FormMode, string>>;
  readonly save: Readonly<Record<FormMode, string>>;
  readonly checkDescription: string;
  readonly delete: string;
  readonly deleteDialog: { readonly title: string; readonly body: string; readonly confirm: string; readonly cancel: string; readonly error: string };
  /** Chỉ Cloud: nhãn và gợi ý ô Email. */
  readonly email: { readonly label: string; readonly hint: string } | null;
}

function cloudGuideSteps(): readonly GuideStep[] {
  const g = copy.cloud.guide;
  return g.steps.map((text): GuideStep => {
    const at = text.indexOf(g.linkText);
    if (at < 0) return { text };
    return { text, link: { before: text.slice(0, at), text: g.linkText, href: g.linkHref, after: text.slice(at + g.linkText.length) } };
  });
}

export function formCopy(flavor: JiraFlavor = "server"): FormCopy {
  if (flavor === "server") {
    return {
      description: copy.description,
      shortTtl: copy.shortTtl,
      guideSummary: copy.guide.summary,
      guideSteps: copy.guide.steps.map((text) => ({ text })),
      linkNote: copy.linkNote,
      commitment: copy.commitment,
      replaceTitle: copy.replaceTitle,
      labels: copy.labels,
      hints: copy.hints,
      save: copy.save,
      checkDescription: copy.checkDescription,
      delete: copy.delete,
      deleteDialog: copy.deleteDialog,
      email: null,
    };
  }
  const c = copy.cloud;
  return {
    description: c.description,
    shortTtl: c.shortTtl,
    guideSummary: c.guide.summary,
    guideSteps: cloudGuideSteps(),
    linkNote: { ...c.linkNote, relink: copy.linkNote.relink },
    commitment: c.commitment,
    replaceTitle: c.replaceTitle,
    labels: c.labels,
    hints: c.hints,
    save: c.save,
    checkDescription: c.checkDescription,
    delete: c.delete,
    deleteDialog: c.deleteDialog,
    email: { label: c.emailLabel, hint: c.emailHint },
  };
}

/** Notice "Cần nhập lại" theo lý do và loại (102): `flavor_changed` dùng chung hai loại; Cloud có câu riêng cho các lý do khác. */
export function reentryCopy(reason: NeedsReentryReason, flavor: JiraFlavor = "server"): { readonly title: string; readonly body: string } {
  if (reason === "flavor_changed") return copy.reentry.flavor_changed;
  return flavor === "cloud" ? copy.cloud.reentry[reason] : copy.reentry[reason];
}

/** Chỗ của hướng dẫn tạo token: chưa từng liên kết → trước câu liên kết (mở sẵn); còn liên kết → sau câu liên kết; cần nhập lại → sau form; đã kết nối → không có. */
export type GuidePlacement = "before_note" | "after_note" | "after_form" | "none";

/** Câu liên kết: `relink` (102) khi cần nhập lại vì đổi loại Jira (liên kết sắp được thay ở lần lưu tới). */
export type LinkNoteVariant = "unlinked" | "linked" | "relink";

export interface BlockLayout {
  /** Câu mô tả (chỉ khi chưa kết nối và chưa từng liên kết). */
  readonly description: boolean;
  readonly linkNote: LinkNoteVariant;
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
    linkNote: view.state === "needs_reentry" && view.reason === "flavor_changed" ? "relink" : linked ? "linked" : "unlinked",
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

/**
 * Tiêu đề + thân theo bảng kết quả Jira (dùng chung cho lỗi Lưu và Kiểm tra). `ok`/`identity_changed` không thuộc bảng → `null`.
 * Cloud (102) có câu riêng cho 401 và 403; còn lại như bảng 089.
 */
export function jiraResultHead(check: JiraTokenCheck | { readonly kind: "app_error" }, flavor: JiraFlavor = "server"): ResultHead | null {
  const j = copy.jira;
  const cj = copy.cloud.jira;
  switch (check.kind) {
    case "unauthorized":
      return flavor === "cloud" ? { title: cj.unauthorizedTitle, body: cj.unauthorizedBody } : { title: j.unauthorizedTitle, body: j.unauthorizedBody };
    case "forbidden":
      return flavor === "cloud" ? { title: cj.forbiddenTitle, body: cj.forbiddenBody } : { title: j.forbiddenTitle, body: j.forbiddenBody };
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

/**
 * Lỗi khi Lưu, giữ tới lần Lưu kế tiếp (ở khối: vẫn hiện khi form đổi loại sau `flavor_mismatch`). `stateAtSave` quyết câu đóng (khối lúc
 * bấm Lưu); `flavor` = loại của form lúc bấm Lưu (vắng = server).
 */
export interface SaveError {
  readonly error: SaveErrorCode;
  readonly check?: JiraTokenCheck;
  readonly stateAtSave: ConnectionState;
  readonly flavor?: JiraFlavor;
}

export interface SaveErrorView {
  readonly message: string;
  readonly attrs: Readonly<Record<`data-${string}`, string>>;
  /** `aria-invalid` của ô token (PAT / API token) chỉ với `invalid_token`. */
  readonly invalidInput: boolean;
  /** `aria-invalid` của ô Email (102) chỉ với `invalid_email`. */
  readonly invalidEmail?: true;
}

/**
 * Câu lỗi khi Lưu = phần chính + câu đóng. Server: "Chưa lưu token." / khi đã kết nối "Chưa lưu token mới, token đang lưu vẫn giữ nguyên.";
 * Cloud: "Chưa lưu thông tin đăng nhập." / "Chưa lưu thông tin mới, thông tin đang lưu vẫn giữ nguyên.". `flavor_mismatch` không có câu đóng.
 */
export function saveErrorView(e: SaveError): SaveErrorView {
  const flavor = e.flavor ?? "server";
  const closings = flavor === "cloud" ? copy.cloud.closing : copy.closing;
  const closing = e.stateAtSave === "connected" ? closings.kept : closings.notSaved;
  if (e.error === "jira_check_failed" && e.check !== undefined) {
    const head = jiraResultHead(e.check, flavor) ?? jiraResultHead({ kind: "app_error" })!;
    return { message: `${head.title}. ${head.body} ${closing}`, attrs: { "data-error": e.error, ...checkAttrs(e.check) }, invalidInput: false };
  }
  const code: Exclude<SaveErrorCode, "jira_check_failed"> = e.error === "jira_check_failed" ? "app_error" : e.error;
  if (code === "flavor_mismatch") return { message: copy.saveErrors.flavor_mismatch, attrs: { "data-error": code }, invalidInput: false };
  const main = flavor === "cloud" && code in copy.cloud.saveErrors ? copy.cloud.saveErrors[code as keyof typeof copy.cloud.saveErrors] : copy.saveErrors[code];
  return {
    message: `${main} ${closing}`,
    attrs: { "data-error": code },
    invalidInput: code === "invalid_token",
    ...(code === "invalid_email" ? { invalidEmail: true as const } : {}),
  };
}

/**
 * Dòng "đã lưu": thay khi đã kết nối → "Đã lưu token mới." (Cloud: "Đã lưu thông tin đăng nhập mới."); lần đầu và sau cần nhập lại →
 * "Đã kết nối Jira.".
 */
export const savedNoteOf = (stateAtSave: ConnectionState, flavor: JiraFlavor = "server"): string => {
  const saved = flavor === "cloud" ? copy.cloud.saved : copy.saved;
  return stateAtSave === "connected" ? saved.replaced : saved.first;
};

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
export function checkResultView(outcome: CheckOutcome, at: Date, flavor: JiraFlavor = "server"): CheckResultView | null {
  const time = copy.checkedAt(hm(at));
  const texts = flavor === "cloud" ? copy.cloud : copy;
  if (outcome.kind === "stale") return null;
  if (outcome.kind === "result" && (outcome.result.kind === "unauthorized" || outcome.result.kind === "identity_changed")) return null;
  if (outcome.kind === "result" && outcome.result.kind === "ok") {
    const name = outcome.connection.link?.displayName ?? null;
    return { tone: "success", role: "status", title: texts.checkOk.title, body: [texts.checkOk.body(name), time], attrs: { "data-kind": "ok" } };
  }
  const check = outcome.kind === "app_error" ? ({ kind: "app_error" } as const) : outcome.result;
  const head = jiraResultHead(check, flavor);
  if (head === null) return null;
  return { tone: "error", role: "alert", title: head.title, body: [head.body, texts.checkKept, time], attrs: checkAttrs(check) };
}

/** Sau Kiểm tra, khối cần tải lại khi trạng thái có thể đã đổi: 401 / `identity_changed` (cần nhập lại), 409 đua, hoặc `ok` (tên Jira làm mới). */
export function checkNeedsReload(outcome: CheckOutcome): boolean {
  if (outcome.kind === "stale") return true;
  return outcome.kind === "result" && (outcome.result.kind === "ok" || outcome.result.kind === "unauthorized" || outcome.result.kind === "identity_changed");
}
