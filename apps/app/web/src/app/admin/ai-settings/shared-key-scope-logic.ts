import { sharedKeyFeatureLabel } from "../../ai-connection/shared-key-features.ts";
import type { AiKeyView } from "../../ai-connection/ai-connection-types.ts";
import { copy } from "./ai-settings-copy.ts";
import type { SharedKeyScopeView } from "./api.ts";

/** Quyết định thuần của khối "Phạm vi key chung" (115 UI-1). Component chỉ render. */

/** Lần lưu đang gửi: tính năng và giá trị mới. */
export interface ScopePending {
  readonly feature: string;
  readonly shared: boolean;
}

export interface ScopeRowView {
  readonly feature: string;
  /** Nhãn theo mã; mã lạ = chính mã (`mono`), không mô tả. */
  readonly label: string;
  readonly mono: boolean;
  readonly description: string | null;
  /** Giá trị server đã lưu (`data-shared`). */
  readonly saved: boolean;
  /** Giá trị đang hiện (`checked`, `data-on` của hàng, nhãn trạng thái): đang lưu thì là giá trị mới. */
  readonly checked: boolean;
  readonly status: string;
  readonly disabled: boolean;
}

export interface ScopeBlockView {
  readonly rows: readonly ScopeRowView[];
  /** Đang lưu: mọi công tắc `disabled`, `fieldset aria-busy`, dòng "Đang lưu…". */
  readonly busy: boolean;
}

export function scopeBlockView(view: SharedKeyScopeView, pending: ScopePending | null): ScopeBlockView {
  const c = copy.sharedScope;
  const busy = pending !== null;
  return {
    busy,
    rows: view.features.map(({ feature, shared }) => {
      const label = sharedKeyFeatureLabel(feature);
      const checked = pending !== null && pending.feature === feature ? pending.shared : shared;
      return {
        feature,
        label: label.text,
        mono: !label.known,
        description: label.known && Object.hasOwn(c.descriptions, feature) ? (c.descriptions[feature] ?? null) : null,
        saved: shared,
        checked,
        status: checked ? c.on : c.off,
        disabled: busy,
      };
    }),
  };
}

export interface ScopeErrorView {
  /** `data-error`. */
  readonly error: "failed" | "unknown_feature";
  /** `data-feature`. */
  readonly feature: string;
  readonly text: string;
}

/** Câu lỗi lưu: `unknown_feature` có câu riêng; mạng, `invalid_input` và mọi mã khác là `failed`. */
export function scopeErrorView(feature: string, code: string): ScopeErrorView {
  const label = sharedKeyFeatureLabel(feature).text;
  return code === "unknown_feature"
    ? { error: "unknown_feature", feature, text: copy.sharedScope.unknownFeature(label) }
    : { error: "failed", feature, text: copy.sharedScope.saveFailed(label) };
}

/** Trạng thái hiện của khối: có dữ liệu thì luôn hiện (lỗi làm mới nền giữ bản cũ); chưa có thì lỗi tải hoặc đang tải. */
export type ScopeDisplay = { readonly kind: "loading" } | { readonly kind: "error" } | { readonly kind: "ready"; readonly view: SharedKeyScopeView };

export function scopeDisplay(data: SharedKeyScopeView | undefined, isError: boolean): ScopeDisplay {
  if (data !== undefined) return { kind: "ready", view: data };
  return isError ? { kind: "error" } : { kind: "loading" };
}

/** Dòng `ai-shared-scope-no-app-key`: key của app chưa dùng được (chưa lưu hoặc cần nhập lại). */
export const scopeNoAppKey = (appKey: AiKeyView): boolean => appKey.state !== "set";
