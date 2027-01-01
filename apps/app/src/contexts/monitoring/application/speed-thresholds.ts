import type { SettingStore } from "../../../shared/ports/setting-store.port.ts";
import { DEFAULT_SPEED_THRESHOLDS, parseSpeedThresholds, type SpeedThresholds } from "../domain/bottleneck.ts";

export const SPEED_THRESHOLDS_SETTING_KEY = "monitoring.speedThresholds";

/** Bốn ngưỡng nghẽn của trang Tốc độ (226), chung cho mọi admin. Chưa đặt hoặc giá trị lưu bị hỏng → mặc định. Đọc lại mỗi lần, không cache. */
export class SpeedThresholdSetting {
  constructor(private readonly settings: SettingStore) {}

  read(): SpeedThresholds {
    const raw = this.settings.get(SPEED_THRESHOLDS_SETTING_KEY);
    if (raw === null) return DEFAULT_SPEED_THRESHOLDS;
    try {
      return parseSpeedThresholds(JSON.parse(raw)) ?? DEFAULT_SPEED_THRESHOLDS;
    } catch {
      return DEFAULT_SPEED_THRESHOLDS;
    }
  }

  /** Người gọi đã kiểm bằng `parseSpeedThresholds`. */
  write(thresholds: SpeedThresholds): void {
    this.settings.set(SPEED_THRESHOLDS_SETTING_KEY, JSON.stringify(thresholds));
  }
}
