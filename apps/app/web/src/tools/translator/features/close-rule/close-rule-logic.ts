import { rulesSummary, type InspectFieldDto } from "../add-project/index.ts";
import { canRemoveFromBacklog } from "../project-removal/index.ts";
import { githubReasonHint, githubReasonHintMember, type CopyRole } from "../../shared/github-hint.ts";
import { closeRuleCopy } from "./close-rule-copy.ts";
import type { SavedCloseRule, StaleNames } from "./close-rule-form.ts";

/** Lý do không sửa được (D-1, mã server). */
export type CloseRuleDeniedReason = "config_project" | "not_adder" | "shared_with_others";
const DENIED_REASONS: readonly CloseRuleDeniedReason[] = ["config_project", "not_adder", "shared_with_others"];
const isDeniedReason = (v: unknown): v is CloseRuleDeniedReason => typeof v === "string" && (DENIED_REASONS as readonly string[]).includes(v);

/** Thân 200 của `POST /api/projects/:seq/close-rule/inspect` (D-5; web không import server). */
export interface CloseRuleInspectDto {
  readonly seq: number;
  readonly title: string | null;
  readonly rule: SavedCloseRule;
  readonly fields: readonly InspectFieldDto[];
  readonly suggestion: SavedCloseRule;
}

/** Kết quả kiểm quy tắc đóng đã đọc ở web. `error.reason` chỉ có ở `github_failed` (có thể `null` khi server không gửi). */
export type CloseRuleInspect =
  | { readonly kind: "ready"; readonly data: CloseRuleInspectDto }
  | { readonly kind: "denied"; readonly reason: CloseRuleDeniedReason }
  | { readonly kind: "gone" }
  | { readonly kind: "error"; readonly code: "github_failed" | "unknown"; readonly reason: string | null };

const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === "string");
const isRule = (v: unknown): v is SavedCloseRule => {
  if (v === null || typeof v !== "object") return false;
  const r = v as { statusField?: unknown; closedStatuses?: unknown };
  return (r.statusField === null || typeof r.statusField === "string") && isStringArray(r.closedStatuses);
};
const isField = (v: unknown): v is InspectFieldDto => {
  if (v === null || typeof v !== "object") return false;
  const f = v as { name?: unknown; options?: unknown };
  return typeof f.name === "string" && isStringArray(f.options);
};
const errorOf = (json: unknown): unknown => (json !== null && typeof json === "object" ? (json as { error?: unknown }).error : undefined);
const UNKNOWN: CloseRuleInspect = { kind: "error", code: "unknown", reason: null };

/** Phản hồi inspect → `CloseRuleInspect`. `status = null`: mạng hỏng. Mọi hình lạ → `error unknown`. */
export function inspectResultOf(status: number | null, json: unknown): CloseRuleInspect {
  if (status === 404) return errorOf(json) === "project_not_found" ? { kind: "gone" } : UNKNOWN;
  if (status === 409) {
    const error = errorOf(json);
    return isDeniedReason(error) ? { kind: "denied", reason: error } : UNKNOWN;
  }
  if (status === 502 && errorOf(json) === "github_failed") {
    const reason = (json as { reason?: unknown }).reason;
    return { kind: "error", code: "github_failed", reason: typeof reason === "string" ? reason : null };
  }
  if (status !== 200 || json === null || typeof json !== "object") return UNKNOWN;
  const j = json as { seq?: unknown; title?: unknown; rule?: unknown; fields?: unknown; suggestion?: unknown };
  if (typeof j.seq !== "number" || !(j.title === null || typeof j.title === "string") || !isRule(j.rule) || !isRule(j.suggestion)) return UNKNOWN;
  if (!Array.isArray(j.fields) || !j.fields.every(isField)) return UNKNOWN;
  return { kind: "ready", data: { seq: j.seq, title: j.title, rule: j.rule, fields: j.fields, suggestion: j.suggestion } };
}

/** Mã lỗi khi lưu (`PUT /api/projects/:seq/close-rule` không 200; UI-3 "Lỗi khi lưu"). */
export type CloseRuleSaveErrorCode = CloseRuleDeniedReason | "project_not_found" | "closed_without_field" | "unknown";

/** Lưu thành công (200 `{ seq, rule, changed }`). */
export interface CloseRuleSaved {
  readonly rule: SavedCloseRule;
  readonly changed: boolean;
}

export type CloseRuleSaveResult = ({ readonly kind: "saved" } & CloseRuleSaved) | { readonly kind: "failed"; readonly code: CloseRuleSaveErrorCode };

/** Phản hồi lưu → `CloseRuleSaveResult`. `status = null`: mạng hỏng. 5xx, `invalid_input`, 200 hỏng, hình lạ → `unknown`. */
export function saveResultOf(status: number | null, json: unknown): CloseRuleSaveResult {
  const error = errorOf(json);
  if (status === 200) {
    const j = json as { seq?: unknown; rule?: unknown; changed?: unknown };
    return typeof j.seq === "number" && isRule(j.rule) && typeof j.changed === "boolean"
      ? { kind: "saved", rule: { statusField: j.rule.statusField, closedStatuses: j.rule.closedStatuses }, changed: j.changed }
      : { kind: "failed", code: "unknown" };
  }
  if (status === 404 && error === "project_not_found") return { kind: "failed", code: "project_not_found" };
  if (status === 409 && isDeniedReason(error)) return { kind: "failed", code: error };
  if (status === 400 && error === "closed_without_field") return { kind: "failed", code: "closed_without_field" };
  return { kind: "failed", code: "unknown" };
}

/** Lỗi lưu mà bấm lại vô ích (409, 404): bỏ nút Lưu, Huỷ thành "Đóng", form tắt. `closed_without_field`, `unknown` giữ nút Lưu. */
export const closeRuleErrorIsFinal = (code: CloseRuleSaveErrorCode): boolean => code !== "closed_without_field" && code !== "unknown";

/** Nút "Quy tắc đóng" ở đầu Backlog (UI-2): member là người thêm, không phụ thuộc người xem khác (cùng kết quả `canRemoveFromBacklog`). */
export const canEditCloseRuleFromBacklog = (input: { readonly isAdmin: boolean; readonly addedByMe: boolean | undefined }): boolean => canRemoveFromBacklog(input);

/** Đóng hộp thì nơi mở làm mới khi biết board đã không còn: inspect `gone`, hoặc lưu trả `project_not_found` (UI-1, UI-2). */
export const refreshOnClose = (inspect: CloseRuleInspect | null, saveError: CloseRuleSaveErrorCode | null): boolean =>
  inspect?.kind === "gone" || saveError === "project_not_found";

export type CloseRuleDialogState = "loading" | "error" | "ready" | "denied" | "gone" | "saved";

const summaryOf = (rule: SavedCloseRule): { readonly field: string; readonly closed: string } =>
  rulesSummary({ field: rule.statusField, closed: rule.closedStatuses });

/** Mô hình trình bày của hộp `close-rule-dialog` (UI-3): component chỉ vẽ theo đây. */
export interface CloseRuleDialogView {
  readonly state: CloseRuleDialogState;
  /** Chỉ khi `denied`. */
  readonly reason: CloseRuleDeniedReason | null;
  readonly title: string;
  /** Câu thân (`p.t-body`) ở `ready`/`denied`/`gone`. */
  readonly body: string | null;
  /** Quy tắc đang lưu nguyên văn (`ready`). */
  readonly current: { readonly field: string; readonly closed: string } | null;
  readonly stale: { readonly kind: StaleNames["kind"]; readonly title: string; readonly text: string } | null;
  /** Notice lỗi tải (`error`); `body` có thể có đoạn `code` (admin). */
  readonly loadError: { readonly code: "github_failed" | "unknown"; readonly reason: string | null; readonly title: string; readonly body: string } | null;
  readonly canSave: boolean;
  readonly formDisabled: boolean;
  readonly cancelLabel: string;
  readonly error: { readonly code: CloseRuleSaveErrorCode; readonly text: string } | null;
  readonly saved: { readonly changed: boolean; readonly text: string; readonly field: string; readonly closed: string; readonly apply: string | null } | null;
}

function loadErrorView(inspect: Extract<CloseRuleInspect, { kind: "error" }>, role: CopyRole): NonNullable<CloseRuleDialogView["loadError"]> {
  const { code, reason } = inspect;
  if (code === "unknown") return { code, reason: null, title: closeRuleCopy.loadError.unknownTitle, body: "Kiểm tra app còn chạy rồi thử lại." };
  const body =
    reason === "project_not_found"
      ? closeRuleCopy.loadError.githubNotFound[role]
      : role === "admin"
        ? githubReasonHint(reason ?? undefined, "GH_HOST")
        : githubReasonHintMember(reason ?? undefined);
  return { code, reason, title: closeRuleCopy.loadError.githubTitle[role], body };
}

const saveErrorText = (code: CloseRuleSaveErrorCode, role: CopyRole): string =>
  code === "config_project" ? closeRuleCopy.errors.config_project[role] : closeRuleCopy.errors[code];

/**
 * Hộp sửa quy tắc đóng theo kết quả inspect + vai trò + tên lạ + lỗi lưu gần nhất + kết quả lưu (UI-3, AC-13). `inspect = null`: đang tải.
 * Lỗi lưu giữ `data-state="ready"`; mã kết thúc bỏ nút Lưu và tắt form.
 */
export function closeRuleDialogView(input: {
  readonly name: string;
  readonly role: CopyRole;
  readonly inspect: CloseRuleInspect | null;
  readonly stale: StaleNames | null;
  readonly saveError: CloseRuleSaveErrorCode | null;
  readonly saved: CloseRuleSaved | null;
}): CloseRuleDialogView {
  const { name, role, inspect, stale, saveError, saved } = input;
  const base = {
    reason: null,
    title: closeRuleCopy.title(name),
    body: null,
    current: null,
    stale: null,
    loadError: null,
    canSave: false,
    formDisabled: true,
    cancelLabel: closeRuleCopy.cancel,
    error: null,
    saved: null,
  } as const;
  if (inspect === null) return { ...base, state: "loading" };
  switch (inspect.kind) {
    case "error":
      return { ...base, state: "error", loadError: loadErrorView(inspect, role) };
    case "gone":
      return { ...base, state: "gone", title: closeRuleCopy.goneTitle, body: closeRuleCopy.gone, cancelLabel: closeRuleCopy.close };
    case "denied":
      return {
        ...base,
        state: "denied",
        reason: inspect.reason,
        title: closeRuleCopy.deniedTitle(name),
        body: inspect.reason === "config_project" ? closeRuleCopy.denied.config_project[role] : closeRuleCopy.denied[inspect.reason],
        cancelLabel: closeRuleCopy.close,
      };
    case "ready": {
      if (saved !== null) {
        const summary = summaryOf(saved.rule);
        return {
          ...base,
          state: "saved",
          cancelLabel: closeRuleCopy.close,
          saved: {
            changed: saved.changed,
            text: saved.changed ? closeRuleCopy.savedChanged : closeRuleCopy.savedSame,
            field: summary.field,
            closed: summary.closed,
            apply: saved.changed ? closeRuleCopy.savedApply : null,
          },
        };
      }
      const final = saveError !== null && closeRuleErrorIsFinal(saveError);
      return {
        ...base,
        state: "ready",
        body: role === "admin" ? `${closeRuleCopy.readyBody} ${closeRuleCopy.readyBodyAdminExtra}` : closeRuleCopy.readyBody,
        current: summaryOf(inspect.data.rule),
        stale:
          stale === null
            ? null
            : {
                kind: stale.kind,
                title: closeRuleCopy.staleTitle,
                text: stale.kind === "field" ? closeRuleCopy.staleField(stale.field) : closeRuleCopy.staleOptions(stale.options, stale.field),
              },
        canSave: !final,
        formDisabled: final,
        cancelLabel: final ? closeRuleCopy.close : closeRuleCopy.cancel,
        error: saveError === null ? null : { code: saveError, text: saveErrorText(saveError, role) },
      };
    }
  }
}
