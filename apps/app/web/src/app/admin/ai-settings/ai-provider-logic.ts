import { copy } from "./ai-settings-copy.ts";
import type { BadgeTone } from "./ai-settings-logic.ts";
import type { AiProviderId, AiProviderView, CredentialUnavailable } from "./api.ts";

/** Quyết định thuần của khối "Cách gọi model khi dịch" (071, mục UI): state 1–6 và chặn "Xoá key". Component chỉ render. */

export const PROVIDER_IDS: readonly AiProviderId[] = ["claude-cli", "anthropic-api"];

export interface ProviderBlockView {
  /** Radio đang chọn: lựa chọn đang gửi (chọn tạm), không thì giá trị server đã lưu. */
  readonly checked: AiProviderId;
  /** Badge luôn theo giá trị server đã lưu (không đổi khi đang gửi); `warning` ở state 4. */
  readonly badge: { readonly value: AiProviderId; readonly text: string; readonly tone: BadgeTone };
  /** Lý do API vô hiệu (state 2): chỉ khi API chưa được chọn và credential không dùng được. */
  readonly unavailable: { readonly reason: CredentialUnavailable; readonly text: string } | null;
  /** Cảnh báo state 4: đang dùng API mà credential không dùng được. */
  readonly warning: { readonly reason: CredentialUnavailable; readonly title: string; readonly first: string; readonly common: string } | null;
  readonly disabled: Readonly<Record<AiProviderId, boolean>>;
  /** Gợi ý parity: chỉ khi đang dùng CLI và không gửi. */
  readonly showParityHint: boolean;
  /** Đang gửi (state 5): `aria-busy` + dòng "Đang đổi cách gọi model…". */
  readonly busy: boolean;
}

export function providerBlockView(view: AiProviderView, pending: AiProviderId | null): ProviderBlockView {
  const saved = view.provider;
  const credentialReason = view.api.available ? null : view.api.reason;
  const busy = pending !== null;
  return {
    checked: pending ?? saved,
    badge: { value: saved, text: copy.provider.badges[saved], tone: saved === "anthropic-api" && credentialReason !== null ? "warning" : "neutral" },
    unavailable: saved === "claude-cli" && credentialReason !== null ? { reason: credentialReason, text: copy.provider.unavailable[credentialReason] } : null,
    warning:
      saved === "anthropic-api" && credentialReason !== null
        ? { reason: credentialReason, title: copy.provider.warningTitle, first: copy.provider.warningFirst[credentialReason], common: copy.provider.warningCommon }
        : null,
    disabled: { "claude-cli": busy, "anthropic-api": busy || (saved === "claude-cli" && credentialReason !== null) },
    showParityHint: saved === "claude-cli" && !busy,
    busy,
  };
}

export interface ProviderErrorView {
  /** `data-error`: mã server (`provider_unavailable`, mã khác) hoặc `network`. */
  readonly error: string;
  /** `data-reason`: chỉ với `provider_unavailable` có lý do hợp lệ. */
  readonly reason?: CredentialUnavailable;
  readonly text: string;
}

const isCredentialUnavailable = (r: string | undefined): r is CredentialUnavailable =>
  r === "base_url_not_set" || r === "base_url_needs_reentry" || r === "key_not_set" || r === "key_needs_reentry";

/** Câu lỗi dưới nhóm radio (state 6): `provider_unavailable` theo lý do; mọi lỗi khác (kể cả mạng) câu chung. */
export function providerErrorView(code: string, reason: string | undefined): ProviderErrorView {
  if (code === "provider_unavailable" && isCredentialUnavailable(reason)) {
    return { error: code, reason, text: copy.provider.errorUnavailablePrefix + copy.provider.errorUnavailable[reason] };
  }
  return { error: code, text: copy.provider.errorGeneric };
}

/**
 * Câu lỗi dưới nhóm radio có còn giữ khi dữ liệu provider đọc lại từ server đổi từ `prev` sang `next` (review 071):
 * xoá khi provider đã lưu đổi, hoặc khi API từ vô hiệu đổi sang chọn được (admin đã nhập lại base URL/key).
 * Giữ trong mọi trường hợp khác, kể cả AC-5 (sau lỗi, trang đọc lại thấy API vô hiệu kèm lý do).
 */
export function keepProviderError(prev: AiProviderView, next: AiProviderView): boolean {
  if (prev.provider !== next.provider) return false;
  return !(!prev.api.available && next.api.available);
}

/** "Xoá key" bị chặn khi provider đã lưu là `anthropic-api` (071 D-5, AC-10); chưa tải được provider thì không chặn (server vẫn chặn). */
export const deleteKeyBlocked = (view: AiProviderView | undefined): boolean => view?.provider === "anthropic-api";

/** 191 A7: đang dịch bằng Claude CLI thì khối Phạm vi key chung nói job tự dịch và Dịch ngay của mọi người không dùng key của app. */
export const sharedScopeCliNote = (provider: AiProviderId): string | null => (provider === "claude-cli" ? copy.sharedScope.cliNote : null);
