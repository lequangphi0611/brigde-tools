import { addVnDays, type VnDate } from "../../../shared/vn-date.ts";

/** Loại lượt dùng (220): `open` = mở màn hình (web báo), `action` = route ghi 2xx (server đếm). */
export type UseKind = "open" | "action";

/** Một lượt dùng. `userId`, `tool` là dữ liệu mờ với context này. */
export interface Use {
  readonly userId: number;
  readonly tool: string;
  readonly kind: UseKind;
}

/** Số đếm một ngày VN của một người ở một tool. */
export interface UsageDay {
  readonly day: VnDate;
  readonly userId: number;
  readonly tool: string;
  readonly opens: number;
  readonly actions: number;
}

/** Ngày cuối cùng một người có dùng một tool (224). */
export interface LastUse {
  readonly userId: number;
  readonly tool: string;
  readonly day: VnDate;
}

/** Số cùng lúc cao nhất của một ngày VN; `at` (ISO UTC) là lúc đạt số đó. */
export interface UsagePeak {
  readonly day: VnDate;
  readonly users: number;
  readonly at: string;
}

/** Có lượt dùng trong khoảng này thì được coi là đang dùng. */
export const ACTIVE_WINDOW_MS = 5 * 60_000;

/** Số ngày giữ số đếm (epic app-operations mục 4: 12 tháng). */
export const USAGE_RETENTION_DAYS = 365;

/** Ngày cũ nhất còn giữ; hàng có ngày trước mốc này bị xoá. */
export const oldestKeptDay = (today: VnDate): VnDate => addVnDays(today, -USAGE_RETENTION_DAYS);

/**
 * Người đang dùng (220, ADR-0086 mục 5): lần dùng gần nhất của từng người, chỉ trong RAM. Lần dùng cách hiện tại từ `ACTIVE_WINDOW_MS`
 * trở lên, về trước hay về sau (đồng hồ máy bị chỉnh lùi), không còn tính.
 */
export class ActiveUsers {
  private readonly lastUse = new Map<number, number>();

  /** Ghi nhận lượt dùng và trả số người đang dùng, gồm cả người này. */
  use(userId: number, now: Date): number {
    const at = now.getTime();
    this.lastUse.set(userId, at);
    for (const [id, last] of this.lastUse) if (Math.abs(at - last) >= ACTIVE_WINDOW_MS) this.lastUse.delete(id);
    return this.lastUse.size;
  }

  clear(): void {
    this.lastUse.clear();
  }
}
