import type { SettingStore } from "../../../../../shared/ports/setting-store.port.ts";
import type { MemberProjectOwners } from "../application/member-project-owners.port.ts";

/** Khoá setting của danh sách owner cho phép (118, ADR-0055 QĐ 1); giá trị là mảng JSON chuỗi. */
export const MEMBER_PROJECT_OWNERS_KEY = "tracking.memberProjectOwners";

/** Adapter `MemberProjectOwners` trên `SettingStore` (không migration). Vắng khoá, JSON hỏng hay không phải mảng chuỗi → `[]`. */
export class SettingMemberProjectOwners implements MemberProjectOwners {
  constructor(private readonly settings: SettingStore) {}

  list(): readonly string[] {
    const raw = this.settings.get(MEMBER_PROJECT_OWNERS_KEY);
    if (raw === null) return [];
    try {
      const value = JSON.parse(raw) as unknown;
      return Array.isArray(value) && value.every((v) => typeof v === "string") ? (value as string[]) : [];
    } catch {
      return [];
    }
  }

  replace(owners: readonly string[]): void {
    this.settings.set(MEMBER_PROJECT_OWNERS_KEY, JSON.stringify(owners));
  }
}
