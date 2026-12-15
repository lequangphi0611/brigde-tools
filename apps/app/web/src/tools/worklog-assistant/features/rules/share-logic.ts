import type { RuleSetShareDto, RuleSetShareViewDto } from "./api.ts";
import { shareCopy } from "./rules-copy.ts";
import { vnTimeLabel } from "./rules-logic.ts";

/** Trạng thái khối Share (`data-state`, 100 mục UI). */
export type ShareBlockState = "loading" | "none" | "shared" | "outdated" | "error";
/** Lỗi của khối (`data-error`). */
export type ShareBlockError = "load" | "unshare" | "not_found";

/**
 * Trạng thái khối từ query share (thuần). `404` (bộ vừa bị xoá ở nơi khác) thắng mọi thứ; lỗi tải khi đã có dữ liệu thì giữ dữ liệu (lỗi
 * nền không làm mất trạng thái share đang hiện); chưa có dữ liệu mà lỗi → `error` + `load`.
 */
export function shareBlockStateOf(p: { readonly data: RuleSetShareViewDto | undefined; readonly isError: boolean; readonly notFound: boolean }): {
  readonly state: ShareBlockState;
  readonly loadError: "load" | "not_found" | null;
} {
  if (p.notFound) return { state: "error", loadError: "not_found" };
  if (p.data === undefined) return p.isError ? { state: "error", loadError: "load" } : { state: "loading", loadError: null };
  if (p.data.share === null) return { state: "none", loadError: null };
  return { state: p.data.outdated ? "outdated" : "shared", loadError: null };
}

/** Nút mở hộp xem trước ("Share cho mọi member…" / "Cập nhật bản share…"): `null` = không có nút. */
export interface OpenButtonModel {
  readonly label: string;
  readonly disabled: boolean;
  /** Câu lý do (`worklog-rules-share-hint`) khi vô hiệu vì chưa có phiên bản / form bẩn; đang lưu hay đang tắt share thì không câu. */
  readonly hint: string | null;
}

export interface ShareButtonsModel {
  readonly open: OpenButtonModel | null;
  /** "Tắt share": `null` = không có nút. */
  readonly unshare: { readonly disabled: boolean; readonly busy: boolean } | null;
}

/**
 * Nút theo trạng thái (thuần, 100 mục UI): `none` → Share; `shared` → Tắt share, và chỉ khi form bẩn thêm "Cập nhật bản share…" vô hiệu;
 * `outdated` → Cập nhật + Tắt share. Share/Cập nhật vô hiệu khi chưa có phiên bản (ưu tiên) hoặc form bẩn (kèm câu lý do), khi đang lưu
 * form hoặc đang tắt share (không câu).
 */
export function shareButtonsOf(p: {
  readonly state: ShareBlockState;
  readonly hasVersion: boolean;
  readonly dirty: boolean;
  readonly saving: boolean;
  readonly unsharing: boolean;
}): ShareButtonsModel {
  if (p.state === "loading" || p.state === "error") return { open: null, unshare: null };
  const hint = !p.hasVersion ? shareCopy.hint.noVersion : p.dirty ? shareCopy.hint.dirty : null;
  const busy = p.saving || p.unsharing;
  const open = (label: string): OpenButtonModel => ({ label, disabled: hint !== null || busy, hint: busy ? null : hint });
  const unshare = { disabled: p.unsharing, busy: p.unsharing };
  switch (p.state) {
    case "none":
      return { open: open(shareCopy.button.share), unshare: null };
    case "shared":
      return { open: p.dirty || !p.hasVersion ? open(shareCopy.button.update) : null, unshare };
    case "outdated":
      return { open: open(shareCopy.button.update), unshare };
  }
}

/** Câu trạng thái (`worklog-rules-share-status`). */
export function shareStatusText(state: ShareBlockState, share: RuleSetShareDto | null): string {
  switch (state) {
    case "loading":
      return shareCopy.status.loading;
    case "error":
      return shareCopy.status.unknown;
    case "none":
      return shareCopy.status.none;
    default:
      return share === null ? shareCopy.status.none : shareCopy.status.shared(share.version, share.name, vnTimeLabel(share.sharedAt));
  }
}

/**
 * Câu bản share cũ (`worklog-rules-share-outdated`) theo bản xem trước (phiên bản hiện hành, tên hiện tại của server): phiên bản mới hơn,
 * chỉ đổi tên, hoặc cả hai. Không biết (không có bản xem trước) → câu phiên bản.
 */
export function outdatedText(share: RuleSetShareDto, current: { readonly version: number; readonly name: string } | null): string {
  const newer = current !== null && current.version > share.version;
  const renamed = current !== null && current.name !== share.name;
  if (newer && renamed) return shareCopy.outdated.both(share.version, share.name);
  if (renamed) return shareCopy.outdated.name(share.name);
  return shareCopy.outdated.version(share.version);
}

/** Tiêu đề hộp xem trước: lần đầu share / cập nhật bản share. */
export const previewTitleOf = (share: RuleSetShareDto | null): string => (share === null ? shareCopy.dialog.title : shareCopy.dialog.titleUpdate);
