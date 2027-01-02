import type { VnDate } from "../../../shared/vn-date.ts";
import type { MachineDay } from "../domain/machine.ts";
import type { SpeedDay, SpeedHour, SpeedKind } from "../domain/speed.ts";

/** Số đo tốc độ và máy (222, ADR-0086). Đồng bộ (SQLite). Các phương thức ghi gọi trong `UnitOfWork.run`. */
export interface SpeedRepository {
  /** Cộng số đo vào hàng của giờ và hàng của ngày; chưa có hàng thì tạo. Số lâu nhất thì lấy số lớn hơn. */
  add(hour: SpeedHour): void;
  /** Ghi số của máy vào hàng của ngày, gộp bằng `mergeMachineDay`. */
  addMachine(day: MachineDay): void;
  /** Xoá số theo giờ trước `hour` (ISO UTC), số theo ngày và số của máy trước `day`. */
  deleteBefore(hour: string, day: VnDate): void;
  /** Số theo giờ từ `from` (ISO UTC) trở đi: giờ mới trước, trong giờ theo loại, tool, tên. `kind` thì chỉ lấy loại đó. */
  hoursSince(from: string, kind?: SpeedKind): SpeedHour[];
  /** Số theo ngày từ ngày `from` trở đi, cùng thứ tự. */
  daysSince(from: VnDate): SpeedDay[];
  /** Ngày cũ nhất còn số của máy; `null` khi chưa đọc được lần nào. */
  firstMachineDay(): VnDate | null;
  /** Số của máy từ ngày `from` trở đi, ngày mới trước. */
  machineSince(from: VnDate): MachineDay[];
}
