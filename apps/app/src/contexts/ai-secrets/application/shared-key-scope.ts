import type { SettingStore } from "../../../shared/ports/setting-store.port.ts";
import type { SharedKeyFeatureId } from "../domain/secret-state.ts";
import { aiSecretsLine } from "./ai-secrets-line.ts";

/** Một mục của phạm vi key chung: tính năng và có được dùng key chung không. */
export interface SharedKeyScopeEntry {
  readonly feature: SharedKeyFeatureId;
  readonly shared: boolean;
}

/** (115, D-3) Phạm vi key chung theo thứ tự danh mục; cũng là body 200 của `GET|PUT /api/admin/ai-settings/shared-key-scope`. */
export interface SharedKeyScopeView {
  readonly features: readonly SharedKeyScopeEntry[];
}

/** Mã tính năng hợp lệ trong danh mục: an toàn làm đuôi khoá setting và đưa vào dòng log. */
const FEATURE_ID = /^[a-z][a-z0-9-]{0,62}$/;
const OFF = "off";
const settingKeyOf = (feature: SharedKeyFeatureId): string => `ai.sharedKeyOff.${feature}`;

/**
 * (115, D-3; ADR-0052 Bổ sung 115) Setting "phạm vi key chung": danh mục tính năng do nền tảng khai (nhận như dữ liệu, context không
 * biết tính năng là gì) + khoá `ai.sharedKeyOff.<mã>` = `"off"` trong `SettingStore` cho mỗi tính năng bị tắt (bật = xoá khoá). Lưu cái
 * bị TẮT nên mặc định (không khoá) là mọi tính năng; khoá ngoài danh mục bị bỏ qua; giá trị khác `"off"` coi như bật. Đồng bộ, đọc
 * lại mỗi lần (không cache: đổi có hiệu lực ở lần gọi kế tiếp). Không log. Danh mục sai (trùng, mã sai dạng) → ném lúc dựng.
 */
export class SharedKeyScopeSetting {
  private readonly catalog: readonly SharedKeyFeatureId[];

  constructor(
    private readonly settings: SettingStore,
    catalog: readonly SharedKeyFeatureId[],
  ) {
    for (const feature of catalog) if (!FEATURE_ID.test(feature)) throw new Error("Danh mục tính năng key chung: mã sai dạng");
    if (new Set(catalog).size !== catalog.length) throw new Error("Danh mục tính năng key chung: mã trùng");
    this.catalog = [...catalog];
  }

  has(feature: string): feature is SharedKeyFeatureId {
    return this.catalog.includes(feature);
  }

  /** Tính năng có trong phạm vi key chung không. Mã ngoài danh mục → ném (lỗi lập trình: chỉ composition root gọi với hằng). */
  isShared(feature: SharedKeyFeatureId): boolean {
    if (!this.has(feature)) throw new Error("Tính năng ngoài danh mục key chung");
    return this.settings.get(settingKeyOf(feature)) !== OFF;
  }

  view(): SharedKeyScopeView {
    return { features: this.catalog.map((feature) => ({ feature, shared: this.isShared(feature) })) };
  }

  /** Các tính năng đang tắt, theo thứ tự danh mục. */
  excluded(): SharedKeyFeatureId[] {
    return this.catalog.filter((feature) => !this.isShared(feature));
  }

  /** Mã phải có trong danh mục (người gọi đã kiểm bằng `has`). */
  write(feature: SharedKeyFeatureId, shared: boolean): void {
    if (!this.has(feature)) throw new Error("Tính năng ngoài danh mục key chung");
    if (shared) this.settings.delete(settingKeyOf(feature));
    else this.settings.set(settingKeyOf(feature), OFF);
  }
}

/** (115) Đọc phạm vi key chung (Cài đặt AI). Không log. */
export class GetSharedKeyScope {
  constructor(private readonly scope: SharedKeyScopeSetting) {}

  read(): SharedKeyScopeView {
    return this.scope.view();
  }
}

export type SetSharedKeyScopeResult = { readonly ok: true; readonly scope: SharedKeyScopeView } | { readonly ok: false; readonly error: "unknown_feature" };

/**
 * (115) Bật/tắt key chung cho một tính năng của danh mục. Idempotent (đặt lại giá trị đang có vẫn ghi và log, như `SelectAiProvider`);
 * mã ngoài danh mục → `unknown_feature`, không ghi, không log. Mỗi lần ghi một dòng `[ai-secrets] SHARED_SCOPE_SET`.
 */
export class SetSharedKeyScope {
  constructor(
    private readonly deps: { readonly log: (line: string) => void },
    private readonly scope: SharedKeyScopeSetting,
  ) {}

  set(feature: string, shared: boolean, by: number): SetSharedKeyScopeResult {
    if (!this.scope.has(feature)) return { ok: false, error: "unknown_feature" };
    this.scope.write(feature, shared);
    this.deps.log(aiSecretsLine.sharedScopeSet(by, feature, shared));
    return { ok: true, scope: this.scope.view() };
  }
}
