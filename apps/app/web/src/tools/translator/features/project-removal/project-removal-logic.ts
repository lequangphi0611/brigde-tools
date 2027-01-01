import type { ScanState } from "../../shared/board-scan.ts";
import type { CopyRole } from "../../shared/github-hint.ts";
import { removalCopy } from "./project-removal-copy.ts";

/** Lý do không gỡ được (D-1, mã server). */
export type RemovalDeniedReason = "config_project" | "not_adder" | "shared_with_others";
const DENIED_REASONS: readonly RemovalDeniedReason[] = ["config_project", "not_adder", "shared_with_others"];
const isDeniedReason = (v: unknown): v is RemovalDeniedReason => typeof v === "string" && (DENIED_REASONS as readonly string[]).includes(v);

/** Xem trước gỡ board (`GET /api/projects/:seq/removal`, D-8) đã đọc ở web. `memberCount` chỉ có với admin (`null` khi vắng). */
export type RemovalPreview =
  | { readonly kind: "ready"; readonly purge: number; readonly keep: number; readonly memberCount: number | null }
  | { readonly kind: "denied"; readonly reason: RemovalDeniedReason }
  | { readonly kind: "gone" }
  | { readonly kind: "error" };

const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

/** Phản hồi xem trước → `RemovalPreview`. `status = null`: mạng hỏng. 404 `project_not_found` → `gone`; mọi hình khác → `error`. */
export function previewOf(status: number | null, json: unknown): RemovalPreview {
  if (status === 404) return (json as { error?: unknown } | null)?.error === "project_not_found" ? { kind: "gone" } : { kind: "error" };
  if (status !== 200 || json === null || typeof json !== "object") return { kind: "error" };
  const j = json as { removable?: unknown; reason?: unknown; purge?: unknown; keep?: unknown; memberCount?: unknown };
  if (j.removable === false) return isDeniedReason(j.reason) ? { kind: "denied", reason: j.reason } : { kind: "error" };
  if (j.removable !== true || !isCount(j.purge) || !isCount(j.keep)) return { kind: "error" };
  return { kind: "ready", purge: j.purge, keep: j.keep, memberCount: isCount(j.memberCount) ? j.memberCount : null };
}

/** Mã lỗi khi gỡ (`DELETE /api/projects/:seq` không 200; UI-3 "Lỗi khi gỡ"). */
export type RemoveErrorCode = RemovalDeniedReason | "project_not_found" | "unknown";

/** Gỡ thành công (200 `{ seq, purgedIssues, keptIssues }`). */
export interface ProjectRemoved {
  readonly seq: number;
  readonly purgedIssues: number;
  readonly keptIssues: number;
}

export type RemoveResult = { readonly kind: "removed"; readonly removed: ProjectRemoved } | { readonly kind: "failed"; readonly code: RemoveErrorCode };

/** Phản hồi gỡ → `RemoveResult`. `status = null`: mạng hỏng. Mọi status/hình lạ (5xx, `invalid_input`, 200 hỏng) → `unknown`. */
export function removeResultOf(status: number | null, json: unknown): RemoveResult {
  const j = (json !== null && typeof json === "object" ? json : {}) as { error?: unknown; seq?: unknown; purgedIssues?: unknown; keptIssues?: unknown };
  if (status === 200) {
    return typeof j.seq === "number" && isCount(j.purgedIssues) && isCount(j.keptIssues)
      ? { kind: "removed", removed: { seq: j.seq, purgedIssues: j.purgedIssues, keptIssues: j.keptIssues } }
      : { kind: "failed", code: "unknown" };
  }
  if (status === 404 && j.error === "project_not_found") return { kind: "failed", code: "project_not_found" };
  if (status === 409 && isDeniedReason(j.error)) return { kind: "failed", code: j.error };
  return { kind: "failed", code: "unknown" };
}

/** Câu lỗi khi gỡ theo mã và vai trò (UI-3). */
export function removeErrorCopy(code: RemoveErrorCode, role: CopyRole): string {
  return code === "config_project" ? removalCopy.errors.config_project[role] : removalCopy.errors[code];
}

/** Lỗi gỡ mà bấm lại vô ích (409, 404): bỏ nút gỡ, Huỷ thành "Đóng". `unknown` giữ nút gỡ. */
export const removeErrorIsFinal = (code: RemoveErrorCode): boolean => code !== "unknown";

export type RemoveDialogState = "loading" | "error" | "ready" | "denied" | "gone";

export interface RemoveDialogItem {
  readonly count: number;
  readonly text: string;
}

/** Mô hình trình bày của hộp `project-remove-confirm` (UI-3): component chỉ vẽ theo đây. */
export interface RemoveDialogView {
  readonly state: RemoveDialogState;
  /** Chỉ khi `denied`. */
  readonly reason: RemovalDeniedReason | null;
  readonly title: string;
  /** Câu thân (`p.t-body`, `aria-describedby`); `null` ở `loading`/`error` (thân là dòng chờ / Notice lỗi). */
  readonly body: string | null;
  readonly purge: RemoveDialogItem | null;
  readonly keep: RemoveDialogItem | null;
  /** Chỉ admin có số. */
  readonly members: RemoveDialogItem | null;
  readonly irreversible: boolean;
  /** Câu dẫn sang Tạm dừng quét, chỉ admin, khi board chưa tạm dừng. */
  readonly pauseHint: string | null;
  readonly canSubmit: boolean;
  readonly cancelLabel: string;
  readonly error: { readonly code: RemoveErrorCode; readonly text: string } | null;
}

/**
 * Hộp gỡ theo xem trước + vai trò + lỗi gỡ gần nhất (AC-16). `preview = null`: đang tải. Lỗi gỡ giữ `data-state="ready"`; lỗi 409/404
 * bỏ nút gỡ. Nút gỡ chỉ khi đã thấy số liệu (`ready`).
 */
export function removeDialogView(input: {
  readonly name: string;
  readonly role: CopyRole;
  readonly preview: RemovalPreview | null;
  readonly removeError: RemoveErrorCode | null;
  readonly memberNames?: readonly string[] | undefined;
  readonly scanState?: ScanState | undefined;
}): RemoveDialogView {
  const { name, role, preview, removeError, memberNames, scanState } = input;
  const base = {
    reason: null,
    body: null,
    purge: null,
    keep: null,
    members: null,
    irreversible: false,
    pauseHint: null,
    canSubmit: false,
    cancelLabel: removalCopy.cancel,
    error: null,
  } as const;
  if (preview === null) return { ...base, state: "loading", title: removalCopy.title(name) };
  switch (preview.kind) {
    case "error":
      return { ...base, state: "error", title: removalCopy.title(name) };
    case "gone":
      return { ...base, state: "gone", title: removalCopy.goneTitle, body: removalCopy.gone, cancelLabel: removalCopy.close };
    case "denied":
      return {
        ...base,
        state: "denied",
        reason: preview.reason,
        title: removalCopy.deniedTitle(name),
        body: preview.reason === "config_project" ? removalCopy.denied.config_project[role] : removalCopy.denied[preview.reason],
        cancelLabel: removalCopy.close,
      };
    case "ready": {
      const final = removeError !== null && removeErrorIsFinal(removeError);
      return {
        ...base,
        state: "ready",
        title: removalCopy.title(name),
        body: removalCopy.readyBody[role],
        purge: { count: preview.purge, text: removalCopy.purge(preview.purge) },
        keep: { count: preview.keep, text: removalCopy.keep(preview.keep) },
        members: role === "admin" && preview.memberCount !== null ? { count: preview.memberCount, text: removalCopy.members(preview.memberCount, memberNames) } : null,
        irreversible: true,
        pauseHint: role === "admin" && scanState !== "paused" ? removalCopy.pauseHint : null,
        canSubmit: !final,
        cancelLabel: final ? removalCopy.close : removalCopy.cancel,
        error: removeError === null ? null : { code: removeError, text: removeErrorCopy(removeError, role) },
      };
    }
  }
}

/**
 * Đóng hộp thì làm mới nơi mở (danh sách của admin, Backlog của member) khi biết board đã không còn: xem trước `gone`, hoặc gỡ trả
 * `project_not_found` (UI-3).
 */
export const refreshOnClose = (preview: RemovalPreview | null, removeError: RemoveErrorCode | null): boolean =>
  preview?.kind === "gone" || removeError === "project_not_found";

/** Nút "Gỡ board" ở đầu Backlog (UI-6): chỉ member là người thêm board (admin gỡ ở `/admin/projects`). */
export const canRemoveFromBacklog = (input: { readonly isAdmin: boolean; readonly addedByMe: boolean | undefined }): boolean =>
  !input.isAdmin && input.addedByMe === true;
