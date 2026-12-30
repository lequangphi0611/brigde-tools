import type { SettingStore } from "../../../shared/ports/setting-store.port.ts";
import { DEFAULT_USAGE_THRESHOLDS, parseUsageThresholds, type UsageThresholds } from "../domain/usage-status.ts";

export const USAGE_THRESHOLDS_SETTING_KEY = "monitoring.usageThresholds";

/** Hai mốc của trang Mức sử dụng (224), chung cho mọi admin. Chưa đặt hoặc giá trị lưu bị hỏng → mặc định. Đọc lại mỗi lần, không cache. */
export class UsageThresholdSetting {
  constructor(private readonly settings: SettingStore) {}

  read(): UsageThresholds {
    const raw = this.settings.get(USAGE_THRESHOLDS_SETTING_KEY);
    if (raw === null) return DEFAULT_USAGE_THRESHOLDS;
    try {
      return parseUsageThresholds(JSON.parse(raw)) ?? DEFAULT_USAGE_THRESHOLDS;
    } catch {
      return DEFAULT_USAGE_THRESHOLDS;
    }
  }

  /** Người gọi đã kiểm bằng `parseUsageThresholds`. */
  write({ startDays, idleDays }: UsageThresholds): void {
    this.settings.set(USAGE_THRESHOLDS_SETTING_KEY, JSON.stringify({ startDays, idleDays }));
  }
}
